import { App, Modal, Notice, setIcon, TFile } from 'obsidian'
import { getExtension, isEditableImagePath } from '../core/notes'

const MAX_RENDERED = 120

/** 从 Vault 中选择一张已有图片作为编辑输入。 */
export class ImagePickerModal extends Modal {
	private readonly onChoose: (file: TFile) => void
	private files: TFile[] = []
	private listEl: HTMLElement | null = null
	private countEl: HTMLElement | null = null

	constructor(app: App, onChoose: (file: TFile) => void) {
		super(app)
		this.onChoose = onChoose
	}

	onOpen(): void {
		const { contentEl, modalEl, titleEl } = this
		modalEl.addClass('jxgai-picker-modal')
		titleEl.setText('选择要编辑的图片')
		contentEl.empty()

		this.files = this.app.vault
			.getFiles()
			.filter((file) => isEditableImagePath(file.path))
			.sort((a, b) => b.stat.mtime - a.stat.mtime)

		const searchWrap = contentEl.createDiv({ cls: 'jxgai-picker-search' })
		const searchInput = searchWrap.createEl('input', {
			type: 'search',
			placeholder: '按文件名或路径筛选…',
			cls: 'jxgai-input'
		})

		this.countEl = contentEl.createDiv({ cls: 'jxgai-picker-count' })
		this.listEl = contentEl.createDiv({ cls: 'jxgai-picker-list' })

		searchInput.addEventListener('input', () => {
			this.renderList(searchInput.value)
		})
		this.renderList('')
		window.setTimeout(() => searchInput.focus(), 0)
	}

	private renderList(query: string): void {
		if (!this.listEl) return
		const listEl = this.listEl
		listEl.empty()
		const keyword = query.trim().toLowerCase()
		const matched = keyword
			? this.files.filter(
					(file) => file.name.toLowerCase().includes(keyword) || file.path.toLowerCase().includes(keyword)
				)
			: this.files

		if (this.countEl) {
			const suffix = matched.length > MAX_RENDERED ? `，仅显示前 ${MAX_RENDERED} 张，请用搜索缩小范围` : ''
			this.countEl.setText(
				this.files.length === 0
					? 'Vault 中暂无可编辑的图片'
					: `共 ${matched.length} 张可编辑图片（PNG / JPG / WebP）${suffix}`
			)
		}

		if (this.files.length === 0) {
			const empty = listEl.createDiv({ cls: 'jxgai-picker-empty' })
			setIcon(empty.createSpan({ cls: 'jxgai-picker-empty-icon' }), 'image-off')
			empty.createDiv({ text: '当前知识库中没有 PNG、JPG 或 WebP 图片。请先添加图片，或把要编辑的图片拖入 Vault。' })
			return
		}
		if (matched.length === 0) {
			listEl.createDiv({ cls: 'jxgai-picker-empty', text: `没有找到包含「${query.trim()}」的图片。` })
			return
		}

		for (const file of matched.slice(0, MAX_RENDERED)) {
			const row = listEl.createDiv({ cls: 'jxgai-picker-item' })
			row.setAttr('role', 'button')
			row.setAttr('tabindex', '0')
			const thumbWrap = row.createDiv({ cls: 'jxgai-picker-thumb' })
			thumbWrap.createEl('img', {
				attr: {
					src: this.app.vault.getResourcePath(file),
					alt: file.name,
					loading: 'lazy'
				}
			})
			const info = row.createDiv({ cls: 'jxgai-picker-info' })
			info.createDiv({ cls: 'jxgai-picker-name', text: file.name })
			info.createDiv({ cls: 'jxgai-picker-path', text: file.path })
			row.createSpan({ cls: 'jxgai-picker-ext', text: getExtension(file.path).toUpperCase() })

			const choose = () => {
				this.onChoose(file)
				this.close()
			}
			row.addEventListener('click', choose)
			row.addEventListener('keydown', (event: KeyboardEvent) => {
				if (event.key === 'Enter' || event.key === ' ') {
					event.preventDefault()
					choose()
				}
			})
		}
	}

	onClose(): void {
		this.contentEl.empty()
	}
}

/** 供命令等场景提示用。 */
export function notifyNoImage(): void {
	new Notice('未找到可编辑的图片。')
}
