/**
 * GPT Image 模型能力配置。
 *
 * 不同模型支持的参数不同（尺寸、质量、数量），请求时只提交模型支持的参数，
 * 避免向中转站/模型强行提交不支持的字段。
 */

export interface SelectOption {
	value: string
	label: string
}

export interface ModelProfile {
	/** 当前模型是否支持一次生成多张图片（n 参数） */
	supportsMultipleImages: boolean
	/** 单次请求最多可生成的图片数量 */
	maxImages: number
	/** 可选的图片尺寸（含 auto） */
	sizes: SelectOption[]
	/** 可选的图片质量（含 auto） */
	qualities: SelectOption[]
}

export interface ModelPreset {
	id: string
	label: string
	note: string
}

/** 推荐模型与常见兼容模型。用户仍可填写任意其他兼容模型 ID。 */
export const MODEL_PRESETS: ModelPreset[] = [
	{ id: 'gpt-image-2.5-flare', label: 'gpt-image-2.5-flare', note: '官方推荐 · 日常快速生成' },
	{ id: 'gpt-image-2.5-sunburst', label: 'gpt-image-2.5-sunburst', note: '官方推荐 · 编辑精度优先' },
	{ id: 'gpt-image-2.6-flare', label: 'gpt-image-2.6-flare', note: '新一代 · 快速迭代' },
	{ id: 'gpt-image-2.6-sunburst', label: 'gpt-image-2.6-sunburst', note: '新一代 · 精细视觉' },
	{ id: 'gpt-image-2', label: 'gpt-image-2', note: '上一代 · 兼容多数中转站' },
	{ id: 'gpt-image-1.5', label: 'gpt-image-1.5', note: '旧版 · 仅旧中转站可用' },
	{ id: 'gpt-image-1', label: 'gpt-image-1', note: '旧版 · 仅旧中转站可用' },
	{ id: 'chatgpt-image-latest', label: 'chatgpt-image-latest', note: '别名 · 兼容中转站' }
]

export const DEFAULT_MODEL = 'gpt-image-2.5-flare'

export const SIZE_OPTIONS: Record<string, string> = {
	auto: '自动',
	'1024x1024': '1024×1024（方形）',
	'1536x1024': '1536×1024（横版）',
	'1024x1536': '1024×1536（竖版）',
	'2048x2048': '2048×2048（高清方形）',
	'2560x1440': '2560×1440（16:9 宽屏）',
	'3840x2160': '3840×2160（4K 宽屏）'
}

export const QUALITY_OPTIONS: Record<string, string> = {
	auto: '自动',
	low: '低（更快）',
	medium: '中',
	high: '高',
	xhigh: '超高',
	max: '极致'
}

const BASE_SIZES = ['auto', '1024x1024', '1536x1024', '1024x1536']
const EXTENDED_SIZES = [...BASE_SIZES, '2048x2048', '2560x1440']
const ULTRA_SIZES = [...EXTENDED_SIZES, '3840x2160']
const BASE_QUALITIES = ['auto', 'low', 'medium', 'high']
const EXTENDED_QUALITIES = [...BASE_QUALITIES, 'xhigh', 'max']

/** 是否为 GPT Image 系列模型（gpt-image-* 或 chatgpt-image-*）。 */
export function isGptImageModel(model: string): boolean {
	return /^(gpt-image|chatgpt-image)/i.test((model ?? '').trim())
}

function isModernGptImageModel(model: string): boolean {
	return /^gpt-image-2(\.\d+)?(-|$)/i.test(model)
}

function isUltraModel(model: string): boolean {
	return /^gpt-image-2\.[56](-|$)/i.test(model)
}

const toOptions = (values: string[], labels: Record<string, string>): SelectOption[] =>
	values.map((value) => ({ value, label: labels[value] ?? value }))

/** 根据模型 ID 推断可提交的参数范围。未知的自定义模型按保守能力处理。 */
export function getModelProfile(model: string): ModelProfile {
	const id = (model ?? '').trim()
	if (isGptImageModel(id)) {
		const modern = isModernGptImageModel(id)
		const ultra = isUltraModel(id)
		return {
			supportsMultipleImages: true,
			maxImages: 10,
			sizes: toOptions(ultra ? ULTRA_SIZES : modern ? EXTENDED_SIZES : BASE_SIZES, SIZE_OPTIONS),
			qualities: toOptions(modern && ultra ? EXTENDED_QUALITIES : BASE_QUALITIES, QUALITY_OPTIONS)
		}
	}

	// 自定义 / 未知模型：不假设支持批量生成，不提交 n；尺寸与质量使用最基础档位。
	return {
		supportsMultipleImages: false,
		maxImages: 1,
		sizes: toOptions(BASE_SIZES, SIZE_OPTIONS),
		qualities: toOptions(BASE_QUALITIES, QUALITY_OPTIONS)
	}
}

export interface RequestParamInput {
	model: string
	prompt: string
	size?: string
	quality?: string
	n?: number
}

/**
 * 构造提交给 /images/generations 或 /images/edits 的公共字段。
 * - 「自动」(auto) 不提交，交给服务端使用默认值
 * - 数量为 1 或模型不支持多图时不提交 n
 * - 不在模型能力列表中的尺寸/质量不提交，按默认（自动）处理
 * - 不提交 response_format 等 GPT Image 不支持的旧参数
 */
export function buildImageParams(input: RequestParamInput): Record<string, unknown> {
	const model = (input.model ?? '').trim()
	const profile = getModelProfile(model)
	const params: Record<string, unknown> = {
		model,
		prompt: input.prompt
	}

	const size = input.size ?? 'auto'
	if (size !== 'auto' && profile.sizes.some((option) => option.value === size)) {
		params.size = size
	}

	const quality = input.quality ?? 'auto'
	if (quality !== 'auto' && profile.qualities.some((option) => option.value === quality)) {
		params.quality = quality
	}

	const n = input.n ?? 1
	if (profile.supportsMultipleImages && Number.isInteger(n) && n > 1) {
		params.n = Math.min(n, profile.maxImages)
	}

	return params
}
