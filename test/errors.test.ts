import { describe, expect, it } from 'vitest'
import {
	ERROR_MESSAGES,
	extractApiErrorInfo,
	guessRejectedParam,
	ImageCreatorError,
	mapHttpError,
	mapNetworkError,
	toImageCreatorError
} from '../src/core/errors'

const map = (status: number, body: string, action: 'generate' | 'edit' = 'generate', model = 'gpt-image-2.5-flare') =>
	mapHttpError({ status, bodyText: body, action, model })

describe('extractApiErrorInfo', () => {
	it('解析 OpenAI 风格错误', () => {
		const info = extractApiErrorInfo(
			JSON.stringify({ error: { message: 'Incorrect API key provided', code: 'invalid_api_key', param: null, type: 'invalid_request_error' } })
		)
		expect(info.message).toBe('Incorrect API key provided')
		expect(info.code).toBe('invalid_api_key')
		expect(info.type).toBe('invalid_request_error')
	})
	it('兼容纯文本与非标准字段', () => {
		expect(extractApiErrorInfo('Bad Gateway').message).toBe('Bad Gateway')
		expect(extractApiErrorInfo(JSON.stringify({ msg: '令牌无效' })).message).toBe('令牌无效')
	})
	it('guessRejectedParam 提取字段名', () => {
		expect(guessRejectedParam("Unknown parameter: 'quality'.", '')).toBe('quality')
		expect(guessRejectedParam("Unrecognized request argument supplied: background", '')).toBe('background')
		expect(guessRejectedParam('something', 'size')).toBe('size')
		expect(guessRejectedParam('nothing here', '')).toBe('')
	})
})

describe('mapHttpError', () => {
	it('401 → 鉴权失败', () => {
		const err = map(401, JSON.stringify({ error: { message: 'Incorrect API key provided' } }))
		expect(err.code).toBe('AUTH')
		expect(err.message).toContain('鉴权失败')
		expect(err.message).toContain('API Key')
		expect(err.detail).toContain('Incorrect API key provided')
	})

	it('403 → 无权限', () => {
		const err = map(403, '{"error":{"message":"forbidden"}}')
		expect(err.code).toBe('FORBIDDEN')
		expect(err.message).toContain('拒绝访问')
		expect(err.message).toContain('gpt-image-2.5-flare')
	})

	it('404 生成 → 检查 Base URL；404 编辑 → 不支持编辑', () => {
		const gen = map(404, '{"error":{"message":"not found"}}', 'generate')
		expect(gen.code).toBe('NOT_FOUND')
		expect(gen.message).toContain('Base URL')

		const edit = map(404, '{"error":{"message":"not found"}}', 'edit')
		expect(edit.code).toBe('UNSUPPORTED_EDIT')
		expect(edit.message).toContain('不支持图片编辑')
	})

	it('编辑接口在其他状态码下提示不支持', () => {
		const err = map(400, '{"error":{"message":"This model does not support image editing"}}', 'edit')
		expect(err.code).toBe('UNSUPPORTED_EDIT')
	})

	it('429 → 限流或额度不足', () => {
		const err = map(429, '{"error":{"message":"rate limit reached"}}')
		expect(err.code).toBe('RATE_LIMIT')
		expect(err.message).toContain('请求过于频繁或账户额度不足')
	})

	it('5xx → 服务端异常', () => {
		const err = map(502, '<html>Bad Gateway</html>')
		expect(err.code).toBe('SERVER')
		expect(err.message).toContain('HTTP 502')
	})

	it('400 模型不存在 → 模型名称错误', () => {
		const err = map(400, '{"error":{"message":"The model `gpt-image-9` does not exist","code":"model_not_found"}}')
		expect(err.code).toBe('MODEL_NOT_FOUND')
		expect(err.message).toContain('模型名称错误')
	})

	it('400 尺寸/质量/参数不支持分别给出针对性提示', () => {
		const sizeErr = map(400, '{"error":{"message":"Invalid size: 3840x2160 is not supported for this model","param":"size"}}')
		expect(sizeErr.code).toBe('UNSUPPORTED_PARAM')
		expect(sizeErr.message).toContain('图片尺寸')

		const qualityErr = map(400, '{"error":{"message":"Invalid value for quality: max"}}')
		expect(qualityErr.code).toBe('UNSUPPORTED_PARAM')
		expect(qualityErr.message).toContain('图片质量')

		const paramErr = map(400, '{"error":{"message":"Unknown parameter: \'background\'."}}')
		expect(paramErr.code).toBe('UNSUPPORTED_PARAM')
		expect(paramErr.message).toContain('background')
	})

	it('400 尺寸错误缺少 param 且提到 model 时不误判为模型错误', () => {
		const err = map(400, '{"error":{"message":"Invalid size: 3840x2160 is not supported for this model"}}')
		expect(err.code).toBe('UNSUPPORTED_PARAM')
		expect(err.message).toContain('图片尺寸')
	})

	it('400 模型不被支持仍识别为模型错误', () => {
		const err = map(400, '{"error":{"message":"The model `gpt-image-9` is not supported","param":"model"}}')
		expect(err.code).toBe('MODEL_NOT_FOUND')
	})

	it('400 内容审核 → 提示调整描述', () => {
		const err = map(400, '{"error":{"message":"Your request was rejected by our safety system"}}')
		expect(err.code).toBe('CONTENT_FILTER')
		expect(err.message).toContain('内容审核')
	})

	it('413 → 文件过大', () => {
		expect(map(413, '').code).toBe('PAYLOAD_TOO_LARGE')
	})

	it('所有错误消息均为中文且不包含堆栈', () => {
		const samples = [map(401, ''), map(403, ''), map(404, ''), map(429, ''), map(500, ''), map(400, 'bad')]
		for (const err of samples) {
			expect(err.message).not.toContain('at ')
			expect(err.message).toMatch(/[\u4e00-\u9fa5]/)
		}
	})
})

describe('mapNetworkError / toImageCreatorError', () => {
	it('网络异常映射为 NETWORK 中文提示', () => {
		const err = mapNetworkError(new Error('net::ERR_NAME_NOT_RESOLVED'))
		expect(err.code).toBe('NETWORK')
		expect(err.message).toContain('网络连接失败')
	})

	it('兼容 requestUrl throw=true 的状态码错误', () => {
		const err = mapNetworkError(new Error('Request failed, status 401'))
		expect(err.code).toBe('AUTH')
	})

	it('toImageCreatorError 保留已有错误并包装未知异常', () => {
		const known = new ImageCreatorError('TIMEOUT', ERROR_MESSAGES.TIMEOUT!)
		expect(toImageCreatorError(known)).toBe(known)
		const wrapped = toImageCreatorError(new Error('boom'))
		expect(wrapped.code).toBe('UNKNOWN')
		expect(wrapped.message).toContain('图片处理失败')
		expect(wrapped.detail).toContain('boom')
	})
})
