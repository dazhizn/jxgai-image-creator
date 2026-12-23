/**
 * multipart/form-data 请求体构造（用于 /images/edits 上传图片）。
 */

export interface MultipartFilePart {
	name: string
	filename: string
	contentType: string
	data: Uint8Array
}

export interface MultipartFieldPart {
	name: string
	value: string
}

export type MultipartPart = MultipartFilePart | MultipartFieldPart

const isFilePart = (part: MultipartPart): part is MultipartFilePart =>
	typeof (part as MultipartFilePart).filename === 'string'

/** 生成随机 boundary（不依赖 crypto，移动端也可用）。 */
export function createBoundary(): string {
	const random = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)
	return `----JxgAIImageCreator${Date.now().toString(36)}${random}`
}

/** 转义表单字段值中的引号与换行，避免破坏 multipart 结构。 */
const escapeFieldValue = (value: string): string => value.replace(/\r?\n/g, '\r\n')

export function buildMultipartForm(
	parts: MultipartPart[],
	boundary: string = createBoundary()
): { body: ArrayBuffer; contentType: string } {
	const encoder = new TextEncoder()
	const chunks: Uint8Array[] = []

	for (const part of parts) {
		let header = `--${boundary}\r\n`
		header += `Content-Disposition: form-data; name="${part.name}"`
		if (isFilePart(part)) {
			const safeName = part.filename.replace(/["\r\n]/g, '_')
			header += `; filename="${safeName}"\r\n`
			header += `Content-Type: ${part.contentType || 'application/octet-stream'}\r\n\r\n`
			chunks.push(encoder.encode(header))
			chunks.push(part.data)
			chunks.push(encoder.encode('\r\n'))
		} else {
			header += `\r\n\r\n${escapeFieldValue(part.value)}\r\n`
			chunks.push(encoder.encode(header))
		}
	}
	chunks.push(encoder.encode(`--${boundary}--\r\n`))

	const total = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0)
	const merged = new Uint8Array(total)
	let offset = 0
	for (const chunk of chunks) {
		merged.set(chunk, offset)
		offset += chunk.byteLength
	}

	return {
		body: merged.buffer,
		contentType: `multipart/form-data; boundary=${boundary}`
	}
}
