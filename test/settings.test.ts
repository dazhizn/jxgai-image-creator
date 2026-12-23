import { describe, expect, it } from 'vitest'
import { isApiConfigured, normalizeSettings, DEFAULT_SETTINGS } from '../src/settings'

describe('normalizeSettings', () => {
	it('空数据返回默认值', () => {
		expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS)
		expect(normalizeSettings({})).toEqual(DEFAULT_SETTINGS)
	})

	it('去除首尾空格并保留空 Base URL 的默认值', () => {
		const result = normalizeSettings({ apiKey: '  sk-abc  ', baseURL: '   ', model: '  gpt-image-2  ' })
		expect(result.apiKey).toBe('sk-abc')
		expect(result.baseURL).toBe(DEFAULT_SETTINGS.baseURL)
		expect(result.model).toBe('gpt-image-2')
	})

	it('当前模型不支持的默认尺寸/质量回退为 auto', () => {
		const modern = normalizeSettings({ model: 'gpt-image-2.5-flare', defaultSize: '3840x2160', defaultQuality: 'max' })
		expect(modern.defaultSize).toBe('3840x2160')
		expect(modern.defaultQuality).toBe('max')

		const legacy = normalizeSettings({ model: 'gpt-image-1', defaultSize: '3840x2160', defaultQuality: 'max' })
		expect(legacy.defaultSize).toBe('auto')
		expect(legacy.defaultQuality).toBe('auto')
	})

	it('自定义模型名保留，尺寸/质量限制到基础档位', () => {
		const result = normalizeSettings({ model: 'my-relay-model', defaultSize: '2560x1440', defaultQuality: 'high' })
		expect(result.model).toBe('my-relay-model')
		expect(result.defaultSize).toBe('auto')
		expect(result.defaultQuality).toBe('high')
	})

	it('数值字段越界时被夹紧，非法值回退默认', () => {
		expect(normalizeSettings({ displayWidth: 99999 }).displayWidth).toBe(1600)
		expect(normalizeSettings({ displayWidth: -5 }).displayWidth).toBe(0)
		expect(normalizeSettings({ displayWidth: 'abc' }).displayWidth).toBe(DEFAULT_SETTINGS.displayWidth)
		expect(normalizeSettings({ timeoutSeconds: 1 }).timeoutSeconds).toBe(15)
		expect(normalizeSettings({ timeoutSeconds: 100000 }).timeoutSeconds).toBe(900)
		expect(normalizeSettings({ timeoutSeconds: null }).timeoutSeconds).toBe(DEFAULT_SETTINGS.timeoutSeconds)
	})

	it('非字符串字段回退默认值', () => {
		const result = normalizeSettings({ apiKey: 123, model: null, imageFolder: [] })
		expect(result.apiKey).toBe('')
		expect(result.model).toBe(DEFAULT_SETTINGS.model)
		expect(result.imageFolder).toBe('')
	})
})

describe('isApiConfigured', () => {
	it('三项必填齐全才视为已配置', () => {
		expect(isApiConfigured(DEFAULT_SETTINGS)).toBe(false)
		expect(isApiConfigured({ ...DEFAULT_SETTINGS, apiKey: 'sk-x' })).toBe(true)
		expect(isApiConfigured({ ...DEFAULT_SETTINGS, apiKey: 'sk-x', baseURL: '' })).toBe(false)
		expect(isApiConfigured({ ...DEFAULT_SETTINGS, apiKey: 'sk-x', model: '   ' })).toBe(false)
	})
})
