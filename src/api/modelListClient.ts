/**
 * 从 OpenAI 兼容接口 GET {base}/models 拉取中转站可用模型列表。
 *
 * 仅用于设置页的「刷新模型列表」功能；请求发往用户自己配置的 Base URL，
 * Key 不会发送到其他地址。拉取失败不影响手动填写 Model ID 与生图/编辑。
 */
import { requestUrl, type RequestUrlParam, type RequestUrlResponse } from 'obsidian'
import { ERROR_MESSAGES, ImageCreatorError, extractApiErrorInfo, mapNetworkError } from '../core/errors'
import { parseModelListResponse } from '../core/modelList'
import { buildModelsEndpoint } from '../core/url'
import { parseJsonBody } from './response'

export const DEFAULT_MODELS_TIMEOUT_MS = 30_000

export interface ModelListConfig {
	apiKey: string
	baseURL: string
	timeoutMs?: number
}

export function buildModelListUrl(baseURL: string): string {
	return buildModelsEndpoint(baseURL)
}

async function sendModelRequest(param: RequestUrlParam, timeoutMs: number): Promise<RequestUrlResponse> {
	let timer: number | undefined
	const timeout = new Promise<never>((_, reject) => {
		timer = window.setTimeout(() => {
			reject(
				new ImageCreatorError('TIMEOUT', '获取模型列表超时，请检查网络或 API Base URL 是否可访问。', {
					detail: `超过 ${Math.round(timeoutMs / 1000)} 秒未返回`
				})
			)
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

function mapModelsHttpError(status: number, bodyText: string): ImageCreatorError {
	if (status === 401) {
		return new ImageCreatorError(
			'AUTH',
			'获取模型列表失败：API Key 无效或已过期（HTTP 401）。请检查 API Key 是否填写正确。',
			{ status }
		)
	}
	if (status === 403) {
		return new ImageCreatorError(
			'FORBIDDEN',
			'获取模型列表失败：当前 API Key 无权读取模型列表（HTTP 403）。可以跳过此步，直接在 Model ID 中手动填写模型名。',
			{ status }
		)
	}
	if (status === 404 || status === 405) {
		return new ImageCreatorError(
			'NOT_FOUND',
			`获取模型列表失败：当前中转站未提供 /models 接口（HTTP ${status}）。可以跳过此步，直接在 Model ID 中手动填写模型名。`,
			{ status }
		)
	}
	if (status === 429) {
		return new ImageCreatorError('RATE_LIMIT', '获取模型列表失败：请求过于频繁（HTTP 429），请稍后重试。', { status })
	}
	const info = extractApiErrorInfo(bodyText)
	return new ImageCreatorError(
		'UNKNOWN',
		`获取模型列表失败（HTTP ${status}）：${info.message || '服务端返回错误'}`,
		{ status, detail: info.message }
	)
}

/** 拉取中转站支持的模型列表（已去重并排序）。 */
export async function fetchAvailableModels(config: ModelListConfig): Promise<string[]> {
	const apiKey = (config.apiKey ?? '').trim()
	if (!apiKey) {
		throw new ImageCreatorError('NO_API_KEY', ERROR_MESSAGES.NO_API_KEY!)
	}

	let url: string
	try {
		url = buildModelsEndpoint(config.baseURL)
	} catch {
		throw new ImageCreatorError('INVALID_BASE_URL', ERROR_MESSAGES.INVALID_BASE_URL!)
	}

	const timeoutMs =
		typeof config.timeoutMs === 'number' && config.timeoutMs > 0 ? config.timeoutMs : DEFAULT_MODELS_TIMEOUT_MS

	const response = await sendModelRequest(
		{
			url,
			method: 'GET',
			headers: {
				Authorization: `Bearer ${apiKey}`,
				Accept: 'application/json'
			},
			throw: false
		},
		timeoutMs
	)
	const text = typeof response.text === 'string' ? response.text : ''

	if (response.status < 200 || response.status >= 300) {
		throw mapModelsHttpError(response.status, text)
	}

	const json = parseJsonBody(text, response.status)
	if (json && typeof json === 'object' && !Array.isArray(json)) {
		const root = json as Record<string, unknown>
		if (root.error || root.success === false) {
			const info = extractApiErrorInfo(text)
			throw new ImageCreatorError(
				'BAD_REQUEST',
				`获取模型列表失败：${info.message || '中转站返回了错误响应'}`,
				{ status: response.status }
			)
		}
	}
	return parseModelListResponse(json)
}
