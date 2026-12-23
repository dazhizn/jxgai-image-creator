import type { RequestUrlParam, RequestUrlResponse } from './mocks/obsidian'
import type { RequestUrlHandler } from './mocks/obsidian'

/** 1×1 像素的合法 PNG 图片（Base64）。 */
export const ONE_PIXEL_PNG_B64 =
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

export function pngBytes(): Uint8Array {
	return new Uint8Array(Buffer.from(ONE_PIXEL_PNG_B64, 'base64'))
}

export function jpegBytes(): Uint8Array {
	return new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46])
}

export function webpBytes(): Uint8Array {
	return new Uint8Array([
		0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20
	])
}

export function gifBytes(): Uint8Array {
	return new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00, 0x01, 0x00])
}

export function bytesToText(bytes: Uint8Array): string {
	return Buffer.from(bytes).toString('latin1')
}

export function makeResponse(
	status: number,
	body: string | Uint8Array | Record<string, unknown> = '',
	headers: Record<string, string> = {}
): RequestUrlResponse {
	let text: string
	let arrayBuffer: ArrayBuffer
	if (body instanceof Uint8Array) {
		arrayBuffer = new Uint8Array(body).buffer
		text = Buffer.from(body).toString('utf8')
	} else if (typeof body === 'string') {
		const bytes = new Uint8Array(Buffer.from(body, 'utf8'))
		arrayBuffer = bytes.buffer
		text = body
	} else {
		text = JSON.stringify(body)
		const bytes = new Uint8Array(Buffer.from(text, 'utf8'))
		arrayBuffer = bytes.buffer
	}
	let json: unknown = null
	try {
		json = JSON.parse(text)
	} catch {
		json = null
	}
	return { status, headers, arrayBuffer, text, json }
}

export function jsonResponse(status: number, body: unknown): RequestUrlResponse {
	return makeResponse(status, body as Record<string, unknown>, { 'content-type': 'application/json' })
}

export type RouteHandler = (param: RequestUrlParam, index: number) => RequestUrlResponse | Promise<RequestUrlResponse>
export type RouteTable = Record<string, RouteHandler>

/** 简易请求路由：按 URL 完全匹配或包含匹配分发响应。 */
export function routeRequest(table: RouteTable[]): RequestUrlHandler {
	return (param) => {
		for (const routes of table) {
			for (const [key, handler] of Object.entries(routes)) {
				if (key === param.url || (key.endsWith('*') && param.url.startsWith(key.slice(0, -1))) || param.url.includes(key)) {
					return handler(param, 0)
				}
			}
		}
		throw new Error(`no mock route for ${param.method ?? 'GET'} ${param.url}`)
	}
}
