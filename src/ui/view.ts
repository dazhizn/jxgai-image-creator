import { Editor, ItemView, MarkdownView, Notice, setIcon, TFile, WorkspaceLeaf } from 'obsidian'
import { editImage, generateImages, type GeneratedImage } from '../api/gptImageClient'
import { buildImageLink, isEditableImagePath, sanitizeVaultFolder } from '../core/notes'
import { getModelProfile, MODEL_PRESETS, type SelectOption } from '../core/models'
import { ERROR_MESSAGES, ImageCreatorError, toImageCreatorError } from '../core/errors'
import { isApiConfigured } from '../settings'
import { importLocalImageToVault, saveImageToVault } from '../storage/imageStore'
import type JxgImageCreatorPlugin from '../main'
import { ICON_ID } from './icon'
import { ImagePickerModal } from './imagePickerModal'
import { ImagePreviewModal } from './previewModal'

export const VIEW_TYPE = 'jxgai-image-creator-view'

export type CreatorMode = 'generate' | 'edit'

export interface AutoInsertTarget {
	filePath: string
	line: number
	ch: number
}

export interface CreatorRequest {
	mode?: CreatorMode
	prompt?: string
	editFile?: TFile | null
	autoInsert?: AutoInsertTarget | null
	focus?: boolean
}

interface ResultItem {
	id: number
	bytes: ArrayBuffer
	mime: string
	url: string
	ext: string
	savedPath: string | null
	saveError: string | null
}

interface ActionSnapshot {
	mode: CreatorMode
	prompt: string
	model: string
	size: string
	quality: string
	n: number
	editFile: TFile | null
}

type StatusState =
	| { kind: 'idle'; text: string }
	| { kind: 'loading' }
	| { kind: 'success'; text: string; level: 'success' | 'warning' }
	| { kind: 'error'; message: string; detail?: string }
	| { kind: 'cancelled'; text: string }

const CUSTOM_MODEL_VALUE = '__custom__'
const MAX_IMAGE_COUNT = 4

export class ImageCreatorView extends ItemView {
	private readonly plugin: JxgImageCreatorPlugin

	private mode: CreatorMode = 'generate'
	private results: ResultItem[] = []
	private editSource: TFile | null = null
	private autoInsert: AutoInsertTarget | null = null
	private imageCount = 1
	private lastAction: ActionSnapshot | null = null

	private requesting = false
	private cancelRequested = false
	private requestSeq = 0
	private loadingTimer: number | null = null
	private loadingStartedAt = 0
	private loadingTextEl: HTMLElement | null = null
	private resultSeq = 0
	private status: StatusState = { kind: 'idle', text: '' }

	private rootEl!: HTMLElement
	private badgesEl!: HTMLElement
	private tabsEl!: HTMLElement
	private generateTabBtn!: HTMLButtonElement
	private editTabBtn!: HTMLButtonElement
	private editPanelEl!: HTMLElement
	private promptLabelEl!: HTMLElement
	private promptEl!: HTMLTextAreaElement
	private promptCountEl!: HTMLElement
	private sizeSelectEl!: HTMLSelectElement
	private qualitySelectEl!: HTMLSelectElement
	private modelSelectEl!: HTMLSelectElement
	private customModelWrapEl!: HTMLElement
	private customModelInputEl!: HTMLInputElement
	private countFieldEl!: HTMLElement
	private countSelectEl!: HTMLSelectElement
	private generateBtnEl!: HTMLButtonElement
	private cancelBtnEl!: HTMLButtonElement
	private clearBtnEl!: HTMLButtonElement
	private statusEl!: HTMLElement
	private resultsEl!: HTMLElement

	constructor(leaf: WorkspaceLeaf, plugin: JxgImageCreatorPlugin) {
		super(leaf)
		this.plugin = plugin
	}

	getViewType(): string {
		return VIEW_TYPE
	}

	getDisplayText(): string {
		return 'GPT Image 创作'
	}

	getIcon(): string {
		return ICON_ID
	}

	async onOpen(): Promise<void> {
		this.contentEl.empty()
		this.contentEl.addClass('jxgai-view-content')
		this.buildLayout()
		this.setMode('generate')
		this.renderHeader()
		this.renderParamControls()
		this.renderEditPanel()
		this.renderStatus()
		this.renderResults()
		this.updateActionButtons()

		const pending = this.plugin.consumePendingRequest()
		if (pending) this.applyRequest(pending)
	}

	async onClose(): Promise<void> {
		this.stopLoadingTimer()
		this.requestSeq++
		this.revokeResultUrls()
		this.results = []
		this.contentEl.empty()
	}

	// ------------------------------------------------------------------
	// 公共 API：由插件 / 命令调用
	// ------------------------------------------------------------------

	applyRequest(request: CreatorRequest): void {
		if (request.mode) this.setMode(request.mode)
		if (request.mode === 'edit') {
			if (request.editFile !== undefined) this.setEditSource(request.editFile)
		} else if (request.editFile) {
			this.setEditSource(request.editFile)
		}
		if (request.prompt !== undefined) this.setPromptValue(request.prompt)
		if (request.autoInsert !== undefined) this.autoInsert = request.autoInsert
		if (request.focus) this.focusPrompt()
	}

	setPromptValue(text: string): void {
		if (!this.promptEl) return
		this.promptEl.value = text
		this.updatePromptCount()
	}

	focusPrompt(): void {
		window.setTimeout(() => {
			if (!this.promptEl) return
			this.promptEl.focus()
			const len = this.promptEl.value.length
			this.promptEl.setSelectionRange(len, len)
		}, 0)
	}

	/** 设置配置（设置页保存后调用），刷新页头与参数选项。 */
	onSettingsChanged(): void {
		if (!this.rootEl) return
		this.renderHeader()
		this.renderParamControls()
		this.renderEditPanel()
	}

	// ------------------------------------------------------------------
	// 布局
	// ------------------------------------------------------------------

	private buildLayout(): void {
		this.rootEl = this.contentEl.createDiv({ cls: 'jxgai-creator' })

		// 顶部：品牌 + 设置按钮
		const header = this.rootEl.createDiv({ cls: 'jxgai-header' })
		const brand = header.createDiv({ cls: 'jxgai-brand' })
		const logo = brand.createSpan({ cls: 'jxgai-logo' })
		setIcon(logo, ICON_ID)
		const brandText = brand.createDiv({ cls: 'jxgai-brand-text' })
		brandText.createDiv({ cls: 'jxgai-title', text: 'JXG GPT Image Creator' })
		brandText.createDiv({ cls: 'jxgai-subtitle', text: 'GPT Image 图片生成与编辑' })

		const settingsBtn = header.createEl('button', {
			cls: 'clickable-icon jxgai-icon-btn',
			attr: { 'aria-label': '打开插件设置', type: 'button' }
		})
		setIcon(settingsBtn, 'settings')
		this.registerDomEvent(settingsBtn, 'click', () => this.plugin.openSettings(true))

		this.badgesEl = this.rootEl.createDiv({ cls: 'jxgai-badges' })

		// 模式切换
		this.tabsEl = this.rootEl.createDiv({ cls: 'jxgai-tabs' })
		this.generateTabBtn = this.tabsEl.createEl('button', {
			cls: 'jxgai-tab',
			text: '生成图片',
			attr: { type: 'button' }
		})
		this.editTabBtn = this.tabsEl.createEl('button', {
			cls: 'jxgai-tab',
			text: '编辑图片',
			attr: { type: 'button' }
		})
		this.registerDomEvent(this.generateTabBtn, 'click', () => {
			if (this.mode !== 'generate') this.setMode('generate')
		})
		this.registerDomEvent(this.editTabBtn, 'click', () => {
			if (this.mode !== 'edit') this.setMode('edit')
		})

		const scroll = this.rootEl.createDiv({ cls: 'jxgai-scroll' })

		// 编辑图片：来源选择区
		this.editPanelEl = scroll.createDiv({ cls: 'jxgai-edit-panel' })

		// 提示词区
		const promptSection = scroll.createDiv({ cls: 'jxgai-section jxgai-prompt-section' })
		const promptLabelRow = promptSection.createDiv({ cls: 'jxgai-section-head' })
		this.promptLabelEl = promptLabelRow.createEl('label', { cls: 'jxgai-section-title', text: '提示词' })
		this.promptLabelEl.setAttr('for', 'jxgai-prompt-input')
		promptLabelRow.createSpan({ cls: 'jxgai-prompt-meta' })
		this.promptCountEl = promptLabelRow.createSpan({ cls: 'jxgai-prompt-count', text: '0 字' })
		const clearPromptBtn = promptLabelRow.createEl('button', {
			cls: 'jxgai-link-btn',
			text: '清空提示词',
			attr: { type: 'button' }
		})
		this.registerDomEvent(clearPromptBtn, 'click', () => {
			this.setPromptValue('')
			this.focusPrompt()
		})

		this.promptEl = promptSection.createEl('textarea', {
			cls: 'jxgai-prompt',
			attr: {
				id: 'jxgai-prompt-input',
				rows: '6',
				spellcheck: 'false'
			}
		})
		this.registerDomEvent(this.promptEl, 'input', () => this.updatePromptCount())
		this.registerDomEvent(this.promptEl, 'keydown', (event: KeyboardEvent) => {
			if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
				event.preventDefault()
				void this.runGenerate()
			}
		})

		// 参数区
		const params = scroll.createDiv({ cls: 'jxgai-params' })

		const modelField = params.createDiv({ cls: 'jxgai-field jxgai-field-wide' })
		modelField.createEl('label', { cls: 'jxgai-field-label', text: '模型' })
		this.modelSelectEl = modelField.createEl('select', { cls: 'jxgai-select dropdown' })
		this.customModelWrapEl = modelField.createDiv({ cls: 'jxgai-custom-model' })
		this.customModelInputEl = this.customModelWrapEl.createEl('input', {
			type: 'text',
			cls: 'jxgai-input',
			placeholder: '输入任意兼容的模型 ID，例如 gpt-image-2.6'
		})

		const sizeField = params.createDiv({ cls: 'jxgai-field' })
		sizeField.createEl('label', { cls: 'jxgai-field-label', text: '图片尺寸' })
		this.sizeSelectEl = sizeField.createEl('select', { cls: 'jxgai-select dropdown' })

		const qualityField = params.createDiv({ cls: 'jxgai-field' })
		qualityField.createEl('label', { cls: 'jxgai-field-label', text: '图片质量' })
		this.qualitySelectEl = qualityField.createEl('select', { cls: 'jxgai-select dropdown' })

		this.countFieldEl = params.createDiv({ cls: 'jxgai-field' })
		this.countFieldEl.createEl('label', { cls: 'jxgai-field-label', text: '图片数量' })
		this.countSelectEl = this.countFieldEl.createEl('select', { cls: 'jxgai-select dropdown' })

		this.registerDomEvent(this.modelSelectEl, 'change', () => {
			const value = this.modelSelectEl.value
			if (value === CUSTOM_MODEL_VALUE) {
				this.customModelWrapEl.toggleClass('is-visible', true)
				this.customModelInputEl.value = this.plugin.settings.model
				this.customModelInputEl.focus()
				this.customModelInputEl.select()
				return
			}
			this.customModelWrapEl.toggleClass('is-visible', false)
			this.applyModel(value)
		})
		this.registerDomEvent(this.customModelInputEl, 'change', () => {
			this.applyCustomModel()
		})
		this.registerDomEvent(this.customModelInputEl, 'keydown', (event: KeyboardEvent) => {
			if (event.key === 'Enter') {
				event.preventDefault()
				this.applyCustomModel()
			}
		})
		this.registerDomEvent(this.sizeSelectEl, 'change', () => {
			void this.plugin.updateSettings({ defaultSize: this.sizeSelectEl.value })
			this.renderHeader()
		})
		this.registerDomEvent(this.qualitySelectEl, 'change', () => {
			void this.plugin.updateSettings({ defaultQuality: this.qualitySelectEl.value })
			this.renderHeader()
		})
		this.registerDomEvent(this.countSelectEl, 'change', () => {
			this.imageCount = Math.max(1, Math.min(MAX_IMAGE_COUNT, Number(this.countSelectEl.value) || 1))
		})

		// 操作区
		const actions = scroll.createDiv({ cls: 'jxgai-actions' })
		this.generateBtnEl = actions.createEl('button', {
			cls: 'mod-cta jxgai-btn-primary',
			attr: { type: 'button' }
		})
		this.cancelBtnEl = actions.createEl('button', {
			cls: 'jxgai-btn-cancel',
			text: '取消',
			attr: { type: 'button' }
		})
		this.clearBtnEl = actions.createEl('button', {
			cls: 'jxgai-btn-ghost',
			text: '清空内容',
			attr: { type: 'button' }
		})
		this.registerDomEvent(this.generateBtnEl, 'click', () => void this.runGenerate())
		this.registerDomEvent(this.cancelBtnEl, 'click', () => this.cancelGeneration())
		this.registerDomEvent(this.clearBtnEl, 'click', () => this.clearAll())

		// 状态区与结果区
		this.statusEl = scroll.createDiv({ cls: 'jxgai-status-wrap' })
		this.resultsEl = scroll.createDiv({ cls: 'jxgai-results-wrap' })
	}

	// ------------------------------------------------------------------
	// 页头 / 参数 / 编辑面板渲染
	// ------------------------------------------------------------------

	private renderHeader(): void {
		if (!this.rootEl) return
		const settings = this.plugin.settings
		const configured = isApiConfigured(settings)
		this.badgesEl.empty()

		const modelBadge = this.badgesEl.createSpan({ cls: 'jxgai-badge jxgai-badge-model' })
		setIcon(modelBadge.createSpan({ cls: 'jxgai-badge-icon' }), 'cpu')
		modelBadge.createSpan({ text: `模型：${settings.model}` })
		modelBadge.setAttr('title', `当前模型：${settings.model}`)

		const apiBadge = this.badgesEl.createEl('button', {
			cls: `jxgai-badge jxgai-badge-api ${configured ? 'is-ok' : 'is-warn'}`,
			attr: { type: 'button', title: '点击打开 API 设置' }
		})
		setIcon(apiBadge.createSpan({ cls: 'jxgai-badge-icon' }), configured ? 'shield-check' : 'shield-alert')
		apiBadge.createSpan({ text: configured ? 'API 已配置' : '未配置 API Key' })
		this.registerDomEvent(apiBadge, 'click', () => this.plugin.openSettings(true))
	}

	private fillSelect(select: HTMLSelectElement, options: SelectOption[], value: string): void {
		select.empty()
		for (const option of options) {
			select.createEl('option', { text: option.label, value: option.value })
		}
		select.value = options.some((option) => option.value === value) ? value : options[0]?.value ?? ''
	}

	private renderParamControls(): void {
		if (!this.modelSelectEl) return
		const settings = this.plugin.settings
		const profile = getModelProfile(settings.model)

		// 模型下拉：中转站返回的模型 + 预设模型 + 自定义
		this.modelSelectEl.empty()
		const fetchedModels = settings.availableModels ?? []
		const fetchedSet = new Set(fetchedModels)
		const presetIds = new Set(MODEL_PRESETS.map((preset) => preset.id))
		for (const id of fetchedModels) {
			const preset = MODEL_PRESETS.find((item) => item.id === id)
			this.modelSelectEl.createEl('option', {
				text: preset ? `${preset.label} · ${preset.note}` : `${id} · 中转站模型`,
				value: id
			})
		}
		for (const preset of MODEL_PRESETS) {
			if (fetchedSet.has(preset.id)) continue
			this.modelSelectEl.createEl('option', {
				text: `${preset.label} · ${preset.note}`,
				value: preset.id
			})
		}
		this.modelSelectEl.createEl('option', { text: '自定义模型…', value: CUSTOM_MODEL_VALUE })
		const isKnown = fetchedSet.has(settings.model) || presetIds.has(settings.model)
		this.modelSelectEl.value = isKnown ? settings.model : CUSTOM_MODEL_VALUE
		this.customModelWrapEl.toggleClass('is-visible', !isKnown)
		if (!isKnown) this.customModelInputEl.value = settings.model

		// 尺寸 / 质量（按模型能力给出可选项）
		this.fillSelect(this.sizeSelectEl, profile.sizes, settings.defaultSize)
		this.fillSelect(this.qualitySelectEl, profile.qualities, settings.defaultQuality)

		// 图片数量：仅模型支持多图时显示
		this.countFieldEl.toggleClass('is-hidden', !profile.supportsMultipleImages)
		if (profile.supportsMultipleImages) {
			this.countSelectEl.empty()
			const max = Math.min(MAX_IMAGE_COUNT, profile.maxImages)
			for (let i = 1; i <= max; i++) {
				this.countSelectEl.createEl('option', { text: `${i} 张`, value: String(i) })
			}
			this.imageCount = Math.min(this.imageCount, max)
			this.countSelectEl.value = String(this.imageCount)
		} else {
			this.imageCount = 1
		}

		this.updateModeLabels()
	}

	private applyModel(model: string): void {
		const next = model.trim()
		if (!next) {
			this.renderHeader()
			return
		}
		const profile = getModelProfile(next)
		const settings = this.plugin.settings
		const size = profile.sizes.some((option) => option.value === settings.defaultSize) ? settings.defaultSize : 'auto'
		const quality = profile.qualities.some((option) => option.value === settings.defaultQuality)
			? settings.defaultQuality
			: 'auto'
		void this.plugin.updateSettings({ model: next, defaultSize: size, defaultQuality: quality })
	}

	private applyCustomModel(): void {
		const value = this.customModelInputEl.value.trim()
		if (!value) {
			this.plugin.openSettings(true)
			new Notice('请输入模型 ID，例如 gpt-image-2.5-flare。')
			this.customModelInputEl.value = this.plugin.settings.model
			return
		}
		if (value === this.plugin.settings.model) {
			this.renderParamControls()
			return
		}
		this.applyModel(value)
	}

	private updateModeLabels(): void {
		if (!this.generateBtnEl) return
		const isEdit = this.mode === 'edit'
		this.generateTabBtn.toggleClass('is-active', !isEdit)
		this.editTabBtn.toggleClass('is-active', isEdit)
		this.promptLabelEl.setText(isEdit ? '修改要求' : '提示词')
		this.promptEl.setAttr(
			'placeholder',
			isEdit
				? '描述你想如何修改这张图片，例如：把背景换成秋天的森林，保持主体不变，光线更温暖'
				: '描述你想生成的画面，支持中文或英文。例如：一只戴着宇航头盔的橘猫漂浮在太空舱里，电影感打光，细节丰富'
		)
		this.generateBtnEl.empty()
		setIcon(this.generateBtnEl.createSpan({ cls: 'jxgai-btn-icon' }), isEdit ? 'wand-sparkles' : 'sparkles')
		this.generateBtnEl.createSpan({ text: this.requesting ? (isEdit ? '编辑中…' : '生成中…') : isEdit ? '编辑图片' : '生成图片' })
	}

	private renderEditPanel(): void {
		if (!this.editPanelEl) return
		this.editPanelEl.empty()
		this.editPanelEl.toggleClass('is-hidden', this.mode !== 'edit')
		if (this.mode !== 'edit') return

		const file = this.editSource
		if (file && this.app.vault.getAbstractFileByPath(file.path)) {
			const card = this.editPanelEl.createDiv({ cls: 'jxgai-edit-card' })
			const thumb = card.createDiv({ cls: 'jxgai-edit-thumb' })
			thumb.createEl('img', { attr: { src: this.app.vault.getResourcePath(file), alt: file.name } })
			const info = card.createDiv({ cls: 'jxgai-edit-info' })
			info.createDiv({ cls: 'jxgai-edit-name', text: file.name })
			info.createDiv({ cls: 'jxgai-edit-path', text: file.path })
			const btns = card.createDiv({ cls: 'jxgai-edit-btns' })
			const changeBtn = btns.createEl('button', {
				cls: 'jxgai-small-btn',
				text: '更换图片',
				attr: { type: 'button' }
			})
			const removeBtn = btns.createEl('button', {
				cls: 'jxgai-small-btn',
				text: '移除',
				attr: { type: 'button' }
			})
			this.registerDomEvent(changeBtn, 'click', () => this.openImagePicker())
			this.registerDomEvent(removeBtn, 'click', () => {
				this.setEditSource(null)
				void this.plugin.updateSettings({}).catch(() => undefined)
			})
			return
		}

		this.editSource = null
		const empty = this.editPanelEl.createDiv({ cls: 'jxgai-edit-empty' })
		const text = empty.createDiv({ cls: 'jxgai-edit-empty-text' })
		setIcon(text.createSpan({ cls: 'jxgai-edit-empty-icon' }), 'image-plus')
		text.createSpan({ text: '还没有选择要编辑的图片' })
		empty.createDiv({ cls: 'jxgai-edit-empty-hint', text: '支持 Vault 或本地图片（PNG、JPG、WebP）' })
		const btnRow = empty.createDiv({ cls: 'jxgai-edit-empty-actions' })
		const pickBtn = btnRow.createEl('button', {
			cls: 'jxgai-small-btn',
			text: '选择图片',
			attr: { type: 'button', title: '从当前知识库（Vault）中选择图片' }
		})
		const uploadBtn = btnRow.createEl('button', {
			cls: 'jxgai-small-btn jxgai-btn-upload',
			text: '本地上传',
			attr: { type: 'button', title: '从电脑本地选择图片，自动导入知识库后用于编辑' }
		})
		this.registerDomEvent(pickBtn, 'click', () => this.openImagePicker())
		this.registerDomEvent(uploadBtn, 'click', () => this.openLocalImagePicker())
	}

	/** 通过系统文件对话框选择本地图片，导入 Vault 附件目录后设为待编辑图片。 */
	private openLocalImagePicker(): void {
		const input = activeDocument.body.createEl('input', {
			type: 'file',
			cls: 'jxgai-hidden-file-input',
			attr: { accept: '.png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp' }
		})

		const cleanup = (): void => {
			input.remove()
		}

		input.addEventListener('cancel', cleanup, { once: true })
		input.addEventListener('change', () => {
			const picked = input.files?.[0]
			void (async () => {
				try {
					if (!picked || !this.rootEl?.isConnected) return
					const bytes = await picked.arrayBuffer()
					const file = await importLocalImageToVault(this.app, picked.name, bytes)
					this.setEditSource(file)
					this.focusPrompt()
					new Notice(`已导入本地图片：${file.path}`, 5000)
				} catch (error) {
					this.showError(error)
				} finally {
					cleanup()
				}
			})()
		})

		input.click()
	}

	private openImagePicker(): void {
		new ImagePickerModal(this.app, (file) => {
			this.setEditSource(file)
			this.focusPrompt()
		}).open()
	}

	setEditSource(file: TFile | null): void {
		this.editSource = file
		this.renderEditPanel()
	}

	private setMode(mode: CreatorMode): void {
		this.mode = mode
		this.updateModeLabels()
		this.renderEditPanel()
		this.renderStatus()
	}

	private updatePromptCount(): void {
		if (!this.promptCountEl || !this.promptEl) return
		const length = this.promptEl.value.length
		this.promptCountEl.setText(`${length} 字`)
	}

	// ------------------------------------------------------------------
	// 状态与结果渲染
	// ------------------------------------------------------------------

	private renderStatus(): void {
		if (!this.statusEl) return
		this.statusEl.empty()
		const status = this.status

		if (status.kind === 'idle') {
			const hint = this.statusEl.createDiv({ cls: 'jxgai-hint' })
			setIcon(hint.createSpan({ cls: 'jxgai-hint-icon' }), 'lightbulb')
			hint.createSpan({
				text:
					this.mode === 'edit'
						? '选择图片并填写修改要求后点击「编辑图片」。结果会自动保存到知识库，可预览并插入当前笔记。'
						: '输入提示词，点击「生成图片」，图片自动保存至知识库，可预览并添加到当前笔记。'
			})
			return
		}

		if (status.kind === 'loading') {
			const box = this.statusEl.createDiv({ cls: 'jxgai-loading' })
			box.createSpan({ cls: 'jxgai-spinner' })
			const content = box.createDiv({ cls: 'jxgai-loading-content' })
			this.loadingTextEl = content.createDiv({ cls: 'jxgai-loading-text' })
			this.updateLoadingText()
			content.createDiv({
				cls: 'jxgai-loading-sub',
				text: '图片生成通常需要 30–120 秒，高质量或批量生成会更久，请耐心等待。'
			})
			return
		}

		if (status.kind === 'cancelled') {
			const box = this.statusEl.createDiv({ cls: 'jxgai-status is-muted' })
			setIcon(box.createSpan({ cls: 'jxgai-status-icon' }), 'circle-slash')
			box.createSpan({ text: status.text })
			return
		}

		if (status.kind === 'success') {
			const box = this.statusEl.createDiv({
				cls: `jxgai-status ${status.level === 'warning' ? 'is-warning' : 'is-success'}`
			})
			setIcon(box.createSpan({ cls: 'jxgai-status-icon' }), status.level === 'warning' ? 'alert-triangle' : 'circle-check')
			box.createSpan({ text: status.text })
			return
		}

		const box = this.statusEl.createDiv({ cls: 'jxgai-status is-error' })
		setIcon(box.createSpan({ cls: 'jxgai-status-icon' }), 'circle-alert')
		const textWrap = box.createDiv({ cls: 'jxgai-error-text' })
		textWrap.createDiv({ cls: 'jxgai-error-message', text: status.message })
		if (status.detail) {
			textWrap.createDiv({ cls: 'jxgai-error-detail', text: status.detail })
		}
	}

	private updateLoadingText(): void {
		if (!this.loadingTextEl) return
		const elapsed = Math.max(0, Math.floor((Date.now() - this.loadingStartedAt) / 1000))
		const verb = this.mode === 'edit' ? '正在编辑图片' : '正在生成图片'
		const count = this.imageCount > 1 ? `（共 ${this.imageCount} 张）` : ''
		this.loadingTextEl.setText(`${verb}${count}… 已等待 ${elapsed} 秒`)
	}

	private startLoadingTimer(): void {
		this.stopLoadingTimer()
		this.loadingStartedAt = Date.now()
		this.loadingTimer = window.setInterval(() => this.updateLoadingText(), 500)
	}

	private stopLoadingTimer(): void {
		if (this.loadingTimer !== null) {
			window.clearInterval(this.loadingTimer)
			this.loadingTimer = null
		}
		this.loadingTextEl = null
	}

	private renderResults(): void {
		if (!this.resultsEl) return
		this.resultsEl.empty()
		if (this.results.length === 0) return

		const grid = this.resultsEl.createDiv({ cls: 'jxgai-grid' })
		this.results.forEach((result, index) => {
			const card = grid.createDiv({ cls: 'jxgai-card' })
			const thumb = card.createDiv({ cls: 'jxgai-thumb' })
			const img = thumb.createEl('img', {
				attr: { src: result.url, alt: `生成结果 ${index + 1}`, loading: 'lazy' }
			})
			this.registerDomEvent(img, 'click', () => {
				new ImagePreviewModal(this.app, result.url, `生成结果 ${index + 1}`).open()
			})

			const footer = card.createDiv({ cls: 'jxgai-card-footer' })
			if (result.savedPath) {
				const saved = footer.createDiv({ cls: 'jxgai-saved' })
				setIcon(saved.createSpan({ cls: 'jxgai-saved-icon' }), 'check')
				saved.createSpan({ text: result.savedPath })
				saved.setAttr('title', result.savedPath)
			} else {
				const unsaved = footer.createDiv({ cls: 'jxgai-unsaved' })
				setIcon(unsaved.createSpan({ cls: 'jxgai-unsaved-icon' }), 'alert-triangle')
				unsaved.createSpan({ text: result.saveError || '尚未保存到 Vault' })
			}
		})

		const allSaved = this.results.every((result) => Boolean(result.savedPath))
		const bar = this.resultsEl.createDiv({ cls: 'jxgai-result-actions' })

		const saveBtn = bar.createEl('button', {
			cls: 'jxgai-result-btn',
			attr: { type: 'button' }
		})
		setIcon(saveBtn.createSpan({ cls: 'jxgai-btn-icon' }), 'download')
		saveBtn.createSpan({ text: allSaved ? '已保存' : '保存图片' })
		saveBtn.disabled = allSaved || this.requesting
		this.registerDomEvent(saveBtn, 'click', () => void this.saveUnsavedResults())

		const insertBtn = bar.createEl('button', {
			cls: 'jxgai-result-btn',
			attr: { type: 'button' }
		})
		setIcon(insertBtn.createSpan({ cls: 'jxgai-btn-icon' }), 'file-plus-2')
		insertBtn.createSpan({ text: '插入当前笔记' })
		insertBtn.disabled = this.requesting
		this.registerDomEvent(insertBtn, 'click', () => void this.insertIntoActiveNote())

		const regenBtn = bar.createEl('button', {
			cls: 'jxgai-result-btn',
			attr: { type: 'button' }
		})
		setIcon(regenBtn.createSpan({ cls: 'jxgai-btn-icon' }), 'refresh-cw')
		regenBtn.createSpan({ text: '重新生成' })
		regenBtn.disabled = this.requesting
		this.registerDomEvent(regenBtn, 'click', () => void this.regenerate())
	}

	private updateActionButtons(): void {
		if (!this.generateBtnEl) return
		this.generateBtnEl.disabled = this.requesting
		this.cancelBtnEl.toggleClass('is-visible', this.requesting)
		this.clearBtnEl.disabled = false
		this.updateModeLabels()
		if (this.results.length > 0) this.renderResults()
	}

	private revokeResultUrls(): void {
		for (const result of this.results) {
			try {
				URL.revokeObjectURL(result.url)
			} catch {
				// 忽略无效 URL
			}
		}
	}

	private clearResults(): void {
		this.revokeResultUrls()
		this.results = []
	}

	// ------------------------------------------------------------------
	// 清空 / 保存 / 插入笔记 / 重新生成
	// ------------------------------------------------------------------

	private clearAll(): void {
		if (this.requesting) {
			this.cancelRequested = true
			this.requestSeq++
			this.requesting = false
			this.stopLoadingTimer()
		}
		this.clearResults()
		this.setPromptValue('')
		this.editSource = null
		this.autoInsert = null
		this.lastAction = null
		this.status = { kind: 'idle', text: '' }
		this.renderEditPanel()
		this.renderStatus()
		this.renderResults()
		this.updateActionButtons()
	}

	private getSaveFolderLabel(): string {
		const folder = sanitizeVaultFolder(this.plugin.settings.imageFolder)
		return folder || 'Obsidian 附件目录'
	}

	/** 逐张保存尚未保存的结果；失败信息写入 saveError，不抛出。 */
	private async saveResults(results: ResultItem[]): Promise<void> {
		const settings = this.plugin.settings
		const now = new Date()
		const total = results.length
		for (let i = 0; i < results.length; i++) {
			const result = results[i]
			if (result.savedPath) continue
			try {
				const saved = await saveImageToVault(
					this.app,
					{ bytes: result.bytes, ext: result.ext },
					{ folder: settings.imageFolder, now, index: i + 1, total }
				)
				result.savedPath = saved.path
				result.saveError = null
			} catch (error) {
				result.saveError = toImageCreatorError(error).message
			}
		}
	}

	private async saveUnsavedResults(): Promise<void> {
		if (this.results.length === 0) return
		await this.saveResults(this.results)
		const failed = this.results.filter((result) => !result.savedPath).length
		if (failed > 0) {
			this.status = {
				kind: 'success',
				level: 'warning',
				text: `仍有 ${failed} 张图片保存失败，请检查保存目录后重试。`
			}
			new Notice('仍有图片保存失败，请检查「设置 → 图片保存目录」。')
		} else {
			this.status = {
				kind: 'success',
				level: 'success',
				text: `已保存 ${this.results.length} 张图片到 ${this.getSaveFolderLabel()}`
			}
			new Notice('图片已保存到知识库。')
		}
		this.renderStatus()
		this.renderResults()
	}

	/**
	 * 选择用于插入链接的 Markdown 视图。
	 * 点击侧边栏按钮后活动叶子会变成插件视图，因此不能只看 getActiveViewOfType：
	 * 优先当前活动 Markdown 视图，其次最近使用的 Markdown 叶子，最后是任意已打开的 Markdown 叶子。
	 */
	private getTargetMarkdownView(): MarkdownView | null {
		const workspace = this.app.workspace
		const active = workspace.getActiveViewOfType(MarkdownView)
		if (active?.file) return active
		const recent = workspace.getMostRecentLeaf()
		if (recent && recent.view instanceof MarkdownView && recent.view.file) return recent.view
		for (const leaf of workspace.getLeavesOfType('markdown')) {
			if (leaf.view instanceof MarkdownView && leaf.view.file) return leaf.view
		}
		return null
	}

	private async insertIntoActiveNote(): Promise<void> {
		const mdView = this.getTargetMarkdownView()
		if (!mdView || !mdView.file) {
			new Notice('请先打开一篇 Markdown 笔记，再点击「插入当前笔记」。')
			return
		}
		await this.saveResults(this.results)
		const links = this.results
			.filter((result) => result.savedPath)
			.map((result) => buildImageLink(result.savedPath as string, this.plugin.settings.displayWidth))
		if (links.length === 0) {
			this.status = {
				kind: 'error',
				message: ERROR_MESSAGES.SAVE_FAILED!,
				detail: this.results.find((result) => result.saveError)?.saveError ?? undefined
			}
			this.renderStatus()
			this.renderResults()
			new Notice('图片尚未保存成功，无法插入笔记。请检查保存目录设置。')
			return
		}
		insertLinksAtCursor(mdView.editor, links.join('\n'))
		new Notice(`已插入 ${links.length} 张图片到「${mdView.file.basename}」`)
		this.renderResults()
	}

	/** 把图片链接插入到指定笔记的指定位置（用于「根据选中文字生成图片」的自动插入）。 */
	private async insertLinksAtTarget(target: AutoInsertTarget, links: string): Promise<boolean> {
		const file = this.app.vault.getAbstractFileByPath(target.filePath)
		if (!(file instanceof TFile)) return false

		const mdView = this.getTargetMarkdownView()
		if (mdView && mdView.file?.path === target.filePath) {
			const editor = mdView.editor
			const lastLine = editor.lastLine()
			const lastLineText = editor.getLine(lastLine) ?? ''
			if (target.line >= 0 && target.line <= lastLine) {
				const lineText = editor.getLine(target.line) ?? ''
				const ch = Math.max(0, Math.min(target.ch, lineText.length))
				const prefix = lineText.trim().length > 0 ? '\n\n' : ch === 0 ? '' : '\n'
				editor.replaceRange(`${prefix}${links}\n`, { line: target.line, ch })
			} else {
				const tailPrefix = lastLineText.trim().length > 0 ? '\n\n' : '\n'
				editor.replaceRange(`${tailPrefix}${links}\n`, { line: lastLine, ch: lastLineText.length })
			}
			editor.focus()
			return true
		}

		try {
			await this.app.vault.process(file, (content) => {
				const base = content.replace(/\s*$/, '')
				return `${base ? `${base}\n\n` : ''}${links}\n`
			})
			return true
		} catch (error) {
			console.debug('[jxgai] 追加图片链接到笔记失败：', error)
			return false
		}
	}

	private async regenerate(): Promise<void> {
		if (this.requesting) return
		const last = this.lastAction
		if (last) {
			if (last.mode === 'edit') {
				if (!last.editFile || !this.app.vault.getAbstractFileByPath(last.editFile.path)) {
					new Notice('原图片已不存在，请重新选择要编辑的图片。')
					return
				}
				this.setEditSource(last.editFile)
			}
			this.setPromptValue(last.prompt)
		}
		await this.runGenerate()
	}

	// ------------------------------------------------------------------
	// 生成主流程
	// ------------------------------------------------------------------

	private buildSnapshot(): ActionSnapshot {
		const settings = this.plugin.settings
		const profile = getModelProfile(settings.model)
		return {
			mode: this.mode,
			prompt: this.promptEl.value.trim(),
			model: settings.model,
			size: this.sizeSelectEl.value || 'auto',
			quality: this.qualitySelectEl.value || 'auto',
			n: profile.supportsMultipleImages ? this.imageCount : 1,
			editFile: this.editSource
		}
	}

	private showError(error: unknown): void {
		const err = toImageCreatorError(error)
		this.status = { kind: 'error', message: err.message, detail: err.detail }
		this.renderStatus()
		new Notice(err.message, 8000)
	}

	private async runGenerate(): Promise<void> {
		if (this.requesting) return
		const snapshot = this.buildSnapshot()

		if (!snapshot.prompt) {
			this.showError(new ImageCreatorError('EMPTY_PROMPT', ERROR_MESSAGES.EMPTY_PROMPT!))
			this.focusPrompt()
			return
		}
		if (snapshot.mode === 'edit') {
			if (!snapshot.editFile) {
				this.showError(new ImageCreatorError('UNSUPPORTED_IMAGE', '请先选择要编辑的图片，再点击「编辑图片」。'))
				return
			}
			if (!isEditableImagePath(snapshot.editFile.path)) {
				this.showError(new ImageCreatorError('UNSUPPORTED_IMAGE', ERROR_MESSAGES.UNSUPPORTED_IMAGE!))
				return
			}
			if (!this.app.vault.getAbstractFileByPath(snapshot.editFile.path)) {
				this.showError(new ImageCreatorError('UNSUPPORTED_IMAGE', '待编辑的图片已不存在，请重新选择图片。'))
				return
			}
		}

		const seq = ++this.requestSeq
		this.requesting = true
		this.cancelRequested = false
		this.lastAction = snapshot
		this.clearResults()
		this.status = { kind: 'loading' }
		this.renderStatus()
		this.renderResults()
		this.updateActionButtons()
		this.startLoadingTimer()

		const settings = this.plugin.settings
		try {
			let outputs: GeneratedImage[]
			if (snapshot.mode === 'edit' && snapshot.editFile) {
				const sourceBytes = await this.app.vault.readBinary(snapshot.editFile)
				if (seq !== this.requestSeq) return
				outputs = await editImage({
					apiKey: settings.apiKey,
					baseURL: settings.baseURL,
					model: snapshot.model,
					prompt: snapshot.prompt,
					size: snapshot.size,
					quality: snapshot.quality,
					n: snapshot.n,
					timeoutMs: settings.timeoutSeconds * 1000,
					source: { bytes: sourceBytes, fileName: snapshot.editFile.name }
				})
			} else {
				outputs = await generateImages({
					apiKey: settings.apiKey,
					baseURL: settings.baseURL,
					model: snapshot.model,
					prompt: snapshot.prompt,
					size: snapshot.size,
					quality: snapshot.quality,
					n: snapshot.n,
					timeoutMs: settings.timeoutSeconds * 1000
				})
			}
			if (seq !== this.requestSeq) return

			this.results = outputs.map((output) => ({
				id: ++this.resultSeq,
				bytes: output.bytes,
				mime: output.mime,
				ext: output.ext,
				url: URL.createObjectURL(new Blob([output.bytes], { type: output.mime })),
				savedPath: null,
				saveError: null
			}))

			// 自动保存到 Vault
			await this.saveResults(this.results)
			if (seq !== this.requestSeq) return

			const savedCount = this.results.filter((result) => result.savedPath).length
			const failedCount = this.results.length - savedCount
			const noun = `${this.results.length} 张图片`
			let text =
				failedCount === 0
					? `已生成 ${noun}，并保存到 ${this.getSaveFolderLabel()}`
					: `已生成 ${noun}，其中 ${failedCount} 张保存失败，可点击「保存图片」重试`
			let level: 'success' | 'warning' = failedCount === 0 ? 'success' : 'warning'

			if (snapshot.mode === 'generate' && this.autoInsert) {
				const target = this.autoInsert
				this.autoInsert = null
				const links = this.results
					.filter((result) => result.savedPath)
					.map((result) => buildImageLink(result.savedPath as string, settings.displayWidth))
				if (links.length > 0) {
					const inserted = await this.insertLinksAtTarget(target, links.join('\n'))
					if (inserted) {
						text += '，并已自动插入到笔记'
						new Notice(`已生成并插入 ${links.length} 张图片到笔记。`)
					} else {
						text += '；但自动插入笔记失败，请打开目标笔记后手动点击「插入当前笔记」'
						level = 'warning'
						new Notice('图片已保存，但自动插入笔记失败，请手动插入。')
					}
				} else {
					text += '；没有可插入的图片'
					level = 'warning'
				}
			}

			this.status = { kind: 'success', text, level }
			this.renderStatus()
			this.renderResults()
		} catch (error) {
			if (seq !== this.requestSeq) return
			console.debug('[jxgai] 图片请求失败：', error)
			if (this.cancelRequested) {
				this.status = { kind: 'cancelled', text: '已取消本次生成（后台请求可能仍在进行，结果会被忽略）。' }
				this.renderStatus()
			} else {
				this.showError(error)
			}
		} finally {
			if (seq === this.requestSeq) {
				this.requesting = false
				this.cancelRequested = false
				this.stopLoadingTimer()
				this.updateActionButtons()
			}
		}
	}

	private cancelGeneration(): void {
		if (!this.requesting) return
		this.cancelRequested = true
		this.requestSeq++
		this.requesting = false
		this.stopLoadingTimer()
		this.status = { kind: 'cancelled', text: '已取消本次生成（后台请求可能仍在进行，结果会被忽略）。' }
		this.renderStatus()
		this.updateActionButtons()
		new Notice('已取消本次生成。')
	}
}

/** 在当前光标/选区末尾插入图片链接，不覆盖已选中的原文。 */
function insertLinksAtCursor(editor: Editor, block: string): void {
	const cursor = editor.getCursor('to')
	const lineText = editor.getLine(cursor.line) ?? ''
	const prefix = lineText.trim().length > 0 ? '\n\n' : cursor.ch === 0 ? '' : '\n'
	editor.replaceRange(`${prefix}${block}\n`, cursor)
	editor.focus()
}
