import { describe, expect, it } from 'vitest'
import { buildImageParams, DEFAULT_MODEL, getModelProfile, MODEL_PRESETS } from '../src/core/models'

describe('模型预设', () => {
	it('默认模型在预设列表中', () => {
		expect(MODEL_PRESETS.some((preset) => preset.id === DEFAULT_MODEL)).toBe(true)
	})
})

describe('getModelProfile', () => {
	it('2.5 系列支持扩展尺寸与 xhigh/max 质量，并支持多图', () => {
		const profile = getModelProfile('gpt-image-2.5-flare')
		expect(profile.supportsMultipleImages).toBe(true)
		expect(profile.maxImages).toBe(10)
		expect(profile.sizes.map((s) => s.value)).toContain('3840x2160')
		expect(profile.qualities.map((q) => q.value)).toEqual(
			expect.arrayContaining(['auto', 'low', 'medium', 'high', 'xhigh', 'max'])
		)
	})

	it('2.6 快照名同样识别为增强能力', () => {
		const profile = getModelProfile('gpt-image-2.6-sunburst-2026-09-08')
		expect(profile.sizes.map((s) => s.value)).toContain('3840x2160')
		expect(profile.qualities.map((q) => q.value)).toContain('max')
	})

	it('gpt-image-2 支持扩展尺寸但只有四档质量', () => {
		const profile = getModelProfile('gpt-image-2')
		expect(profile.sizes.map((s) => s.value)).toContain('2560x1440')
		expect(profile.sizes.map((s) => s.value)).not.toContain('3840x2160')
		expect(profile.qualities.map((q) => q.value)).toEqual(['auto', 'low', 'medium', 'high'])
	})

	it('旧版 gpt-image-1 / 1.5 只提供基础尺寸', () => {
		for (const model of ['gpt-image-1', 'gpt-image-1.5']) {
			const profile = getModelProfile(model)
			expect(profile.sizes.map((s) => s.value)).toEqual(['auto', '1024x1024', '1536x1024', '1024x1536'])
			expect(profile.qualities.map((q) => q.value)).toEqual(['auto', 'low', 'medium', 'high'])
		}
	})

	it('未知自定义模型保守处理：不启用多图与高级档位', () => {
		const profile = getModelProfile('my-custom-image-model')
		expect(profile.supportsMultipleImages).toBe(false)
		expect(profile.qualities.map((q) => q.value)).toEqual(['auto', 'low', 'medium', 'high'])
		expect(profile.sizes.map((s) => s.value)).toEqual(['auto', '1024x1024', '1536x1024', '1024x1536'])
	})
})

describe('buildImageParams', () => {
	it('自动尺寸/质量不提交，n=1 不提交', () => {
		expect(
			buildImageParams({ model: 'gpt-image-2.5-flare', prompt: 'a cat', size: 'auto', quality: 'auto', n: 1 })
		).toEqual({
			model: 'gpt-image-2.5-flare',
			prompt: 'a cat'
		})
	})

	it('提交模型支持的非默认参数', () => {
		expect(
			buildImageParams({ model: 'gpt-image-2.5-flare', prompt: 'a cat', size: '1536x1024', quality: 'high', n: 3 })
		).toEqual({
			model: 'gpt-image-2.5-flare',
			prompt: 'a cat',
			size: '1536x1024',
			quality: 'high',
			n: 3
		})
	})

	it('不提交模型不支持的尺寸与质量', () => {
		const params = buildImageParams({
			model: 'gpt-image-1',
			prompt: 'x',
			size: '3840x2160',
			quality: 'max',
			n: 2
		})
		expect(params).toEqual({ model: 'gpt-image-1', prompt: 'x', n: 2 })
		expect(params).not.toHaveProperty('size')
		expect(params).not.toHaveProperty('quality')
	})

	it('自定义模型即使传入 n 也不提交（不支持多图假设）', () => {
		expect(buildImageParams({ model: 'custom-model', prompt: 'x', n: 4 })).toEqual({
			model: 'custom-model',
			prompt: 'x'
		})
	})

	it('n 不超过上限', () => {
		expect(buildImageParams({ model: 'gpt-image-2.5-flare', prompt: 'x', n: 99 }).n).toBe(10)
	})

	it('从不提交 response_format / background / output_format 等未在界面提供的参数', () => {
		const params = buildImageParams({
			model: 'gpt-image-2.5-flare',
			prompt: 'x',
			size: '1024x1024',
			quality: 'high',
			n: 2
		})
		expect(Object.keys(params).sort()).toEqual(['model', 'n', 'prompt', 'quality', 'size'])
	})
})
