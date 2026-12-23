/**
 * 单元测试用的最小 obsidian 模块替身。
 * 仅实现被测纯逻辑模块实际用到的 API（requestUrl / normalizePath / Notice）。
 */

export interface RequestUrlParam {
	url: string
	method?: string
	contentType?: string
	body?: string | ArrayBuffer
	headers?: Record<string, string>
	throw?: boolean
}

export interface RequestUrlResponse {
	status: number
	headers: Record<string, string>
	arrayBuffer: ArrayBuffer
	text: string
	json: unknown
}

export type RequestUrlHandler = (param: RequestUrlParam) => Promise<RequestUrlResponse> | RequestUrlResponse

let handler: RequestUrlHandler | null = null
export const requestUrlCalls: RequestUrlParam[] = []

export function __setRequestUrlHandler(next: RequestUrlHandler | null): void {
	handler = next
}

export function __resetRequestUrl(): void {
	handler = null
	requestUrlCalls.length = 0
}

export async function requestUrl(param: RequestUrlParam | string): Promise<RequestUrlResponse> {
	const normalized: RequestUrlParam = typeof param === 'string' ? { url: param } : param
	requestUrlCalls.push(normalized)
	if (!handler) throw new Error('requestUrl mock: no handler configured')
	return await handler(normalized)
}

export function normalizePath(path: string): string {
	return (path ?? '')
		.replace(/\\/g, '/')
		.replace(/\/+/g, '/')
		.replace(/^\/+|\/+$/g, '')
}

export class Notice {
	message: string
	timeout?: number

	constructor(message: string, timeout?: number) {
		this.message = message
		this.timeout = timeout
	}
}

export class TFile {
	path = ''
	name = ''
	basename = ''
	extension = ''
	stat = { mtime: 0, ctime: 0, size: 0 }
	parent: { path: string } | null = null
}

export class App {}
export class Modal {}
export class Plugin {}
export class PluginSettingTab {}
export class ItemView {}
export class MarkdownView {}
export class Setting {}
export class WorkspaceLeaf {}
export const addIcon = (): void => undefined
export const setIcon = (): void => undefined
