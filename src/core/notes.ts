/**
 * 笔记中的图片链接解析与 Markdown 图片引用生成（纯函数）。
 */

export const EDITABLE_IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp']
export const ALL_IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg', 'avif']

export function getExtension(path: string): string {
	const clean = (path ?? '').split(/[?#]/)[0]
	const name = clean.substring(clean.lastIndexOf('/') + 1)
	const dot = name.lastIndexOf('.')
	return dot >= 0 ? name.slice(dot + 1).toLowerCase() : ''
}

export function isImagePath(path: string): boolean {
	return ALL_IMAGE_EXTENSIONS.includes(getExtension(path))
}

export function isEditableImagePath(path: string): boolean {
	return EDITABLE_IMAGE_EXTENSIONS.includes(getExtension(path))
}

/** 生成插入笔记的图片链接（Obsidian 原生 Wiki 嵌入格式）。 */
export function buildImageLink(vaultPath: string, displayWidth = 0): string {
	const path = (vaultPath ?? '').replace(/\\/g, '/').replace(/^\/+/, '').trim()
	if (!path) return ''
	if (displayWidth && displayWidth > 0) return `![[${path}|${displayWidth}]]`
	return `![[${path}]]`
}

export interface ImageReference {
	/** 链接目标（去掉别名、锚点与尺寸） */
	link: string
	/** 匹配文本在原文中的起始下标，用于按光标位置就近选择 */
	index: number
}

/** 解析一段文本里的图片引用：支持 ![[x.png]] / [[x.png]] / ![alt](path.png) / ![](<path.png>) */
export function parseImageReferences(text: string): ImageReference[] {
	const refs: ImageReference[] = []
	if (!text) return refs

	const wiki = /!?\[\[([^\]\n]+?)\]\]/g
	let m: RegExpExecArray | null
	while ((m = wiki.exec(text)) !== null) {
		const inner = m[1]
		const target = inner.split('|')[0].split('#')[0].trim()
		if (target) refs.push({ link: target, index: m.index })
	}

	const md = /!?\[[^\]]*\]\(\s*(<[^>]+>|[^)\s]+)(?:\s+["'][^"']*["'])?\s*\)/g
	while ((m = md.exec(text)) !== null) {
		let target = m[1].trim()
		if (target.startsWith('<') && target.endsWith('>')) target = target.slice(1, -1)
		try {
			target = decodeURIComponent(target)
		} catch {
			// 保留原始字符串
		}
		target = target.split('#')[0].split('?')[0].trim()
		if (target) refs.push({ link: target, index: m.index })
	}

	refs.sort((a, b) => a.index - b.index)
	return refs
}

/** 取文本中的第一个图片引用目标。 */
export function parseFirstImageLink(text: string): string | null {
	return parseImageReferences(text)[0]?.link ?? null
}

/** 在一行文本中按光标列号就近选择图片引用。 */
export function pickNearestImageLink(line: string, cursorCh: number): string | null {
	const refs = parseImageReferences(line)
	if (refs.length === 0) return null
	let best = refs[0]
	let bestDistance = Math.abs(refs[0].index - cursorCh)
	for (const ref of refs.slice(1)) {
		const distance = Math.abs(ref.index - cursorCh)
		if (distance < bestDistance) {
			best = ref
			bestDistance = distance
		}
	}
	return best.link
}

/** 校验并规范化用户填写的保存目录（相对 Vault 根目录）。 */
export function sanitizeVaultFolder(input: string): string {
	return (input ?? '')
		.trim()
		.replace(/\\/g, '/')
		.replace(/^\/+|\/+$/g, '')
		.replace(/\/{2,}/g, '/')
		.split('/')
		.map((segment) => segment.trim())
		.filter((segment) => segment && segment !== '.' && segment !== '..')
		.join('/')
}
