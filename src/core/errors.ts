/**
 * 图片创作错误类型与中文错误映射。
 *
 * 目标：普通学员只看到清晰的中文说明；底层细节放进 detail，仅用于界面小字提示与控制台日志，
 * 不直接展示异常堆栈。
 */

export type ImageErrorCode =
	| 'NO_API_KEY'
	| 'INVALID_BASE_URL'
	| 'INVALID_MODEL'
	| 'EMPTY_PROMPT'
	| 'UNSUPPORTED_IMAGE'
	| 'AUTH'
	| 'FORBIDDEN'
	| 'NOT_FOUND'
	| 'UNSUPPORTED_EDIT'
	| 'RATE_LIMIT'
	| 'MODEL_NOT_FOUND'
	| 'UNSUPPORTED_PARAM'
	| 'CONTENT_FILTER'
	| 'PAYLOAD_TOO_LARGE'
	| 'BAD_REQUEST'
	| 'SERVER'
	| 'TIMEOUT'
	| 'NETWORK'
	| 'INVALID_RESPONSE'
	| 'NO_IMAGE_DATA'
	| 'DECODE_FAILED'
	| 'DOWNLOAD_FAILED'
	| 'SAVE_FAILED'
	| 'CANCELLED'
	| 'UNKNOWN'

export interface ImageCreatorErrorOptions {
	detail?: string
	status?: number
	cause?: unknown
}

export class ImageCreatorError extends Error {
	readonly code: ImageErrorCode
	readonly detail?: string
	readonly status?: number

	constructor(code: ImageErrorCode, message: string, options: ImageCreatorErrorOptions = {}) {
		super(message)
		this.name = 'ImageCreatorError'
		this.code = code
		this.detail = options.detail
		this.status = options.status
		if (options.cause !== undefined) (this as { cause?: unknown }).cause = options.cause
	}
}

/** 常见错误的默认中文文案。 */
export const ERROR_MESSAGES: Partial<Record<ImageErrorCode, string>> = {
	NO_API_KEY: '尚未配置 API Key。请打开「设置 → JXG GPT Image Creator」填写 API Key。',
	INVALID_BASE_URL: 'API Base URL 格式不正确。请填写以 http:// 或 https:// 开头的接口地址，例如 https://api.openai.com/v1。',
	INVALID_MODEL: '尚未填写模型名称（Model ID）。请在设置或参数区填写，例如 gpt-image-2.5-flare。',
	EMPTY_PROMPT: '请先输入图片提示词，再开始生成。',
	UNSUPPORTED_IMAGE: '仅支持 PNG、JPG/JPEG、WebP 格式的图片，请更换图片后重试。',
	RATE_LIMIT: '请求过于频繁或账户额度不足（HTTP 429）。请稍后重试，并检查账户余额或中转站限流设置。',
	PAYLOAD_TOO_LARGE: '图片文件过大（HTTP 413）。请压缩或缩小待编辑的图片（建议小于 10MB）后重试。',
	CONTENT_FILTER: '提示词或图片未通过内容审核，请调整描述后重试。',
	TIMEOUT: '请求超时：等待图片生成的时间过长。请检查网络后重试，或在设置中调大「请求超时」。',
	NETWORK: '网络连接失败：无法连接到 API 地址。请检查网络、代理设置以及 API Base URL 是否正确。',
	INVALID_RESPONSE: 'API 返回格式异常：返回内容不是有效的 OpenAI 兼容 response，请确认 Base URL 指向正确的 OpenAI 兼容接口。',
	NO_IMAGE_DATA: 'API 返回成功，但响应中没有图片数据（缺少 b64_json 或 url）。请检查中转站或模型是否支持该接口。',
	DECODE_FAILED: '图片数据解码失败：返回的 Base64 内容无效，或解码结果不是有效的 PNG/JPEG/WebP/GIF 图片。',
	DOWNLOAD_FAILED: '图片已生成，但从 API 返回的 URL 下载图片失败。请检查图片链接是否可访问，或改用支持 Base64 返回的中转站。',
	SAVE_FAILED: '图片保存失败：无法写入 Vault 保存目录。请检查保存目录是否合法、Vault 是否有写入权限。',
	CANCELLED: '已取消本次生成。',
	UNKNOWN: '图片处理失败：发生了未预期的错误。请稍后重试，或查看开发者控制台了解详情。'
}

const truncate = (text: string, max = 300): string => {
	const clean = text.replace(/\s+/g, ' ').trim()
	return clean.length > max ? `${clean.slice(0, max)}…` : clean
}

/** 从 API 错误响应正文中提取可读信息（兼容 OpenAI 与常见中转站格式）。 */
export function extractApiErrorInfo(bodyText: string): { message: string; code: string; param: string; type: string } {
	const fallback = { message: truncate(bodyText || ''), code: '', param: '', type: '' }
	if (!bodyText) return fallback

	let json: unknown
	try {
		json = JSON.parse(bodyText)
	} catch {
		return fallback
	}
	if (!json || typeof json !== 'object') return fallback
	const root = json as Record<string, unknown>
	const errRaw = root.error ?? root
	const err = (errRaw && typeof errRaw === 'object' ? errRaw : {}) as Record<string, unknown>
	const pick = (...keys: string[]): string => {
		for (const key of keys) {
			const v = err[key] ?? root[key]
			if (typeof v === 'string' && v.trim()) return truncate(v)
		}
		return ''
	}
	const message = pick('message', 'msg', 'detail', 'error_msg') || fallback.message
	return {
		message,
		code: pick('code', 'error_code'),
		param: pick('param'),
		type: pick('type')
	}
}

const has = (text: string, patterns: RegExp[]): boolean => patterns.some((re) => re.test(text))

/** 从接口报错文本中猜测被拒绝的字段名。 */
export function guessRejectedParam(text: string, explicitParam: string): string {
	if (explicitParam) return explicitParam
	const m =
		/unknown parameter[:\s]+['"`]?([a-z_][a-z0-9_]*)/i.exec(text) ??
		/unrecognized request argument[^:]*:\s*['"`]?([a-z_][a-z0-9_]*)/i.exec(text) ??
		/unsupported (?:parameter|value)[^:]*[:\s]+['"`]?([a-z_][a-z0-9_]*)/i.exec(text) ??
		/额外参数[：:\s]+['"`]?([a-z_][a-z0-9_]*)/i.exec(text)
	return m ? m[1] : ''
}

export interface HttpErrorContext {
	status: number
	bodyText: string
	action: 'generate' | 'edit'
	model: string
}

/**
 * 把 HTTP 非 2xx 响应映射成面向用户的中文错误。
 */
export function mapHttpError(ctx: HttpErrorContext): ImageCreatorError {
	const { status, bodyText, action, model } = ctx
	const info = extractApiErrorInfo(bodyText)
	const upstream = info.message
	const text = `${upstream} ${info.code} ${info.type}`.toLowerCase()
	const detail = upstream ? `接口返回：${truncate(upstream, 240)}` : undefined

	const isEdit = action === 'edit'
	const editUnsupported = has(text, [
		/not\s+support(ed)?.*edit/,
		/unsupported.*edit/,
		/edit(s)?\s*(endpoint|api|interface)?\s*(is\s*)?not\s*support/,
		/invalid\s+url.*images\/edits/,
		/unknown\s+(url|endpoint|path)/,
		/不支持.*编辑/,
		/编辑接口.*不支持/
	])

	if (status === 401) {
		return new ImageCreatorError(
			'AUTH',
			'API 鉴权失败（HTTP 401）：请检查 API Key 是否正确、是否已过期，或是否需要使用该中转站发放的令牌。',
			{ status, detail }
		)
	}
	if (status === 403) {
		return new ImageCreatorError(
			'FORBIDDEN',
			`API 拒绝访问（HTTP 403）：当前 API Key 没有调用模型「${model}」或该接口的权限，或账户尚未完成验证。`,
			{ status, detail }
		)
	}
	if (isEdit && (status === 404 || status === 405 || editUnsupported)) {
		return new ImageCreatorError(
			'UNSUPPORTED_EDIT',
			'当前中转站或模型不支持图片编辑接口（/images/edits）。请更换支持编辑的模型或中转站；普通生成功能仍可使用。',
			{ status, detail }
		)
	}
	if (status === 404) {
		return new ImageCreatorError(
			'NOT_FOUND',
			'接口地址不存在（HTTP 404）：请检查 API Base URL 是否正确（通常以 /v1 结尾），以及中转站是否支持该接口。',
			{ status, detail }
		)
	}
	if (status === 413) {
		return new ImageCreatorError('PAYLOAD_TOO_LARGE', ERROR_MESSAGES.PAYLOAD_TOO_LARGE!, { status, detail })
	}
	if (status === 429) {
		return new ImageCreatorError('RATE_LIMIT', ERROR_MESSAGES.RATE_LIMIT!, { status, detail })
	}
	if (status >= 500) {
		return new ImageCreatorError(
			'SERVER',
			`API 服务端异常（HTTP ${status}）：中转站或模型服务暂时不可用，请稍后重试。`,
			{ status, detail }
		)
	}
	if (status === 400 || status === 422) {
		// 先看接口显式返回的 param 与文本中可确定的字段，避免把「尺寸/质量不支持」误判为模型错误
		const rejected = guessRejectedParam(text, info.param).toLowerCase()
		const paramKey = info.param.trim().toLowerCase()
		const sizeLike =
			rejected === 'size' || rejected === 'resolution' || rejected === 'dimensions' || rejected === 'aspect_ratio'
		const qualityLike = rejected === 'quality'
		const sizeText = has(text, [
			/\bsize\b[^.]{0,80}\b(not\s+supported|unsupported|invalid|out\s+of\s+range|must\s+be)\b/,
			/\b(invalid|unsupported|not\s+supported)\b[^.]{0,40}\bsize\b/,
			/图片尺寸|尺寸.*(不支持|无效|不正确)/
		])
		const qualityText = has(text, [
			/\bquality\b[^.]{0,80}\b(not\s+supported|unsupported|invalid|must\s+be)\b/,
			/\b(invalid|unsupported|not\s+supported)\b[^.]{0,40}\bquality\b/,
			/图片质量|质量.*(不支持|无效|不正确)/
		])
		const modelPattern = has(text, [
			/model.*(not\s*found|does\s*not\s*exist|doesn'?t\s*exist|not\s*exist|unknown|invalid|unavailable|not\s*support)/,
			/invalid\s+model/,
			/no\s+such\s+model/,
			/model_not_found/,
			/模型不存在|不支持的模型|模型.*不可用|无效.*模型/
		])

		const sizeError = (): ImageCreatorError =>
			new ImageCreatorError(
				'UNSUPPORTED_PARAM',
				'当前模型不支持所选图片尺寸。请在参数区更换尺寸（或选择「自动」）后重试。',
				{ status, detail }
			)
		const qualityError = (): ImageCreatorError =>
			new ImageCreatorError(
				'UNSUPPORTED_PARAM',
				'当前模型不支持所选图片质量。请在参数区更换质量（或选择「自动」）后重试。',
				{ status, detail }
			)
		const modelError = (): ImageCreatorError =>
			new ImageCreatorError(
				'MODEL_NOT_FOUND',
				`模型名称错误或当前 API 不支持该模型（model: ${model}）。请在设置或参数区检查 Model ID，或向中转站确认可用模型名称。`,
				{ status, detail }
			)
		const contentFilter = (): ImageCreatorError =>
			new ImageCreatorError('CONTENT_FILTER', ERROR_MESSAGES.CONTENT_FILTER!, { status, detail })
		const editError = (): ImageCreatorError =>
			new ImageCreatorError(
				'UNSUPPORTED_EDIT',
				'当前中转站或模型不支持图片编辑接口（/images/edits）。请更换支持编辑的模型或中转站；普通生成功能仍可使用。',
				{ status, detail }
			)

		if (sizeLike || (!rejected && sizeText)) return sizeError()
		if (rejected === 'model' || paramKey === 'model') return modelError()
		if (qualityLike || (!rejected && qualityText)) return qualityError()
		if (has(text, [/content.*(policy|filter|moderation)|safety|moderation|violat|审核|违规|敏感/])) {
			return contentFilter()
		}
		if (editUnsupported) return editError()
		if (modelPattern) return modelError()
		if (sizeText) return sizeError()
		if (qualityText) return qualityError()
		if (rejected || has(text, [/unsupported parameter|unknown parameter|unrecognized request argument|不支持.*参数|未知参数/])) {
			const label = rejected ? `「${rejected}」` : ''
			return new ImageCreatorError(
				'UNSUPPORTED_PARAM',
				`当前模型不支持请求中的参数${label}。请尝试把尺寸、质量改为「自动」，或更换支持该参数的模型。`,
				{ status, detail }
			)
		}
		return new ImageCreatorError(
			'BAD_REQUEST',
			`请求被 API 拒绝（HTTP ${status}）。${upstream ? `接口提示：${truncate(upstream, 240)}` : '请检查提示词与参数后重试。'}`,
			{ status, detail }
		)
	}

	return new ImageCreatorError(
		'UNKNOWN',
		`API 请求失败（HTTP ${status}）。${upstream ? `接口提示：${truncate(upstream, 160)}` : '请稍后重试。'}`,
		{ status, detail }
	)
}

/** 把 requestUrl 抛出的网络层异常映射为中文错误。 */
export function mapNetworkError(error: unknown): ImageCreatorError {
	const raw = error instanceof Error ? error.message : typeof error === 'string' ? error : ''
	// requestUrl 默认 throw=true 时，非 2xx 会以 "Request failed, status 401" 形式抛出。
	const statusMatch = /Request failed,\s*status\s+(\d{3})/i.exec(raw)
	if (statusMatch) {
		return mapHttpError({
			status: Number(statusMatch[1]),
			bodyText: '',
			action: 'generate',
			model: ''
		})
	}
	if (/abort|cancel/i.test(raw)) {
		return new ImageCreatorError('CANCELLED', ERROR_MESSAGES.CANCELLED!, { cause: error })
	}
	return new ImageCreatorError('NETWORK', ERROR_MESSAGES.NETWORK!, { detail: truncate(raw, 200), cause: error })
}

/** 把任意异常转成 ImageCreatorError，保证界面拿到的始终是中文提示。 */
export function toImageCreatorError(error: unknown): ImageCreatorError {
	if (error instanceof ImageCreatorError) return error
	return new ImageCreatorError('UNKNOWN', ERROR_MESSAGES.UNKNOWN!, {
		detail: error instanceof Error ? truncate(error.message, 200) : truncate(String(error), 200),
		cause: error
	})
}
