import { afterEach, describe, expect, it } from 'vitest'
import { __resetRequestUrl, __setRequestUrlHandler, requestUrlCalls } from './mocks/obsidian'
import { buildEditRequest, buildGenerateRequest, editImage, generateImages } from '../src/api/gptImageClient'
import { buildMultipartForm } from '../src/api/multipart'
import { ONE_PIXEL_PNG_B64, bytesToText, jsonResponse, makeResponse, pngBytes } from './helpers'

const baseOptions = {
	apiKey: 'sk-test-key',
	baseURL: 'https://relay.example.com',
	model: 'gpt-image-2.5-flare',
	prompt: '一只戴着宇航头盔的橘猫'
}

const bodyJson = (callIndex = 0): Record<string, unknown> => {
	const body = requestUrlCalls[callIndex].body
	if (typeof body !== 'string') throw new Error('expected JSON string body')
	return JSON.parse(body) as Record<string, unknown>
}

afterEach(() => {
	__resetRequestUrl()
})

describe('generateImages：请求构造', () => {
	it('请求 POST {base}/v1/images/generations，使用 Bearer 鉴权且不带 SDK 额外请求头', async () => {
		__setRequestUrlHandler(() => jsonResponse(200, { data: [{ b64_json: ONE_PIXEL_PNG_B64 }] }))
		const outputs = await generateImages(baseOptions)

		expect(requestUrlCalls).toHaveLength(1)
		const call = requestUrlCalls[0]
		expect(call.url).toBe('https://relay.example.com/v1/images/generations')
		expect(call.method).toBe('POST')
		expect(call.contentType).toBe('application/json')
		expect(call.headers?.Authorization).toBe('Bearer sk-test-key')
		expect(call.headers?.Accept).toBe('application/json')
		expect(Object.keys(call.headers ?? {}).some((key) => key.toLowerCase().startsWith('x-stainless'))).toBe(false)
		expect(call.throw).toBe(false)

		expect(bodyJson()).toEqual({ model: 'gpt-image-2.5-flare', prompt: baseOptions.prompt })
		expect(outputs).toHaveLength(1)
		expect(outputs[0]).toMatchObject({ mime: 'image/png', ext: 'png', source: 'b64' })
		expect(outputs[0].bytes.byteLength).toBeGreaterThan(50)
	})

	it('只提交模型支持的非自动参数', async () => {
		__setRequestUrlHandler(() => jsonResponse(200, { data: [{ b64_json: ONE_PIXEL_PNG_B64 }] }))
		await generateImages({
			...baseOptions,
			size: '1536x1024',
			quality: 'high',
			n: 3,
			prompt: '  提示词前后有空格  '
		})
		expect(bodyJson()).toEqual({
			model: 'gpt-image-2.5-flare',
			prompt: '提示词前后有空格',
			size: '1536x1024',
			quality: 'high',
			n: 3
		})
	})

	it('旧版模型收到不支持的尺寸/质量时不提交这些字段', async () => {
		__setRequestUrlHandler(() => jsonResponse(200, { data: [{ b64_json: ONE_PIXEL_PNG_B64 }] }))
		await generateImages({ ...baseOptions, model: 'gpt-image-1', size: '3840x2160', quality: 'max' })
		expect(bodyJson()).toEqual({ model: 'gpt-image-1', prompt: baseOptions.prompt })
	})

	it('自定义模型不提交 n', async () => {
		__setRequestUrlHandler(() => jsonResponse(200, { data: [{ b64_json: ONE_PIXEL_PNG_B64 }] }))
		await generateImages({ ...baseOptions, model: 'relay-image-x', n: 2 })
		expect(bodyJson()).not.toHaveProperty('n')
	})

	it('Base URL 归一化：带 /v1、带尾斜杠、完整接口地址都不会重复拼接 /v1', async () => {
		__setRequestUrlHandler(() => jsonResponse(200, { data: [{ b64_json: ONE_PIXEL_PNG_B64 }] }))
		for (const baseURL of [
			'https://relay.example.com',
			'https://relay.example.com/',
			'https://relay.example.com/v1',
			'https://relay.example.com/v1/',
			'https://relay.example.com/v1/images/generations',
			'https://relay.example.com/openai'
		]) {
			__resetRequestUrl()
			__setRequestUrlHandler(() => jsonResponse(200, { data: [{ b64_json: ONE_PIXEL_PNG_B64 }] }))
			await generateImages({ ...baseOptions, baseURL })
			const expected =
				baseURL.includes('/openai')
					? 'https://relay.example.com/openai/v1/images/generations'
					: 'https://relay.example.com/v1/images/generations'
			expect(requestUrlCalls[0].url).toBe(expected)
		}
	})
})

describe('generateImages：响应处理', () => {
	it('支持 data:image/... Base64 的 data URL', async () => {
		__setRequestUrlHandler(() =>
			jsonResponse(200, { data: [{ b64_json: `data:image/png;base64,${ONE_PIXEL_PNG_B64}` }] })
		)
		const outputs = await generateImages(baseOptions)
		expect(outputs[0].ext).toBe('png')
	})

	it('支持 URL 返回：自动下载并识别真实图片格式', async () => {
		__setRequestUrlHandler((param) => {
			if (param.method === 'POST') return jsonResponse(200, { data: [{ url: '/files/result.png' }] })
			if (param.url === 'https://relay.example.com/files/result.png') {
				return makeResponse(200, pngBytes(), { 'Content-Type': 'image/png' })
			}
			throw new Error(`unexpected ${param.url}`)
		})
		const outputs = await generateImages(baseOptions)
		expect(requestUrlCalls).toHaveLength(2)
		expect(requestUrlCalls[1]).toMatchObject({ url: 'https://relay.example.com/files/result.png', method: 'GET' })
		expect(outputs[0]).toMatchObject({ ext: 'png', mime: 'image/png', source: 'url' })
	})

	it('支持返回 data URL 图片地址', async () => {
		__setRequestUrlHandler(() =>
			jsonResponse(200, { data: [{ url: `data:image/png;base64,${ONE_PIXEL_PNG_B64}` }] })
		)
		const outputs = await generateImages(baseOptions)
		expect(outputs[0]).toMatchObject({ ext: 'png', source: 'b64' })
		expect(requestUrlCalls).toHaveLength(1)
	})

	it('返回内容与请求格式不一致时按文件头识别（例如请求 PNG 实际返回 JPEG）', async () => {
		const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]).toString('base64')
		__setRequestUrlHandler(() => jsonResponse(200, { data: [{ b64_json: jpeg }] }))
		const outputs = await generateImages(baseOptions)
		expect(outputs[0]).toMatchObject({ ext: 'jpg', mime: 'image/jpeg' })
	})

	it('多张图片中一张 URL 下载失败时，保留其他成功结果', async () => {
		__setRequestUrlHandler((param) => {
			if (param.method === 'POST') {
				return jsonResponse(200, { data: [{ url: 'https://cdn.example.com/broken.png' }, { b64_json: ONE_PIXEL_PNG_B64 }] })
			}
			return makeResponse(404, 'not found')
		})
		const outputs = await generateImages(baseOptions)
		expect(outputs).toHaveLength(1)
		expect(outputs[0].source).toBe('b64')
	})

	it('所有图片都下载失败时抛出 DOWNLOAD_FAILED', async () => {
		__setRequestUrlHandler((param) => {
			if (param.method === 'POST') return jsonResponse(200, { data: [{ url: 'https://cdn.example.com/broken.png' }] })
			return makeResponse(500, 'oops')
		})
		await expect(generateImages(baseOptions)).rejects.toMatchObject({ code: 'DOWNLOAD_FAILED' })
	})

	it('下载到的内容不是图片时抛出 DOWNLOAD_FAILED', async () => {
		__setRequestUrlHandler((param) => {
			if (param.method === 'POST') return jsonResponse(200, { data: [{ url: 'https://cdn.example.com/a.png' }] })
			return makeResponse(200, 'this is html', { 'content-type': 'text/html' })
		})
		await expect(generateImages(baseOptions)).rejects.toMatchObject({ code: 'DOWNLOAD_FAILED' })
	})
})

describe('generateImages / editImage：错误映射', () => {
	it('请求前校验：缺少 Key / Base URL 非法 / 模型为空 / 提示词为空', async () => {
		await expect(generateImages({ ...baseOptions, apiKey: '  ' })).rejects.toMatchObject({ code: 'NO_API_KEY' })
		await expect(generateImages({ ...baseOptions, baseURL: 'not-a-url' })).rejects.toMatchObject({
			code: 'INVALID_BASE_URL'
		})
		await expect(generateImages({ ...baseOptions, model: '' })).rejects.toMatchObject({ code: 'INVALID_MODEL' })
		await expect(generateImages({ ...baseOptions, prompt: '   ' })).rejects.toMatchObject({ code: 'EMPTY_PROMPT' })
		expect(requestUrlCalls).toHaveLength(0)
	})

	it('HTTP 401 → AUTH 中文提示', async () => {
		__setRequestUrlHandler(() =>
			jsonResponse(401, { error: { message: 'Incorrect API key provided', type: 'invalid_request_error' } })
		)
		await expect(generateImages(baseOptions)).rejects.toMatchObject({
			code: 'AUTH',
			status: 401
		})
		await expect(generateImages(baseOptions)).rejects.toThrow(/鉴权失败/)
	})

	it('HTTP 400 模型不存在 → MODEL_NOT_FOUND', async () => {
		__setRequestUrlHandler(() => jsonResponse(400, { error: { message: 'The model does not exist', code: 'model_not_found' } }))
		await expect(generateImages(baseOptions)).rejects.toMatchObject({ code: 'MODEL_NOT_FOUND' })
	})

	it('HTTP 400 尺寸不支持 → UNSUPPORTED_PARAM', async () => {
		__setRequestUrlHandler(() =>
			jsonResponse(400, { error: { message: 'Invalid size for this model', param: 'size' } })
		)
		await expect(generateImages(baseOptions)).rejects.toMatchObject({ code: 'UNSUPPORTED_PARAM' })
		await expect(generateImages(baseOptions)).rejects.toThrow(/图片尺寸/)
	})

	it('HTTP 200 但带 error 字段 → 抛出错误且不伪造成功', async () => {
		__setRequestUrlHandler(() => jsonResponse(200, { error: { message: 'insufficient quota' } }))
		const error = await generateImages(baseOptions).catch((e: unknown) => e as { code: string; message: string })
		expect((error as { code: string }).code).toBe('BAD_REQUEST')
		expect((error as { message: string }).message).toContain('API 错误响应')
		expect((error as { message: string }).message).toContain('insufficient quota')
	})

	it('HTTP 200 但 error 为字符串也能提示', async () => {
		__setRequestUrlHandler(() => jsonResponse(200, { error: 'quota exceeded' }))
		await expect(generateImages(baseOptions)).rejects.toThrow(/quota exceeded/)
	})

	it('HTTP 429 → RATE_LIMIT，HTTP 500 → SERVER', async () => {
		__setRequestUrlHandler(() => jsonResponse(429, { error: { message: 'too many requests' } }))
		await expect(generateImages(baseOptions)).rejects.toMatchObject({ code: 'RATE_LIMIT' })
		__resetRequestUrl()
		__setRequestUrlHandler(() => jsonResponse(503, 'Service Unavailable'))
		await expect(generateImages(baseOptions)).rejects.toMatchObject({ code: 'SERVER' })
	})

	it('网络异常 → NETWORK', async () => {
		__setRequestUrlHandler(() => {
			throw new Error('net::ERR_CONNECTION_REFUSED')
		})
		await expect(generateImages(baseOptions)).rejects.toMatchObject({ code: 'NETWORK' })
	})

	it('超时 → TIMEOUT', async () => {
		__setRequestUrlHandler(() => new Promise(() => undefined))
		await expect(generateImages({ ...baseOptions, timeoutMs: 30 })).rejects.toMatchObject({ code: 'TIMEOUT' })
	})

	it('返回非 JSON → INVALID_RESPONSE', async () => {
		__setRequestUrlHandler(() => makeResponse(200, '<html>gateway</html>'))
		await expect(generateImages(baseOptions)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
	})

	it('空响应体 → INVALID_RESPONSE', async () => {
		__setRequestUrlHandler(() => makeResponse(200, ''))
		await expect(generateImages(baseOptions)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
	})

	it('缺少 data 数组 → INVALID_RESPONSE', async () => {
		__setRequestUrlHandler(() => jsonResponse(200, { created: 1, images: [] }))
		await expect(generateImages(baseOptions)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
	})

	it('data 为空数组或元素为空 → NO_IMAGE_DATA', async () => {
		__setRequestUrlHandler(() => jsonResponse(200, { data: [] }))
		await expect(generateImages(baseOptions)).rejects.toMatchObject({ code: 'NO_IMAGE_DATA' })
		__resetRequestUrl()
		__setRequestUrlHandler(() => jsonResponse(200, { data: [{ revised_prompt: 'x' }] }))
		await expect(generateImages(baseOptions)).rejects.toMatchObject({ code: 'NO_IMAGE_DATA' })
	})

	it('Base64 无效或不是图片 → DECODE_FAILED', async () => {
		__setRequestUrlHandler(() => jsonResponse(200, { data: [{ b64_json: '!!!invalid!!!' }] }))
		await expect(generateImages(baseOptions)).rejects.toMatchObject({ code: 'DECODE_FAILED' })
		__resetRequestUrl()
		__setRequestUrlHandler(() =>
			jsonResponse(200, { data: [{ b64_json: Buffer.from('plain text').toString('base64') }] })
		)
		await expect(generateImages(baseOptions)).rejects.toMatchObject({ code: 'DECODE_FAILED' })
	})
})

describe('editImage：multipart 图片编辑', () => {
	const source = () => ({ bytes: pngBytes().buffer as ArrayBuffer, fileName: '原图.png', mimeType: 'image/png' })

	it('请求 POST {base}/v1/images/edits，以 multipart 上传 image 与字段', async () => {
		__setRequestUrlHandler(() => jsonResponse(200, { data: [{ b64_json: ONE_PIXEL_PNG_B64 }] }))
		const outputs = await editImage({ ...baseOptions, prompt: '把背景换成秋天森林', quality: 'high', source: source() })

		const call = requestUrlCalls[0]
		expect(call.url).toBe('https://relay.example.com/v1/images/edits')
		expect(call.method).toBe('POST')
		expect(call.contentType).toMatch(/^multipart\/form-data; boundary=----JxgAIImageCreator/)
		expect(call.headers?.Authorization).toBe('Bearer sk-test-key')

		const body = call.body as ArrayBuffer
		const raw = Buffer.from(body)
		const latin = bytesToText(new Uint8Array(body))
		const utf8 = raw.toString('utf8')
		expect(utf8).toContain('name="image"; filename="原图.png"')
		expect(latin).toContain('Content-Type: image/png')
		expect(latin).toContain('name="model"')
		expect(latin).toContain('name="prompt"')
		expect(latin).toContain('name="quality"')
		expect(utf8).toContain('把背景换成秋天森林')
		expect(utf8).toContain('name="model"\r\n\r\ngpt-image-2.5-flare')
		expect(latin).not.toContain('name="n"')
		expect(latin).toContain('--\r\n')
		expect(outputs[0].ext).toBe('png')
	})

	it('文件名扩展名决定上传 MIME 类型（不区分大小写）', async () => {
		__setRequestUrlHandler(() => jsonResponse(200, { data: [{ b64_json: ONE_PIXEL_PNG_B64 }] }))
		await editImage({ ...baseOptions, source: { bytes: pngBytes().buffer as ArrayBuffer, fileName: 'photo.JPEG' } })
		const latin = bytesToText(new Uint8Array(requestUrlCalls[0].body as ArrayBuffer))
		expect(latin).toContain('Content-Type: image/jpeg')
		expect(latin).toContain('filename="photo.JPEG"')
	})

	it('支持多图时提交 n', async () => {
		__setRequestUrlHandler(() => jsonResponse(200, { data: [{ b64_json: ONE_PIXEL_PNG_B64 }] }))
		await editImage({ ...baseOptions, n: 2, source: source() })
		const latin = bytesToText(new Uint8Array(requestUrlCalls[0].body as ArrayBuffer))
		expect(latin).toContain('name="n"\r\n\r\n2')
	})

	it('不支持的图片格式或空图片直接报 UNSUPPORTED_IMAGE', async () => {
		await expect(
			editImage({ ...baseOptions, source: { bytes: pngBytes().buffer as ArrayBuffer, fileName: 'anim.gif' } })
		).rejects.toMatchObject({ code: 'UNSUPPORTED_IMAGE' })
		await expect(
			editImage({ ...baseOptions, source: { bytes: new ArrayBuffer(0), fileName: 'a.png' } })
		).rejects.toMatchObject({ code: 'UNSUPPORTED_IMAGE' })
		expect(requestUrlCalls).toHaveLength(0)
	})

	it('中转站不支持编辑（404）→ UNSUPPORTED_EDIT 明确提示', async () => {
		__setRequestUrlHandler(() => jsonResponse(404, { error: { message: 'not found' } }))
		const error = await editImage({ ...baseOptions, source: source() }).catch((e: unknown) => e as Error)
		expect(error).toMatchObject({ code: 'UNSUPPORTED_EDIT' })
		expect((error as Error).message).toContain('不支持图片编辑')
	})
})

describe('buildGenerateRequest / buildEditRequest / multipart', () => {
	it('预构建请求返回正确地址与初始化参数', () => {
		const prepared = buildGenerateRequest(baseOptions)
		expect(prepared.url).toBe('https://relay.example.com/v1/images/generations')
		expect(prepared.init.method).toBe('POST')
		const preparedBody = prepared.init.body
		expect(typeof preparedBody).toBe('string')
		expect(JSON.parse(preparedBody as string)).toMatchObject({ model: baseOptions.model })
	})

	it('编辑请求预构建校验图片格式', () => {
		expect(() =>
			buildEditRequest({ ...baseOptions, source: { bytes: new ArrayBuffer(4), fileName: 'x.bmp' } })
		).toThrow(/PNG/)
	})

	it('multipart 使用 CRLF 与结束 boundary，支持中文与二进制', () => {
		const boundary = 'TestBoundary123'
		const form = buildMultipartForm(
			[
				{ name: 'image', filename: 'a"b.png', contentType: 'image/png', data: pngBytes() },
				{ name: 'prompt', value: '第一行\n第二行' }
			],
			boundary
		)
		expect(form.contentType).toBe('multipart/form-data; boundary=TestBoundary123')
		const bytes = new Uint8Array(form.body)
		const text = Buffer.from(bytes).toString('utf8')
		expect(text).toContain('--TestBoundary123\r\nContent-Disposition: form-data; name="image"; filename="a_b.png"')
		expect(text).toContain('Content-Type: image/png\r\n\r\n')
		expect(text).toContain('name="prompt"\r\n\r\n第一行\r\n第二行\r\n')
		expect(text.endsWith('--TestBoundary123--\r\n')).toBe(true)
	})
})
