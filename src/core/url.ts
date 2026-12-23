/**
 * GPT Image API 端点与图片地址处理（纯函数，无 Obsidian 依赖，便于单元测试）。
 */

const ENDPOINT_SUFFIXES = ['/images/generations', '/images/edits', '/images/variations']

/**
 * 把用户填写的 Base URL 归一化为 OpenAI 兼容 API 根地址（以 /v1 结尾）。
 *
 * 接受以下写法：
 * - https://api.openai.com/v1
 * - https://api.openai.com/v1/
 * - https://api.openai.com
 * - https://relay.example.com/v1/images/generations
 * - https://relay.example.com/openai
 * 返回 "https://host/v1" 或 "https://host/openai/v1"，不会重复拼接 /v1。
 */
export function normalizeApiBase(input: string): string {
	const raw = (input ?? '').trim()
	if (!raw) throw new Error('EMPTY_BASE_URL')

	let url: URL
	try {
		url = new URL(raw)
	} catch {
		throw new Error('INVALID_BASE_URL')
	}
	if (url.protocol !== 'http:' && url.protocol !== 'https:') {
		throw new Error('INVALID_BASE_URL')
	}
	if (!url.hostname) throw new Error('INVALID_BASE_URL')

	let path = url.pathname.replace(/\/+$/, '')
	const lower = path.toLowerCase()

	for (const suffix of ENDPOINT_SUFFIXES) {
		if (lower.endsWith(suffix)) {
			path = path.slice(0, path.length - suffix.length)
			break
		}
	}
	path = path.replace(/\/+$/, '')

	if (!/\/v1$/i.test(path)) {
		path = `${path}/v1`
	}

	// URL.toString() 会重新编码路径；这里 path 已由 URL 解析，直接拼接保留编码结果。
	return `${url.origin}${path}`.replace(/\/+$/, '')
}

export type ImageEndpointAction = 'generations' | 'edits'

/** 生成完整接口地址：POST {base}/images/generations 或 /images/edits。 */
export function buildEndpoint(baseURL: string, action: ImageEndpointAction): string {
	return `${normalizeApiBase(baseURL)}/images/${action}`
}

/** 构造模型列表地址：GET {base}/models。 */
export function buildModelsEndpoint(baseURL: string): string {
	return `${normalizeApiBase(baseURL)}/models`
}

/**
 * 把 API 返回的图片地址解析为可下载的绝对地址。
 * - 绝对 http(s) 地址：原样返回
 * - data: 地址：原样返回
 * - 以 / 开头的相对地址：拼到 Base URL 所在站点的 origin
 */
export function resolveImageUrl(imageUrl: string, baseURL: string): string {
	const value = (imageUrl ?? '').trim()
	if (!value) throw new Error('EMPTY_IMAGE_URL')
	if (/^data:/i.test(value)) return value
	if (/^https?:\/\//i.test(value)) return value

	const base = normalizeApiBase(baseURL)
	if (value.startsWith('//')) {
		return `${new URL(base).protocol}${value}`
	}
	if (value.startsWith('/')) {
		return `${new URL(base).origin}${value}`
	}
	return new URL(value, `${base}/`).toString()
}
