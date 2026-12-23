import { afterEach, describe, expect, it } from 'vitest'
import { __resetRequestUrl, __setRequestUrlHandler, requestUrlCalls } from './mocks/obsidian'
import { fetchAvailableModels } from '../src/api/modelListClient'
import { ImageCreatorError } from '../src/core/errors'
import { isImageModelId, parseModelListResponse } from '../src/core/modelList'
import { buildModelsEndpoint } from '../src/core/url'
import { jsonResponse, makeResponse } from './helpers'

const cfg = { apiKey: 'sk-test-key', baseURL: 'https://api.apinebula.org', model: '', timeoutMs: 5000 }

const expectErrorCode = async (promise: Promise<unknown>, code: string): Promise<ImageCreatorError> => {
	try {
		await promise
	} catch (error) {
		expect(error).toBeInstanceOf(ImageCreatorError)
		const err = error as ImageCreatorError
		expect(err.code).toBe(code)
		return err
	}
	throw new Error('expected request to fail')
}

afterEach(() => {
	__resetRequestUrl()
})

describe('buildModelsEndpoint', () => {
	it('归一化 Base URL 并拼接 /models，不重复拼接 /v1', () => {
		expect(buildModelsEndpoint('https://api.apinebula.org')).toBe('https://api.apinebula.org/v1/models')
		expect(buildModelsEndpoint('https://api.openai.com/v1/')).toBe('https://api.openai.com/v1/models')
		expect(buildModelsEndpoint('https://relay.example.com/v1/images/generations')).toBe(
			'https://relay.example.com/v1/models'
		)
	})
})

describe('parseModelListResponse', () => {
	it('解析标准 OpenAI 响应并按图片模型优先排序', () => {
		const ids = parseModelListResponse({
			object: 'list',
			data: [
				{ id: 'gpt-4o-mini', object: 'model' },
				{ id: 'gpt-image-2.6', object: 'model' },
				{ id: 'dall-e-3', object: 'model' }
			]
		})
		expect(ids).toEqual(['dall-e-3', 'gpt-image-2.6', 'gpt-4o-mini'])
	})

	it('去重、忽略无效项，并兼容 models 数组与 result.data 包装', () => {
		const ids = parseModelListResponse({
			data: ['gpt-image-2.6', 'gpt-image-2.6', '  ', { name: 'flux-pro' }, { id: 123 }, null]
		})
		expect(ids).toEqual(['flux-pro', 'gpt-image-2.6'])

		expect(parseModelListResponse({ models: [{ id: 'gpt-image-2.6' }, 'gpt-image-2'] })).toEqual([
			'gpt-image-2',
			'gpt-image-2.6'
		])
		expect(parseModelListResponse({ result: { data: [{ id: 'gpt-image-2.6' }] } })).toEqual(['gpt-image-2.6'])
	})

	it('结构异常或空列表时抛出中文错误', () => {
		let error: unknown
		try {
			parseModelListResponse({ object: 'list' })
		} catch (err) {
			error = err
		}
		expect(error).toBeInstanceOf(ImageCreatorError)
		expect((error as ImageCreatorError).code).toBe('INVALID_RESPONSE')
		expect((error as ImageCreatorError).message).toContain('缺少 data 数组')

		try {
			parseModelListResponse({ data: [] })
		} catch (err) {
			error = err
		}
		expect(error).toBeInstanceOf(ImageCreatorError)
		expect((error as ImageCreatorError).message).toContain('空的模型列表')
	})

	it('isImageModelId 识别常见图片模型', () => {
		expect(isImageModelId('gpt-image-2.6')).toBe(true)
		expect(isImageModelId('chatgpt-image-latest')).toBe(true)
		expect(isImageModelId('flux-pro')).toBe(true)
		expect(isImageModelId('gpt-4o')).toBe(false)
	})
})


describe('fetchAvailableModels', () => {
	it('calls GET {base}/models with bearer key', async () => {
		__setRequestUrlHandler(() =>
			jsonResponse(200, { object: 'list', data: [{ id: 'gpt-image-2.6' }, { id: 'gpt-image-2.5' }] })
		)
		const models = await fetchAvailableModels(cfg)
		expect(models).toEqual(['gpt-image-2.5', 'gpt-image-2.6'])
		expect(requestUrlCalls).toHaveLength(1)
		const call = requestUrlCalls[0]
		expect(call.url).toBe('https://api.apinebula.org/v1/models')
		expect(call.method).toBe('GET')
		expect(call.headers?.Authorization).toBe('Bearer sk-test-key')
		expect(call.headers?.Accept).toBe('application/json')
		expect(call.body).toBeUndefined()
		expect(call.throw).toBe(false)
	})

	it('rejects missing API key without sending request', async () => {
		await expectErrorCode(fetchAvailableModels({ ...cfg, apiKey: '   ' }), 'NO_API_KEY')
		expect(requestUrlCalls).toHaveLength(0)
	})

	it('rejects invalid base URL without sending request', async () => {
		await expectErrorCode(fetchAvailableModels({ ...cfg, baseURL: 'not-a-url' }), 'INVALID_BASE_URL')
		expect(requestUrlCalls).toHaveLength(0)
	})
})

describe('fetchAvailableModels errors', () => {
	it('maps HTTP errors', async () => {
		__setRequestUrlHandler(() => jsonResponse(401, { error: { message: 'invalid token' } }))
		const e1 = await expectErrorCode(fetchAvailableModels(cfg), 'AUTH')
		expect(e1.message).toContain('API Key')

		__setRequestUrlHandler(() => jsonResponse(403, { error: { message: 'forbidden' } }))
		const e2 = await expectErrorCode(fetchAvailableModels(cfg), 'FORBIDDEN')
		expect(e2.message).toContain('Model ID')

		__setRequestUrlHandler(() => jsonResponse(404, { error: { message: 'not found' } }))
		const e3 = await expectErrorCode(fetchAvailableModels(cfg), 'NOT_FOUND')
		expect(e3.message).toContain('/models')

		__setRequestUrlHandler(() => jsonResponse(429, { error: { message: 'rate limit' } }))
		const e4 = await expectErrorCode(fetchAvailableModels(cfg), 'RATE_LIMIT')
		expect(e4.message).toContain('429')
	})

	it('handles error payload on HTTP 200', async () => {
		__setRequestUrlHandler(() => jsonResponse(200, { error: { message: 'token expired' } }))
		const e1 = await expectErrorCode(fetchAvailableModels(cfg), 'BAD_REQUEST')
		expect(e1.message).toContain('token expired')

		__setRequestUrlHandler(() => jsonResponse(200, { success: false, message: 'no permission' }))
		const e2 = await expectErrorCode(fetchAvailableModels(cfg), 'BAD_REQUEST')
		expect(e2.message).toContain('no permission')
	})

	it('rejects non JSON body and empty model list', async () => {
		__setRequestUrlHandler(() => makeResponse(200, '<html>error</html>'))
		await expectErrorCode(fetchAvailableModels(cfg), 'INVALID_RESPONSE')

		__setRequestUrlHandler(() => jsonResponse(200, { data: [] }))
		await expectErrorCode(fetchAvailableModels(cfg), 'INVALID_RESPONSE')
	})
})
