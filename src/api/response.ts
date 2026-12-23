/**
 * Images API 响应解析（纯函数）。
 */
import { ImageCreatorError, ERROR_MESSAGES, mapHttpError } from '../core/errors'

export interface RawImageItem {
	b64_json?: string
	url?: string
}

export interface ParsedImageResponse {
	items: RawImageItem[]
	revisedPrompts: string[]
}

/** 解析响应文本为 JSON；失败时抛出 INVALID_RESPONSE。 */
export function parseJsonBody(text: string, status: number): unknown {
	const raw = (text ?? '').trim()
	if (!raw) {
		throw new ImageCreatorError('INVALID_RESPONSE', ERROR_MESSAGES.INVALID_RESPONSE!, {
			status,
			detail: 'API 返回了空响应体'
		})
	}
	try {
		return JSON.parse(raw) as unknown
	} catch (error) {
		throw new ImageCreatorError('INVALID_RESPONSE', ERROR_MESSAGES.INVALID_RESPONSE!, {
			status,
			detail: `无法解析 JSON：${raw.slice(0, 120)}`,
			cause: error
		})
	}
}

/**
 * 如果响应 JSON 中带有 error 字段（部分中转站以 HTTP 200 返回错误），转换为中文错误；
 * 否则返回 null。
 */
export function extractEmbeddedError(
	json: unknown,
	ctx: { action: 'generate' | 'edit'; model: string; status: number }
): ImageCreatorError | null {
	if (!json || typeof json !== 'object') return null
	const root = json as Record<string, unknown>
	if (root.error && (typeof root.error === 'object' || typeof root.error === 'string')) {
		const normalized = typeof root.error === 'string' ? { error: { message: root.error } } : json
		const mapped = mapHttpError({
			status: ctx.status === 200 ? 400 : ctx.status,
			bodyText: JSON.stringify(normalized),
			action: ctx.action,
			model: ctx.model
		})
		if (ctx.status === 200) {
			mapped.message = mapped.message.replace(/HTTP \d{3}/g, 'API 错误响应')
		}
		return mapped
	}
	// 少数中转站使用 success:false + message
	if (root.success === false) {
		const message = typeof root.message === 'string' ? root.message : JSON.stringify(json)
		return mapHttpError({
			status: 400,
			bodyText: JSON.stringify({ error: { message } }),
			action: ctx.action,
			model: ctx.model
		})
	}
	return null
}

/** 从响应 JSON 中提取图片数组（b64_json 或 url）。 */
export function extractImageItems(json: unknown): ParsedImageResponse {
	if (!json || typeof json !== 'object') {
		throw new ImageCreatorError('INVALID_RESPONSE', ERROR_MESSAGES.INVALID_RESPONSE!)
	}
	const root = json as Record<string, unknown>
	const data = root.data
	if (!Array.isArray(data)) {
		const keys = Object.keys(root).slice(0, 6).join(', ') || '空对象'
		throw new ImageCreatorError('INVALID_RESPONSE', ERROR_MESSAGES.INVALID_RESPONSE!, {
			detail: `响应中缺少 data 数组（实际字段：${keys}）`
		})
	}

	const items: RawImageItem[] = []
	const revisedPrompts: string[] = []
	for (const entry of data) {
		if (!entry || typeof entry !== 'object') continue
		const record = entry as Record<string, unknown>
		const b64 = typeof record.b64_json === 'string' ? record.b64_json.trim() : ''
		const url = typeof record.url === 'string' ? record.url.trim() : ''
		if (b64 || url) items.push({ b64_json: b64 || undefined, url: url || undefined })
		if (typeof record.revised_prompt === 'string' && record.revised_prompt.trim()) {
			revisedPrompts.push(record.revised_prompt.trim())
		}
	}

	if (items.length === 0) {
		throw new ImageCreatorError('NO_IMAGE_DATA', ERROR_MESSAGES.NO_IMAGE_DATA!, {
			detail: 'data 数组为空，或其中的元素既没有 b64_json 也没有 url'
		})
	}
	return { items, revisedPrompts }
}
