/**
 * 中转站模型列表解析（纯函数）。
 *
 * 兼容 OpenAI `GET /v1/models` 的标准返回 `{ data: [{ id: "..." }] }`，
 * 也兼容少数中转站返回的 `{ models: [...] }` 或字符串数组。
 */
import { ImageCreatorError } from './errors'

/** 粗略判断是否为图片类模型，仅用于排序与标注，不做过滤。 */
export function isImageModelId(id: string): boolean {
	const value = (id ?? '').trim()
	if (!value) return false
	return /(gpt-image|chatgpt-image|dall-?e|image|flux|stable[-_ ]?diffusion|sdxl|midjourney|seedream|seededit|kolors|ideogram|recraft|nano[-_ ]?banana|imagen|wanx|jimeng|kling)/i.test(
		value
	)
}

const MAX_MODELS = 500

function extractRawList(json: unknown): unknown[] | null {
	if (Array.isArray(json)) return json.map((entry: unknown) => entry)
	if (!json || typeof json !== 'object') return null
	const root = json as Record<string, unknown>
	if (Array.isArray(root.data)) return root.data.map((entry: unknown) => entry)
	if (Array.isArray(root.models)) return root.models.map((entry: unknown) => entry)
	// 少数中转站包一层 result
	if (root.result && typeof root.result === 'object') {
		const result = root.result as Record<string, unknown>
		if (Array.isArray(result.data)) return result.data.map((entry: unknown) => entry)
	}
	return null
}

function toModelId(entry: unknown): string {
	if (typeof entry === 'string') return entry.trim()
	if (!entry || typeof entry !== 'object') return ''
	const record = entry as Record<string, unknown>
	for (const key of ['id', 'name', 'model']) {
		const value = record[key]
		if (typeof value === 'string' && value.trim()) return value.trim()
	}
	return ''
}

/**
 * 解析模型列表响应，返回去重后的模型 ID 列表（图片类模型排在前面）。
 * 响应结构不符合预期或列表为空时抛出中文错误。
 */
export function parseModelListResponse(json: unknown): string[] {
	const rawList = extractRawList(json)
	if (!rawList) {
		throw new ImageCreatorError('INVALID_RESPONSE', '获取模型列表失败：API 返回格式异常（缺少 data 数组）。', {
			detail: '期望 OpenAI 兼容的 /models 响应：{ data: [{ id: "..." }] }'
		})
	}

	const seen = new Set<string>()
	const ids: string[] = []
	for (const entry of rawList) {
		const id = toModelId(entry)
		if (!id || seen.has(id)) continue
		seen.add(id)
		ids.push(id)
		if (ids.length >= MAX_MODELS) break
	}

	if (ids.length === 0) {
		throw new ImageCreatorError(
			'INVALID_RESPONSE',
			'获取模型列表失败：API 返回了空的模型列表。当前令牌分组可能没有可用模型，请检查中转站的令牌分组配置。',
			{ detail: 'data 数组为空或不包含任何 id 字段' }
		)
	}

	return ids.sort((a, b) => {
		const imageDiff = Number(isImageModelId(b)) - Number(isImageModelId(a))
		if (imageDiff !== 0) return imageDiff
		return a.localeCompare(b)
	})
}
