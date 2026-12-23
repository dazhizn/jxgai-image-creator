/**
 * 插件设置与默认值。
 */
import { DEFAULT_MODEL, getModelProfile } from './core/models'

export interface JxgSettings {
	/** OpenAI 兼容 API Key（仅保存在本机 Vault 的插件数据中） */
	apiKey: string
	/** API Base URL，例如 https://api.openai.com/v1 或中转站地址 */
	baseURL: string
	/** 模型 ID，可为任意兼容模型 */
	model: string
	/** 图片保存目录（相对 Vault 根目录）；留空时使用 Obsidian 的附件保存目录 */
	imageFolder: string
	/** 默认图片尺寸 */
	defaultSize: string
	/** 默认图片质量 */
	defaultQuality: string
	/** 插入笔记时的显示宽度（像素）；0 表示按原图宽度 */
	displayWidth: number
	/** 请求超时（秒） */
	timeoutSeconds: number
	/** 最近一次从 /models 接口获取到的模型 ID 列表（缓存） */
	availableModels: string[]
	/** 模型列表获取时间戳（毫秒）；0 表示尚未获取 */
	modelsFetchedAt: number
	/** 获取模型列表时使用的 API 根地址，用于提示缓存是否过期 */
	modelsFetchedFrom: string
}

export const DEFAULT_SETTINGS: JxgSettings = {
	apiKey: '',
	baseURL: 'https://api.openai.com/v1',
	model: DEFAULT_MODEL,
	imageFolder: '',
	defaultSize: 'auto',
	defaultQuality: 'auto',
	displayWidth: 480,
	timeoutSeconds: 180,
	availableModels: [],
	modelsFetchedAt: 0,
	modelsFetchedFrom: ''
}

const clampNumber = (value: unknown, fallback: number, min: number, max: number): number => {
	if (value === null || value === undefined || value === '') return fallback
	const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value.trim()) : NaN
	if (!Number.isFinite(n)) return fallback
	return Math.min(max, Math.max(min, Math.round(n)))
}

const asString = (value: unknown, fallback: string): string => (typeof value === 'string' ? value : fallback)

/** 合并已保存数据与默认值，并修正越界/类型不正确的字段。 */
export function normalizeSettings(raw: unknown): JxgSettings {
	const data = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof JxgSettings, unknown>>
	const model = asString(data.model, DEFAULT_SETTINGS.model).trim() || DEFAULT_SETTINGS.model
	const profile = getModelProfile(model)

	const size = asString(data.defaultSize, DEFAULT_SETTINGS.defaultSize)
	const quality = asString(data.defaultQuality, DEFAULT_SETTINGS.defaultQuality)

	const rawModels = Array.isArray(data.availableModels) ? data.availableModels : []
	const availableModels: string[] = []
	const seenModels = new Set<string>()
	for (const item of rawModels) {
		if (typeof item !== 'string') continue
		const id = item.trim()
		if (!id || seenModels.has(id)) continue
		seenModels.add(id)
		availableModels.push(id)
		if (availableModels.length >= 500) break
	}

	return {
		apiKey: asString(data.apiKey, DEFAULT_SETTINGS.apiKey).trim(),
		baseURL: asString(data.baseURL, DEFAULT_SETTINGS.baseURL).trim() || DEFAULT_SETTINGS.baseURL,
		model,
		imageFolder: asString(data.imageFolder, DEFAULT_SETTINGS.imageFolder).trim(),
		defaultSize: profile.sizes.some((option) => option.value === size) ? size : 'auto',
		defaultQuality: profile.qualities.some((option) => option.value === quality) ? quality : 'auto',
		displayWidth: clampNumber(data.displayWidth, DEFAULT_SETTINGS.displayWidth, 0, 1600),
		timeoutSeconds: clampNumber(data.timeoutSeconds, DEFAULT_SETTINGS.timeoutSeconds, 15, 900),
		availableModels,
		modelsFetchedAt: clampNumber(data.modelsFetchedAt, 0, 0, 4102444800000),
		modelsFetchedFrom: asString(data.modelsFetchedFrom, '').trim()
	}
}

/** 判断设置是否已具备发起请求的基本条件。 */
export function isApiConfigured(settings: JxgSettings): boolean {
	return Boolean(settings.apiKey.trim() && settings.baseURL.trim() && settings.model.trim())
}
