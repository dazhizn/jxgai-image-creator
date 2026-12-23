import { describe, expect, it } from 'vitest'
import { buildEndpoint, normalizeApiBase, resolveImageUrl } from '../src/core/url'

describe('normalizeApiBase', () => {
	it('保留已带 /v1 的地址', () => {
		expect(normalizeApiBase('https://api.openai.com/v1')).toBe('https://api.openai.com/v1')
		expect(normalizeApiBase('https://api.openai.com/v1/')).toBe('https://api.openai.com/v1')
		expect(normalizeApiBase('  https://api.openai.com/v1///  ')).toBe('https://api.openai.com/v1')
	})

	it('站点根地址自动补 /v1', () => {
		expect(normalizeApiBase('https://api.openai.com')).toBe('https://api.openai.com/v1')
		expect(normalizeApiBase('https://api.openai.com/')).toBe('https://api.openai.com/v1')
	})

	it('中转站自定义路径前缀只补一次 /v1', () => {
		expect(normalizeApiBase('https://relay.example.com/openai')).toBe('https://relay.example.com/openai/v1')
		expect(normalizeApiBase('https://relay.example.com/openai/v1')).toBe('https://relay.example.com/openai/v1')
		expect(normalizeApiBase('https://relay.example.com/api/openai/v1')).toBe('https://relay.example.com/api/openai/v1')
	})

	it('粘贴完整接口地址时反推根地址，不重复拼接', () => {
		expect(normalizeApiBase('https://relay.example.com/v1/images/generations')).toBe('https://relay.example.com/v1')
		expect(normalizeApiBase('https://relay.example.com/v1/images/edits/')).toBe('https://relay.example.com/v1')
		expect(normalizeApiBase('https://relay.example.com/openai/v1/images/generations')).toBe(
			'https://relay.example.com/openai/v1'
		)
		expect(normalizeApiBase('https://relay.example.com/images/generations')).toBe('https://relay.example.com/v1')
	})

	it('忽略查询串与锚点', () => {
		expect(normalizeApiBase('https://relay.example.com/v1?foo=1#bar')).toBe('https://relay.example.com/v1')
	})

	it('保留端口号', () => {
		expect(normalizeApiBase('http://127.0.0.1:8080/v1')).toBe('http://127.0.0.1:8080/v1')
		expect(normalizeApiBase('http://127.0.0.1:8080')).toBe('http://127.0.0.1:8080/v1')
	})

	it('拒绝空值、非 http(s) 与非法地址', () => {
		expect(() => normalizeApiBase('')).toThrow('EMPTY_BASE_URL')
		expect(() => normalizeApiBase('   ')).toThrow('EMPTY_BASE_URL')
		expect(() => normalizeApiBase('ftp://example.com')).toThrow('INVALID_BASE_URL')
		expect(() => normalizeApiBase('api.openai.com/v1')).toThrow('INVALID_BASE_URL')
		expect(() => normalizeApiBase('not a url')).toThrow('INVALID_BASE_URL')
	})
})

describe('buildEndpoint', () => {
	it('生成 /images/generations 与 /images/edits', () => {
		expect(buildEndpoint('https://api.openai.com/v1', 'generations')).toBe(
			'https://api.openai.com/v1/images/generations'
		)
		expect(buildEndpoint('https://api.openai.com', 'edits')).toBe('https://api.openai.com/v1/images/edits')
		expect(buildEndpoint('https://relay.example.com/v1/images/generations', 'edits')).toBe(
			'https://relay.example.com/v1/images/edits'
		)
	})
})

describe('resolveImageUrl', () => {
	const base = 'https://relay.example.com/v1'
	it('绝对地址原样返回', () => {
		expect(resolveImageUrl('https://cdn.example.com/a.png', base)).toBe('https://cdn.example.com/a.png')
	})
	it('data URL 原样返回', () => {
		expect(resolveImageUrl('data:image/png;base64,AAAA', base)).toBe('data:image/png;base64,AAAA')
	})
	it('相对路径按站点 origin 解析', () => {
		expect(resolveImageUrl('/files/a.png', base)).toBe('https://relay.example.com/files/a.png')
		expect(resolveImageUrl('files/a.png', base)).toBe('https://relay.example.com/v1/files/a.png')
		expect(resolveImageUrl('//cdn.example.com/a.png', base)).toBe('https://cdn.example.com/a.png')
	})
	it('空地址抛错', () => {
		expect(() => resolveImageUrl('  ', base)).toThrow('EMPTY_IMAGE_URL')
	})
})
