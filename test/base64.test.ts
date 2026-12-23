import { describe, expect, it } from 'vitest'
import { decodeBase64Image, sniffImageType, stripDataUrl, toArrayBuffer, typeFromContentType } from '../src/core/base64'
import { ONE_PIXEL_PNG_B64, gifBytes, jpegBytes, pngBytes, webpBytes } from './helpers'

describe('sniffImageType', () => {
	it('识别 PNG / JPEG / WebP / GIF', () => {
		expect(sniffImageType(pngBytes())).toEqual({ mime: 'image/png', ext: 'png' })
		expect(sniffImageType(jpegBytes())).toEqual({ mime: 'image/jpeg', ext: 'jpg' })
		expect(sniffImageType(webpBytes())).toEqual({ mime: 'image/webp', ext: 'webp' })
		expect(sniffImageType(gifBytes())).toEqual({ mime: 'image/gif', ext: 'gif' })
	})
	it('未知内容返回 null', () => {
		expect(sniffImageType(new Uint8Array([1, 2, 3, 4]))).toBeNull()
		expect(sniffImageType(new Uint8Array([]))).toBeNull()
	})
})

describe('decodeBase64Image', () => {
	it('解码合法 PNG Base64', () => {
		const bytes = decodeBase64Image(ONE_PIXEL_PNG_B64)
		expect(bytes).toBeInstanceOf(Uint8Array)
		expect(bytes.byteLength).toBeGreaterThan(50)
		expect(sniffImageType(bytes)?.mime).toBe('image/png')
	})

	it('兼容 data URL 前缀、换行与 URL-safe 字符', () => {
		expect(stripDataUrl(`data:image/png;base64,${ONE_PIXEL_PNG_B64}`)).toBe(ONE_PIXEL_PNG_B64)
		const withDataUrl = decodeBase64Image(`data:image/png;base64,${ONE_PIXEL_PNG_B64}`)
		expect(withDataUrl.byteLength).toBe(decodeBase64Image(ONE_PIXEL_PNG_B64).byteLength)

		const wrapped = `${ONE_PIXEL_PNG_B64.slice(0, 20)}\n${ONE_PIXEL_PNG_B64.slice(20)}`
		expect(decodeBase64Image(wrapped).byteLength).toBe(decodeBase64Image(ONE_PIXEL_PNG_B64).byteLength)

		const urlSafe = ONE_PIXEL_PNG_B64.replace(/\+/g, '-').replace(/\//g, '_')
		expect(decodeBase64Image(urlSafe).byteLength).toBe(decodeBase64Image(ONE_PIXEL_PNG_B64).byteLength)
	})

	it('容忍缺失的结尾填充', () => {
		const unpadded = ONE_PIXEL_PNG_B64.replace(/=+$/, '')
		expect(decodeBase64Image(unpadded).byteLength).toBe(decodeBase64Image(ONE_PIXEL_PNG_B64).byteLength)
	})

	it('空字符串 / 非法字符 / 非法长度抛出 DECODE_FAILED', () => {
		for (const bad of ['', '   ', 'data:image/png;base64,', '!!!!not-base64!!!!', 'abcde', 'a']) {
			try {
				decodeBase64Image(bad)
				throw new Error(`should fail: ${bad}`)
			} catch (error) {
				expect((error as { code?: string }).code).toBe('DECODE_FAILED')
			}
		}
	})

	it('解码结果不是图片时抛出 DECODE_FAILED', () => {
		const notImage = Buffer.from('hello world, this is plain text').toString('base64')
		try {
			decodeBase64Image(notImage)
			throw new Error('should fail')
		} catch (error) {
			expect((error as { code?: string }).code).toBe('DECODE_FAILED')
		}
	})
})

describe('typeFromContentType 与 toArrayBuffer', () => {
	it('按 Content-Type 兜底识别', () => {
		expect(typeFromContentType('image/jpeg; charset=binary')).toEqual({ mime: 'image/jpeg', ext: 'jpg' })
		expect(typeFromContentType('IMAGE/WEBP')).toEqual({ mime: 'image/webp', ext: 'webp' })
		expect(typeFromContentType('application/octet-stream')).toBeNull()
		expect(typeFromContentType(undefined)).toBeNull()
	})
	it('toArrayBuffer 复制切片', () => {
		const source = new Uint8Array([9, 1, 2, 3, 9])
		const slice = source.subarray(1, 4)
		const buffer = toArrayBuffer(slice)
		expect(Array.from(new Uint8Array(buffer))).toEqual([1, 2, 3])
		expect(buffer.byteLength).toBe(3)
	})
})
