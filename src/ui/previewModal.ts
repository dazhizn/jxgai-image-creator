import { App, Modal } from 'obsidian'

/** 点击生成结果后的大图预览弹窗。 */
export class ImagePreviewModal extends Modal {
	private readonly imageUrl: string
	private readonly caption: string

	constructor(app: App, imageUrl: string, caption: string) {
		super(app)
		this.imageUrl = imageUrl
		this.caption = caption
	}

	onOpen(): void {
		const { contentEl, modalEl } = this
		modalEl.addClass('jxgai-preview-modal')
		contentEl.empty()
		contentEl.createDiv({ cls: 'jxgai-preview-img-wrap' }).createEl('img', {
			attr: { src: this.imageUrl, alt: this.caption }
		})
		contentEl.createDiv({ cls: 'jxgai-preview-caption', text: this.caption })
	}

	onClose(): void {
		this.contentEl.empty()
	}
}
