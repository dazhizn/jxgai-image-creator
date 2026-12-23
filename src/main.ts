import { addIcon, App, MarkdownView, Notice, normalizePath, Plugin, TFile } from 'obsidian'
import {
	getExtension,
	isEditableImagePath,
	isImagePath,
	parseImageReferences,
	pickNearestImageLink
} from './core/notes'
import { normalizeApiBase } from './core/url'
import { fetchAvailableModels } from './api/modelListClient'
import { normalizeSettings, type JxgSettings } from './settings'
import { ICON_ID, ICON_SVG } from './ui/icon'
import { JxgSettingTab } from './ui/settingTab'
import { ImageCreatorView, VIEW_TYPE, type CreatorRequest } from './ui/view'

interface SettingModalApi {
	open?: () => void
	openTabById?: (id: string) => void
	close?: () => void
}

export default class JxgImageCreatorPlugin extends Plugin {
	settings: JxgSettings = normalizeSettings({})
	private pendingRequest: CreatorRequest | null = null

	async onload(): Promise<void> {
		await this.loadSettings()

		// 注册独立插件图标（侧边栏 / 视图页签使用）
		addIcon(ICON_ID, ICON_SVG)

		this.registerView(VIEW_TYPE, (leaf) => new ImageCreatorView(leaf, this))

		const ribbonIconEl = this.addRibbonIcon(ICON_ID, 'GPT Image 创作', () => {
			void this.openCreator({ mode: 'generate', focus: true })
		})
		ribbonIconEl.addClass('jxgai-ribbon-entry')

		// 命令面板（用户可在 设置 → 快捷键 中自行绑定快捷键）
		this.addCommand({
			id: 'open-image-creator',
			name: '打开图片创作面板',
			callback: () => {
				void this.openCreator({ mode: 'generate', focus: true })
			}
		})
		this.addCommand({
			id: 'generate-image-from-selection',
			name: '根据选中文字生成图片',
			callback: () => {
				void this.generateFromSelection()
			}
		})
		this.addCommand({
			id: 'edit-current-image',
			name: '编辑当前图片',
			callback: () => {
				void this.editCurrentImage()
			}
		})

		this.addSettingTab(new JxgSettingTab(this.app, this))
	}

	onunload(): void {
		this.pendingRequest = null
	}

	// ------------------------------------------------------------------
	// 配置读写
	// ------------------------------------------------------------------

	async loadSettings(): Promise<void> {
		this.settings = normalizeSettings(await this.loadData())
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings)
	}

	/** 更新一项或多项配置，持久保存并通知已打开的侧边栏刷新。 */
	async updateSettings(patch: Partial<JxgSettings>): Promise<void> {
		this.settings = normalizeSettings({ ...this.settings, ...patch })
		await this.saveSettings()
		this.notifySettingsChanged()
	}

	notifySettingsChanged(): void {
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE)) {
			if (leaf.view instanceof ImageCreatorView) leaf.view.onSettingsChanged()
		}
	}

	/**
	 * 从当前 API 的 GET /models 接口拉取模型列表并缓存。
	 * 失败时抛出中文 ImageCreatorError，不改动已有缓存。
	 */
	async refreshModelList(): Promise<string[]> {
		const snapshot = { apiKey: this.settings.apiKey, baseURL: this.settings.baseURL }
		const models = await fetchAvailableModels(snapshot)
		let fetchedFrom = snapshot.baseURL.trim()
		try {
			fetchedFrom = normalizeApiBase(snapshot.baseURL)
		} catch {
			// fetchAvailableModels 已校验过地址；这里理论上不会进入
		}
		await this.updateSettings({
			availableModels: models,
			modelsFetchedAt: Date.now(),
			modelsFetchedFrom: fetchedFrom
		})
		return models
	}

	/** 打开插件设置页；openTab 为 true 时定位到本插件。 */
	openSettings(openTab: boolean): void {
		const setting = (this.app as App & { setting?: SettingModalApi }).setting
		setting?.open?.()
		if (openTab) window.setTimeout(() => setting?.openTabById?.(this.manifest.id), 0)
	}

	// ------------------------------------------------------------------
	// 侧边栏
	// ------------------------------------------------------------------

	/** 打开（或聚焦）图片创作侧边栏，并把请求交给视图。 */
	async openCreator(request: CreatorRequest = {}): Promise<void> {
		const existing = this.app.workspace.getLeavesOfType(VIEW_TYPE)[0]
		if (existing) {
			await this.app.workspace.revealLeaf(existing)
			if (existing.view instanceof ImageCreatorView) {
				existing.view.applyRequest(request)
				return
			}
		}

		this.pendingRequest = request
		const leaf = this.app.workspace.getRightLeaf(false) ?? this.app.workspace.getLeaf(true)
		await leaf.setViewState({ type: VIEW_TYPE, active: true })
		await this.app.workspace.revealLeaf(leaf)
		if (leaf.view instanceof ImageCreatorView && this.pendingRequest) {
			const pending = this.consumePendingRequest()
			if (pending) leaf.view.applyRequest(pending)
		}
	}

	consumePendingRequest(): CreatorRequest | null {
		const pending = this.pendingRequest
		this.pendingRequest = null
		return pending
	}

	// ------------------------------------------------------------------
	// 命令：根据选中文字生成图片
	// ------------------------------------------------------------------

	async generateFromSelection(): Promise<void> {
		const mdView = this.app.workspace.getActiveViewOfType(MarkdownView)
		if (!mdView || !mdView.file) {
			new Notice('请先打开一篇 Markdown 笔记，并选中要生成图片的文字。')
			return
		}
		const editor = mdView.editor
		const selection = editor.getSelection()
		if (!selection.trim()) {
			new Notice('未选中文字：请先在笔记中选中一段文字，再执行「根据选中文字生成图片」。')
			return
		}
		const cursor = editor.getCursor('to')
		await this.openCreator({
			mode: 'generate',
			prompt: selection.trim(),
			editFile: null,
			autoInsert: { filePath: mdView.file.path, line: cursor.line, ch: cursor.ch },
			focus: true
		})
		new Notice('已把选中文字填入提示词，可修改后点击「生成图片」；生成成功会自动插入到笔记中。', 6000)
	}

	// ------------------------------------------------------------------
	// 命令：编辑当前图片
	// ------------------------------------------------------------------

	async editCurrentImage(): Promise<void> {
		const activeFile = this.app.workspace.getActiveFile()
		let file: TFile | null = null

		if (activeFile && isImagePath(activeFile.path)) {
			file = activeFile
		}

		if (!file) {
			const mdView = this.app.workspace.getActiveViewOfType(MarkdownView)
			if (!mdView || !mdView.file) {
				new Notice('未选择图片：请先打开一张图片，或在 Markdown 笔记中选中图片链接（如 ![[image.png]]）后重试。')
				return
			}
			const editor = mdView.editor
			const selection = editor.getSelection()
			file = this.resolveImageFromText(selection, mdView.file) ?? this.resolveImageAtCursor(mdView, mdView.file)
			if (!file) {
				new Notice(
					'未选择图片：请在笔记中选中图片链接（如 ![[image.png]] 或 ![](assets/a.png)），或把光标放在图片所在行，再执行本命令。'
				)
				return
			}
		}

		if (!isEditableImagePath(file.path)) {
			const ext = getExtension(file.path).toUpperCase() || '未知'
			new Notice(`该图片格式（${ext}）不支持编辑：请使用 PNG、JPG/JPEG 或 WebP 图片。`)
			return
		}

		await this.openCreator({
			mode: 'edit',
			editFile: file,
			prompt: '',
			autoInsert: null,
			focus: true
		})
	}

	/** 从选中文字里的图片链接解析出 Vault 图片文件。 */
	private resolveImageFromText(text: string, sourceFile: TFile): TFile | null {
		if (!text || !text.trim()) return null
		const refs = parseImageReferences(text)
		for (const ref of refs) {
			const file = this.resolveLinkTarget(ref.link, sourceFile)
			if (file) return file
		}
		// 选区本身就是图片路径或文件名的情况
		const trimmed = text.trim()
		if (!trimmed.includes('\n') && isImagePath(trimmed)) {
			return this.resolveLinkTarget(trimmed, sourceFile)
		}
		return null
	}

	/** 在光标所在行按距离就近解析图片链接。 */
	private resolveImageAtCursor(mdView: MarkdownView, sourceFile: TFile): TFile | null {
		const editor = mdView.editor
		const cursor = editor.getCursor()
		const line = editor.getLine(cursor.line) ?? ''
		const link = pickNearestImageLink(line, cursor.ch)
		return link ? this.resolveLinkTarget(link, sourceFile) : null
	}

	private resolveLinkTarget(link: string, sourceFile: TFile): TFile | null {
		const target = (link ?? '').trim()
		if (!target || /^(https?:|data:)/i.test(target)) return null

		const dest = this.app.metadataCache.getFirstLinkpathDest(target, sourceFile.path)
		if (dest instanceof TFile) return dest

		const direct = this.app.vault.getAbstractFileByPath(normalizePath(target))
		if (direct instanceof TFile) return direct

		// 相对当前笔记所在目录的路径
		const parent = sourceFile.parent?.path
		const relative = normalizePath(parent ? `${parent}/${target}` : target)
		const relativeFile = this.app.vault.getAbstractFileByPath(relative)
		if (relativeFile instanceof TFile) return relativeFile

		// 按文件名在 Vault 中查找（仅当目标带图片扩展名）
		if (isImagePath(target)) {
			const baseName = target.split('/').pop()?.toLowerCase() ?? ''
			const matches = this.app.vault.getFiles().filter((candidate) => candidate.name.toLowerCase() === baseName)
			if (matches.length > 0) return matches[0]
		}
		return null
	}

}
