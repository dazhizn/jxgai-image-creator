import { App, Notice, PluginSettingTab, Setting, setIcon } from 'obsidian'
import { getModelProfile, MODEL_PRESETS, DEFAULT_MODEL } from '../core/models'
import { isImageModelId } from '../core/modelList'
import { normalizeApiBase } from '../core/url'
import { DEFAULT_SETTINGS, isApiConfigured } from '../settings'
import type JxgImageCreatorPlugin from '../main'
import { ICON_ID } from './icon'

const DISPLAY_WIDTH_OPTIONS: Record<string, string> = {
	'0': '原始宽度（不限制）',
	'320': '320 px',
	'480': '480 px（推荐）',
	'640': '640 px',
	'800': '800 px'
}

const TIMEOUT_OPTIONS: Record<string, string> = {
	'60': '60 秒',
	'120': '120 秒',
	'180': '180 秒（推荐）',
	'300': '300 秒',
	'600': '600 秒'
}

// 说明：经典 display() API 在 Obsidian 1.7.2–1.12 可用，1.13+ 仍向后兼容；
// 为兼容更多学员的 Obsidian 版本，暂不切换到 1.13 才引入的声明式设置 API。
export class JxgSettingTab extends PluginSettingTab {
	private readonly plugin: JxgImageCreatorPlugin
	private statusPillEl: HTMLElement | null = null
	private modelsHintEl: HTMLElement | null = null

	constructor(app: App, plugin: JxgImageCreatorPlugin) {
		super(app, plugin)
		this.plugin = plugin
	}

	display(): void {
		const { containerEl } = this
		containerEl.empty()
		containerEl.addClass('jxgai-settings')

		this.renderBrand(containerEl)
		this.renderApiSection(containerEl)
		this.renderOutputSection(containerEl)
		this.renderAboutSection(containerEl)
	}

	// ------------------------------------------------------------------

	private renderBrand(containerEl: HTMLElement): void {
		const brand = containerEl.createDiv({ cls: 'jxgai-settings-brand' })
		const logo = brand.createDiv({ cls: 'jxgai-settings-logo' })
		setIcon(logo, ICON_ID)
		const text = brand.createDiv({ cls: 'jxgai-settings-brand-text' })
		text.createDiv({ cls: 'jxgai-settings-title', text: 'JXG GPT Image Creator' })
		text.createDiv({
			cls: 'jxgai-settings-subtitle',
			text: '在 Obsidian 中使用 GPT Image 生成与编辑图片，支持自定义 API 中转站。'
		})
		const meta = brand.createDiv({ cls: 'jxgai-settings-meta' })
		meta.createSpan({ text: `版本 ${this.plugin.manifest.version} · 作者 ${this.plugin.manifest.author}` })
		this.statusPillEl = meta.createSpan({ cls: 'jxgai-settings-pill' })
		this.refreshStatusPill()
	}

	private rerender(): void {
		this.display()
	}

	private refreshStatusPill(): void {
		if (!this.statusPillEl) return
		const configured = isApiConfigured(this.plugin.settings)
		this.statusPillEl.setText(configured ? 'API 已配置' : '尚未配置 API')
		this.statusPillEl.toggleClass('is-ok', configured)
		this.statusPillEl.toggleClass('is-warn', !configured)
	}

	private sectionHeading(containerEl: HTMLElement, text: string): void {
		new Setting(containerEl).setName(text).setHeading().settingEl.addClass('jxgai-settings-heading')
	}

	private renderApiSection(containerEl: HTMLElement): void {
		const settings = this.plugin.settings
		this.sectionHeading(containerEl, 'GPT Image API 配置')

		const note = containerEl.createDiv({ cls: 'jxgai-settings-note' })
		setIcon(note.createSpan({ cls: 'jxgai-settings-note-icon' }), 'shield-check')
		note.createSpan({
			text: '优先适配 OpenAI Images API 兼容接口（POST /images/generations 与 /images/edits）。API Key 仅保存在本机 Vault 的插件数据（data.json）中。'
		})

		// API Key
		let keyInput: HTMLInputElement | null = null
		const keySetting = new Setting(containerEl)
			.setName('API Key')
			.setDesc('必填。在设置界面中默认隐藏，点击右侧眼睛图标可临时查看。')
			.addText((text) => {
				keyInput = text.inputEl
				text.inputEl.type = 'password'
				text.inputEl.autocomplete = 'off'
				text.inputEl.spellcheck = false
				text.setPlaceholder('sk-...')
				text.setValue(settings.apiKey)
				text.onChange((value) => {
					void this.plugin.updateSettings({ apiKey: value }).then(() => this.refreshStatusPill())
				})
			})
			.addExtraButton((button) => {
				let visible = false
				button.setIcon('eye').setTooltip('显示 / 隐藏 API Key')
				button.onClick(() => {
					visible = !visible
					button.setIcon(visible ? 'eye-off' : 'eye')
					if (keyInput) keyInput.type = visible ? 'text' : 'password'
				})
			})
		keySetting.settingEl.addClass('jxgai-setting-key')

		// Base URL
		const urlHintEl = containerEl.createDiv({ cls: 'jxgai-url-hint' })
		const refreshUrlHint = (value: string): void => {
			urlHintEl.empty()
			if (!value.trim()) {
				urlHintEl.setText('未填写地址，将使用默认地址 https://api.openai.com/v1')
				urlHintEl.className = 'jxgai-url-hint is-muted'
				return
			}
			try {
				const base = normalizeApiBase(value)
				urlHintEl.empty()
				setIcon(urlHintEl.createSpan({ cls: 'jxgai-url-hint-icon' }), 'check')
				urlHintEl.createSpan({ text: `实际请求地址：${base}/images/generations` })
				urlHintEl.className = 'jxgai-url-hint is-ok'
			} catch {
				urlHintEl.empty()
				setIcon(urlHintEl.createSpan({ cls: 'jxgai-url-hint-icon' }), 'x')
				urlHintEl.createSpan({ text: '地址格式不正确，请填写以 http:// 或 https:// 开头的完整地址' })
				urlHintEl.className = 'jxgai-url-hint is-error'
			}
		}

		new Setting(containerEl)
			.setName('API Base URL')
			.setDesc(
				'支持 OpenAI 官方地址或任意兼容中转站，例如 https://api.openai.com/v1 或 https://your-relay.com/v1。填写站点根地址、带 /v1 的地址或完整接口地址均可，系统会自动整理，不会重复拼接 /v1。'
			)
			.addText((text) => {
				text.inputEl.spellcheck = false
				text.setPlaceholder(DEFAULT_SETTINGS.baseURL)
				text.setValue(settings.baseURL)
				refreshUrlHint(settings.baseURL)
				text.onChange((value) => {
					refreshUrlHint(value)
					void this.plugin.updateSettings({ baseURL: value }).then(() => this.refreshStatusPill())
				})
			})
			.addExtraButton((button) => {
				button
					.setIcon('rotate-ccw')
					.setTooltip('恢复默认地址')
					.onClick(() => {
						void this.plugin.updateSettings({ baseURL: DEFAULT_SETTINGS.baseURL }).then(() => this.rerender())
					})
			})

		// Model ID（可自定义，附预设建议 + 从 API 获取的模型）
		const fetchedModels = this.plugin.settings.availableModels ?? []
		const fetchedSet = new Set(fetchedModels)
		const datalistId = 'jxgai-model-presets'
		const datalist = containerEl.createEl('datalist', { attr: { id: datalistId } })
		for (const id of fetchedModels) {
			if (MODEL_PRESETS.some((preset) => preset.id === id)) continue
			datalist.createEl('option', { value: id, text: `${id} · 中转站返回` })
		}
		for (const preset of MODEL_PRESETS) {
			datalist.createEl('option', { value: preset.id, text: `${preset.label} · ${preset.note}` })
		}

		new Setting(containerEl)
			.setName('Model ID')
			.setDesc(
				'可填写任意兼容模型，不限于下拉建议。配置好 API Key 与 Base URL 后，点击下方「刷新模型列表」可从当前 API 获取支持的模型并直接选择。'
			)
			.addText((text) => {
				text.inputEl.spellcheck = false
				text.inputEl.setAttr('list', datalistId)
				text.setPlaceholder(DEFAULT_MODEL)
				text.setValue(settings.model)
				text.onChange((value) => {
					void this.plugin.updateSettings({ model: value }).then(() => this.refreshStatusPill())
				})
			})
			.addExtraButton((button) => {
				button
					.setIcon('rotate-ccw')
					.setTooltip('恢复推荐模型')
					.onClick(() => {
						void this.plugin.updateSettings({ model: DEFAULT_MODEL }).then(() => this.rerender())
					})
			})

		// 中转站模型列表：从 GET /models 拉取，下拉直接选择 + 刷新按钮
		this.modelsHintEl = containerEl.createDiv({ cls: 'jxgai-url-hint jxgai-models-hint' })
		this.renderModelsHint()

		new Setting(containerEl)
			.setName('中转站模型列表')
			.setDesc(
				'调用当前 Base URL 的 /models 接口获取可用模型（图片类模型排在前并标注）。获取后可在下拉中直接选择，也可以在「Model ID」中手动填写。'
			)
			.addDropdown((dropdown) => {
				const options: Record<string, string> = {}
				if (fetchedModels.length === 0) {
					options[''] = '暂无模型列表（请点击右侧刷新）'
				} else {
					if (!fetchedSet.has(settings.model)) options[''] = '选择中转站返回的模型…'
					for (const id of fetchedModels) {
						options[id] = isImageModelId(id) ? `${id} · 图片` : id
					}
				}
				dropdown.addOptions(options)
				dropdown.setValue(fetchedSet.has(settings.model) ? settings.model : '')
				dropdown.onChange((value) => {
					if (!value) return
					void this.plugin.updateSettings({ model: value }).then(() => {
						this.refreshStatusPill()
						this.rerender()
					})
				})
			})
			.addButton((button) => {
				button
					.setButtonText('刷新模型列表')
					.setIcon('refresh-cw')
					.onClick(() => {
						button.setDisabled(true)
						button.setButtonText('获取中…')
						this.setModelsHint('正在从当前 API 获取模型列表…', 'muted')
						void this.plugin
							.refreshModelList()
							.then((models) => {
								new Notice(`已获取 ${models.length} 个模型，可在「中转站模型列表」下拉中选择。`, 6000)
								this.rerender()
								const preview = models.slice(0, 8).join('、')
								this.setModelsHint(
									`已获取 ${models.length} 个模型：${preview}${models.length > 8 ? ' 等' : ''}`,
									'ok'
								)
							})
							.catch((error: unknown) => {
								const message =
									error instanceof Error && error.message
										? error.message
										: '获取模型列表失败，请检查网络、API Key 与 Base URL。'
								new Notice(message, 8000)
								button.setDisabled(false)
								button.setButtonText('刷新模型列表')
								this.setModelsHint(message, 'error')
							})
					})
			})
	}

	private renderModelsHint(): void {
		const settings = this.plugin.settings
		const models = settings.availableModels ?? []
		if (models.length === 0) {
			this.setModelsHint('尚未获取模型列表。填写 API Key 与 Base URL 后，点击右侧「刷新模型列表」。', 'muted')
			return
		}
		const time = settings.modelsFetchedAt ? new Date(settings.modelsFetchedAt).toLocaleString() : '未知时间'
		let currentBase = ''
		try {
			currentBase = normalizeApiBase(settings.baseURL)
		} catch {
			currentBase = ''
		}
		if (settings.modelsFetchedFrom && currentBase && settings.modelsFetchedFrom !== currentBase) {
			this.setModelsHint(
				`已缓存 ${models.length} 个模型（来源 ${settings.modelsFetchedFrom}，上次刷新 ${time}）。当前 Base URL 已变更，建议重新点击「刷新模型列表」。`,
				'warn'
			)
			return
		}
		this.setModelsHint(`已获取 ${models.length} 个模型，上次刷新：${time}。`, 'ok')
	}

	private setModelsHint(text: string, tone: 'ok' | 'error' | 'muted' | 'warn'): void {
		if (!this.modelsHintEl) return
		const cls = tone === 'warn' ? 'is-error' : `is-${tone}`
		this.modelsHintEl.empty()
		setIcon(this.modelsHintEl.createSpan({ cls: 'jxgai-url-hint-icon' }), tone === 'ok' ? 'check' : 'info')
		this.modelsHintEl.createSpan({ text })
		this.modelsHintEl.className = `jxgai-url-hint jxgai-models-hint ${cls}`
	}

	private renderOutputSection(containerEl: HTMLElement): void {
		const settings = this.plugin.settings
		const profile = getModelProfile(settings.model)
		this.sectionHeading(containerEl, '图片保存与默认参数')

		new Setting(containerEl)
			.setName('图片保存目录')
			.setDesc(
				'相对于 Vault 根目录的文件夹路径，例如 assets/gpt-image。目录不存在时会自动创建；同名文件不会被覆盖，会自动追加序号。留空则使用 Obsidian 当前的附件保存目录设置。'
			)
			.addText((text) => {
				text.inputEl.spellcheck = false
				text.setPlaceholder('留空 = 使用 Obsidian 附件保存目录')
				text.setValue(settings.imageFolder)
				text.onChange((value) => {
					void this.plugin.updateSettings({ imageFolder: value })
				})
			})

		const sizeOptions: Record<string, string> = {}
		for (const option of profile.sizes) sizeOptions[option.value] = option.label
		new Setting(containerEl)
			.setName('默认图片尺寸')
			.setDesc('侧边栏会按当前模型能力显示可选的尺寸；默认尺寸会带入侧边栏参数区。')
			.addDropdown((dropdown) => {
				dropdown.addOptions(sizeOptions)
				dropdown.setValue(settings.defaultSize)
				dropdown.onChange((value) => {
					void this.plugin.updateSettings({ defaultSize: value })
				})
			})

		const qualityOptions: Record<string, string> = {}
		for (const option of profile.qualities) qualityOptions[option.value] = option.label
		new Setting(containerEl)
			.setName('默认图片质量')
			.setDesc('「自动」表示不提交 quality 参数，由模型自行决定；更高画质通常耗时更长、费用更高。')
			.addDropdown((dropdown) => {
				dropdown.addOptions(qualityOptions)
				dropdown.setValue(settings.defaultQuality)
				dropdown.onChange((value) => {
					void this.plugin.updateSettings({ defaultQuality: value })
				})
			})

		const widthOptions = { ...DISPLAY_WIDTH_OPTIONS }
		if (!(String(settings.displayWidth) in widthOptions)) {
			widthOptions[String(settings.displayWidth)] = `${settings.displayWidth} px`
		}
		new Setting(containerEl)
			.setName('插入笔记的显示宽度')
			.setDesc('插入笔记时使用 Obsidian 原生嵌入格式：![[图片路径|宽度]]。选择「原始宽度」时不带宽度参数。')
			.addDropdown((dropdown) => {
				dropdown.addOptions(widthOptions)
				dropdown.setValue(String(settings.displayWidth))
				dropdown.onChange((value) => {
					void this.plugin.updateSettings({ displayWidth: Number(value) })
				})
			})

		const timeoutOptions = { ...TIMEOUT_OPTIONS }
		if (!(String(settings.timeoutSeconds) in timeoutOptions)) {
			timeoutOptions[String(settings.timeoutSeconds)] = `${settings.timeoutSeconds} 秒`
		}
		new Setting(containerEl)
			.setName('请求超时')
			.setDesc('单次生成/编辑请求的最长等待时间。GPT Image 生成高质量图片通常需要 30–120 秒；网络较慢或使用高质量档位时可适当调大。')
			.addDropdown((dropdown) => {
				dropdown.addOptions(timeoutOptions)
				dropdown.setValue(String(settings.timeoutSeconds))
				dropdown.onChange((value) => {
					void this.plugin.updateSettings({ timeoutSeconds: Number(value) })
				})
			})
	}

	private renderAboutSection(containerEl: HTMLElement): void {
		this.sectionHeading(containerEl, '关于与许可')

		const about = containerEl.createDiv({ cls: 'jxgai-settings-about' })
		about.createDiv({
			text: '本插件是专注 GPT Image 的 Obsidian 图片创作工具。'
		})
		about.createDiv({
			text: 'API Key、Base URL 与模型配置只保存在当前 Vault 的插件数据文件（plugins/jxgai-image-creator/data.json）中；插件不会把密钥发送到除你配置的 API 地址以外的任何地方。'
		})

		new Setting(containerEl)
			.setName('打开图片创作侧边栏')
			.setDesc('也可以点击左侧 Ribbon 图标「GPT Image 创作」，或在命令面板执行「打开图片创作面板」。')
			.addButton((button) => {
				button
					.setButtonText('打开侧边栏')
					.setCta()
					.onClick(() => {
						void this.plugin.openCreator({ mode: 'generate', focus: true })
						const setting = (this.app as App & { setting?: { close?: () => void } }).setting
						setting?.close?.()
					})
			})

		new Setting(containerEl)
			.setName('开源许可')
			.setDesc('Apache License 2.0 · Copyright (c) 2026 JxgAI')
			.addButton((button) => {
				button.setButtonText('查看许可说明').onClick(() => {
					new Notice(
						'本插件采用 Apache License 2.0，完整许可文本见插件目录中的 LICENSE 文件；第三方声明见 NOTICE 文件。',
						10000
					)
				})
			})
	}
}

