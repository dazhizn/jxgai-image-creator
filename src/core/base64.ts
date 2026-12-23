/**
 * Base64 解码与图片格式识别（纯函数）。
 */
import { ImageCreatorError, ERROR_MESSAGES } from './errors'

export interface ImageType {
	mime: string
	ext: string
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

/** 根据文件头识别图片格式；无法识别时返回 null。 */
export function sniffImageType(bytes: Uint8Array): ImageType | null {
	if (!bytes || bytes.length < 4) return null

	if (bytes.length >= 8 && PNG_SIGNATURE.every((b, i) => bytes[i] === b)) {
		return { mime: 'image/png', ext: 'png' }
	}
	if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
		return { mime: 'image/jpeg', ext: 'jpg' }
	}
	if (
		bytes.length >= 12 &&
		bytes[0] === 0x52 &&
		bytes[1] === 0x49 &&
		bytes[2] === 0x46 &&
		bytes[3] === 0x46 &&
		bytes[8] === 0x57 &&
		bytes[9] === 0x45 &&
		bytes[10] === 0x42 &&
		bytes[11] === 0x50
	) {
		return { mime: 'image/webp', ext: 'webp' }
	}
	if (
		bytes.length >= 6 &&
		bytes[0] === 0x47 &&
		bytes[1] === 0x49 &&
		bytes[2] === 0x46 &&
		bytes[3] === 0x38 &&
		(bytes[4] === 0x37 || bytes[4] === 0x39) &&
		bytes[5] === 0x61
	) {
		return { mime: 'image/gif', ext: 'gif' }
	}
	return null
}

/** 根据 Content-Type 推断扩展名（仅在无法读取文件头时兜底）。 */
export function typeFromContentType(contentType: string | undefined | null): ImageType | null {
	const ct = (contentType ?? '').toLowerCase()
	if (ct.includes('image/png')) return { mime: 'image/png', ext: 'png' }
	if (ct.includes('image/jpeg') || ct.includes('image/jpg')) return { mime: 'image/jpeg', ext: 'jpg' }
	if (ct.includes('image/webp')) return { mime: 'image/webp', ext: 'webp' }
	if (ct.includes('image/gif')) return { mime: 'image/gif', ext: 'gif' }
	return null
}

/** 去掉 data URL 前缀，例如 "data:image/png;base64,xxxx" → "xxxx"。 */
export function stripDataUrl(base64: string): string {
	const value = (base64 ?? '').trim()
	if (!/^data:/i.test(value)) return value
	const comma = value.indexOf(',')
	return comma >= 0 ? value.slice(comma + 1) : ''
}

/**
 * 把接口返回的 Base64 字符串解码为字节数组。
 * 兼容 data URL 前缀、换行/空格、URL-safe 字符与缺失的结尾填充。
 * 解码失败或结果不是有效图片时抛出 DECODE_FAILED。
 */
export function decodeBase64Image(input: string): Uint8Array {
	const stripped = stripDataUrl(input)
	let normalized = stripped.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/')
	if (!normalized) {
		throw new ImageCreatorError('DECODE_FAILED', ERROR_MESSAGES.DECODE_FAILED!)
	}
	const remainder = normalized.length % 4
	if (remainder === 1) {
		throw new ImageCreatorError('DECODE_FAILED', ERROR_MESSAGES.DECODE_FAILED!)
	}
	if (remainder > 0) normalized += '='.repeat(4 - remainder)
	if (!/^[A-Za-z0-9+/]+={0,2}$/.test(normalized)) {
		throw new ImageCreatorError('DECODE_FAILED', ERROR_MESSAGES.DECODE_FAILED!)
	}

	let binary: string
	try {
		binary = atob(normalized)
	} catch (error) {
		throw new ImageCreatorError('DECODE_FAILED', ERROR_MESSAGES.DECODE_FAILED!, {
			detail: error instanceof Error ? error.message : undefined,
			cause: error
		})
	}

	const bytes = new Uint8Array(binary.length)
	for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
	if (bytes.length === 0) {
		throw new ImageCreatorError('DECODE_FAILED', ERROR_MESSAGES.DECODE_FAILED!)
	}
	if (!sniffImageType(bytes)) {
		throw new ImageCreatorError('DECODE_FAILED', ERROR_MESSAGES.DECODE_FAILED!, {
			detail: '解码结果不是 PNG / JPEG / WebP / GIF 图片数据'
		})
	}
	return bytes
}

/** 字节数组转 ArrayBuffer（用于写入 Vault 或作为请求体）。 */
export function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
	if (bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength) {
		return bytes.buffer as ArrayBuffer
	}
	return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
}
