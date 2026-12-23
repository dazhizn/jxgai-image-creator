/**
 * GPT Image API 客户端。
 *
 * 通过 Obsidian 内置 requestUrl 发送请求：可绕过浏览器 CORS 限制，桌面端与移动端均可用，
 * 也不会附带 OpenAI SDK 的 X-Stainless-* 请求头（部分中转站的允许头列表会拒绝这些头）。
 */
import { requestUrl, type RequestUrlParam, type RequestUrlResponse } from 'obsidian'
import { decodeBase64Image, sniffImageType, toArrayBuffer, typeFromContentType, type ImageType } from '../core/base64'
import { ERROR_MESSAGES, ImageCreatorError, mapHttpError, mapNetworkError } from '../core/errors'
import { buildImageParams } from '../core/models'
import { buildEndpoint, resolveImageUrl } from '../core/url'
import { buildMultipartForm } from './multipart'
import { extractEmbeddedError, extractImageItems, parseJsonBody } from './response'

export const DEFAULT_TIMEOUT_MS = 180_000

export interface ImageRequestConfig {
	apiKey: string
	baseURL: string
	model: string
	/** 超时时间（毫秒） */
	timeoutMs?: number
}

export interface GenerateImageOptions extends ImageRequestConfig {
	prompt: string
	size?: string
	quality?: string
	n?: number
}

export interface EditImageOptions extends ImageRequestConfig {
	prompt: string
	size?: string
	quality?: string
	n?: number
	source: {
		bytes: ArrayBuffer
		fileName: string
		/** 可选；实际以文件扩展名为准 */
		mimeType?: string
	}
}

export interface GeneratedImage {
	bytes: ArrayBuffer
	mime: string
	ext: string
	byteLength: number
	/** 图片来源：接口直接返回 Base64，或通过 URL 下载 */
	source: 'b64' | 'url'
}

export interface PreparedRequest {
	url: string
	init: RequestUrlParam
}

const EDITABLE_MIME_BY_EXT: Record<string, string> = {
	png: 'image/png',
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	webp: 'image/webp'
}

interface ValidatedConfig {
	apiKey: string
	baseURL: string
	model: string
	timeoutMs: number
}

function validateConfig(config: ImageRequestConfig): ValidatedConfig {
	const apiKey = (config.apiKey ?? '').trim()
	const model = (config.model ?? '').trim()
	if (!apiKey) {
		throw new ImageCreatorError('NO_API_KEY', ERROR_MESSAGES.NO_API_KEY!)
	}
	if (!model) {
		throw new ImageCreatorError('INVALID_MODEL', ERROR_MESSAGES.INVALID_MODEL!)
	}
	let endpointBase: string
	try {
		endpointBase = buildEndpoint(config.baseURL, 'generations')
	} catch {
		throw new ImageCreatorError('INVALID_BASE_URL', ERROR_MESSAGES.INVALID_BASE_URL!)
	}
	// 用完整接口地址反推根地址，确保后续 edit / 下载复用同一套规则。
	const base = endpointBase.replace(/\/images\/generations$/, '')
	const timeoutMs =
		typeof config.timeoutMs === 'number' && config.timeoutMs > 0 ? config.timeoutMs : DEFAULT_TIMEOUT_MS
	return { apiKey, baseURL: base, model, timeoutMs }
}

function authHeaders(apiKey: string): Record<string, string> {
	return {
		Authorization: `Bearer ${apiKey}`,
		Accept: 'application/json'
	}
}

/** 构造图片生成请求（POST {base}/images/generations）。 */
export function buildGenerateRequest(options: GenerateImageOptions): PreparedRequest {
	const cfg = validateConfig(options)
	const prompt = (options.prompt ?? '').trim()
	if (!prompt) throw new ImageCreatorError('EMPTY_PROMPT', ERROR_MESSAGES.EMPTY_PROMPT!)

	const params = buildImageParams({
		model: cfg.model,
		prompt,
		size: options.size,
		quality: options.quality,
		n: options.n
	})

	return {
		url: buildEndpoint(cfg.baseURL, 'generations'),
		init: {
			url: buildEndpoint(cfg.baseURL, 'generations'),
			method: 'POST',
			contentType: 'application/json',
			headers: authHeaders(cfg.apiKey),
			body: JSON.stringify(params),
			throw: false
		}
	}
}

/** 构造图片编辑请求（POST {base}/images/edits，multipart/form-data）。 */
export function buildEditRequest(options: EditImageOptions): PreparedRequest {
	const cfg = validateConfig(options)
	const prompt = (options.prompt ?? '').trim()
	if (!prompt) throw new ImageCreatorError('EMPTY_PROMPT', ERROR_MESSAGES.EMPTY_PROMPT!)

	const fileName = (options.source?.fileName ?? '').trim() || 'image.png'
	const ext = fileName.includes('.') ? fileName.split('.').pop()!.toLowerCase() : ''
	const mimeType = EDITABLE_MIME_BY_EXT[ext]
	if (!mimeType) {
		throw new ImageCreatorError('UNSUPPORTED_IMAGE', ERROR_MESSAGES.UNSUPPORTED_IMAGE!)
	}
	const sourceBytes = options.source?.bytes
	if (!sourceBytes || sourceBytes.byteLength === 0) {
		throw new ImageCreatorError('UNSUPPORTED_IMAGE', '待编辑的图片内容为空，请重新选择图片。')
	}

	const params = buildImageParams({
		model: cfg.model,
		prompt,
		size: options.size,
		quality: options.quality,
		n: options.n
	})
	const form = buildMultipartForm([
		{
			name: 'image',
			filename: fileName,
			contentType: mimeType,
			data: new Uint8Array(sourceBytes)
		},
		...Object.entries(params).map(([name, value]) => ({ name, value: String(value) }))
	])

	const url = buildEndpoint(cfg.baseURL, 'edits')
	return {
		url,
		init: {
			url,
			method: 'POST',
			contentType: form.contentType,
			headers: authHeaders(cfg.apiKey),
			body: form.body,
			throw: false
		}
	}
}

/** 带超时的 requestUrl 调用，并统一网络层错误。 */
async function sendRequest(param: RequestUrlParam, timeoutMs: number): Promise<RequestUrlResponse> {
	let timer: number | undefined
	const timeout = new Promise<never>((_, reject) => {
		timer = window.setTimeout(() => {
			reject(new ImageCreatorError('TIMEOUT', ERROR_MESSAGES.TIMEOUT!, { detail: `超过 ${Math.round(timeoutMs / 1000)} 秒未返回` }))
		}, timeoutMs)
	})
	try {
		return await Promise.race([requestUrl(param), timeout])
	} catch (error) {
		if (error instanceof ImageCreatorError) throw error
		throw mapNetworkError(error)
	} finally {
		if (timer !== undefined) window.clearTimeout(timer)
	}
}

function getHeader(headers: Record<string, string> | undefined, name: string): string {
	if (!headers) return ''
	const target = name.toLowerCase()
	for (const [key, value] of Object.entries(headers)) {
		if (key.toLowerCase() === target) return String(value ?? '')
	}
	return ''
}

function toGeneratedImage(bytes: Uint8Array, source: 'b64' | 'url', contentType = ''): GeneratedImage {
	const type: ImageType | null = sniffImageType(bytes) ?? typeFromContentType(contentType)
	if (!type) {
		throw new ImageCreatorError(
			source === 'url' ? 'DOWNLOAD_FAILED' : 'DECODE_FAILED',
			source === 'url' ? ERROR_MESSAGES.DOWNLOAD_FAILED! : ERROR_MESSAGES.DECODE_FAILED!,
			{ detail: '返回的数据不是有效的 PNG / JPEG / WebP / GIF 图片' }
		)
	}
	const buffer = toArrayBuffer(bytes)
	return {
		bytes: buffer,
		mime: type.mime,
		ext: type.ext,
		byteLength: buffer.byteLength,
		source
	}
}

async function downloadImage(
	imageUrl: string,
	baseURL: string,
	timeoutMs: number
): Promise<GeneratedImage> {
	if (/^data:/i.test(imageUrl)) {
		return toGeneratedImage(decodeBase64Image(imageUrl), 'b64')
	}
	let absolute: string
	try {
		absolute = resolveImageUrl(imageUrl, baseURL)
	} catch (error) {
		throw new ImageCreatorError('DOWNLOAD_FAILED', ERROR_MESSAGES.DOWNLOAD_FAILED!, {
			detail: `图片地址无效：${imageUrl.slice(0, 120)}`,
			cause: error
		})
	}

	const response = await sendRequest({ url: absolute, method: 'GET', throw: false }, timeoutMs)
	if (response.status < 200 || response.status >= 300) {
		throw new ImageCreatorError(
			'DOWNLOAD_FAILED',
			ERROR_MESSAGES.DOWNLOAD_FAILED!,
			{ status: response.status, detail: `下载图片返回 HTTP ${response.status}` }
		)
	}
	const bytes = new Uint8Array(response.arrayBuffer)
	if (bytes.byteLength === 0) {
		throw new ImageCreatorError('DOWNLOAD_FAILED', ERROR_MESSAGES.DOWNLOAD_FAILED!, {
			detail: '下载到的图片内容为空'
		})
	}
	const contentType = getHeader(response.headers, 'content-type')
	return toGeneratedImage(bytes, 'url', contentType)
}

async function materializeResponse(
	json: unknown,
	ctx: { action: 'generate' | 'edit'; model: string; baseURL: string; timeoutMs: number }
): Promise<GeneratedImage[]> {
	const { items } = extractImageItems(json)
	const outputs: GeneratedImage[] = []
	let firstError: unknown = null

	for (const item of items) {
		try {
			if (item.b64_json) {
				outputs.push(toGeneratedImage(decodeBase64Image(item.b64_json), 'b64'))
			} else if (item.url) {
				outputs.push(await downloadImage(item.url, ctx.baseURL, ctx.timeoutMs))
			}
		} catch (error) {
			if (!firstError) firstError = error
			console.debug('[jxgai] 处理返回图片失败：', error)
		}
	}

	if (outputs.length === 0) {
		throw firstError instanceof ImageCreatorError
			? firstError
			: new ImageCreatorError('NO_IMAGE_DATA', ERROR_MESSAGES.NO_IMAGE_DATA!)
	}
	return outputs
}

async function executePrepared(
	prepared: PreparedRequest,
	cfg: { action: 'generate' | 'edit'; model: string; baseURL: string; timeoutMs: number }
): Promise<GeneratedImage[]> {
	const response = await sendRequest(prepared.init, cfg.timeoutMs)
	const text = typeof response.text === 'string' ? response.text : ''

	if (response.status < 200 || response.status >= 300) {
		throw mapHttpError({
			status: response.status,
			bodyText: text,
			action: cfg.action,
			model: cfg.model
		})
	}

	const json = parseJsonBody(text, response.status)
	const embedded = extractEmbeddedError(json, {
		action: cfg.action,
		model: cfg.model,
		status: response.status
	})
	if (embedded) throw embedded

	return materializeResponse(json, cfg)
}

/** 调用图片生成接口并返回解码后的图片列表。 */
export async function generateImages(options: GenerateImageOptions): Promise<GeneratedImage[]> {
	const cfg = validateConfig(options)
	const prepared = buildGenerateRequest(options)
	return executePrepared(prepared, {
		action: 'generate',
		model: cfg.model,
		baseURL: cfg.baseURL,
		timeoutMs: cfg.timeoutMs
	})
}

/** 调用图片编辑接口并返回解码后的图片列表。 */
export async function editImage(options: EditImageOptions): Promise<GeneratedImage[]> {
	const cfg = validateConfig(options)
	const prepared = buildEditRequest(options)
	return executePrepared(prepared, {
		action: 'edit',
		model: cfg.model,
		baseURL: cfg.baseURL,
		timeoutMs: cfg.timeoutMs
	})
}
