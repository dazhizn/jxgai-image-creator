import { describe, expect, it } from 'vitest'
import {
	buildImageLink,
	getExtension,
	isEditableImagePath,
	isImagePath,
	parseFirstImageLink,
	parseImageReferences,
	pickNearestImageLink,
	sanitizeVaultFolder
} from '../src/core/notes'

describe('getExtension / 图片扩展名判断', () => {
	it('识别扩展名（忽略大小写与查询串）', () => {
		expect(getExtension('assets/a.PNG')).toBe('png')
		expect(getExtension('a.tar.gz')).toBe('gz')
		expect(getExtension('https://x.com/a.jpg?x=1#y')).toBe('jpg')
		expect(getExtension('noext')).toBe('')
	})
	it('可编辑图片仅限 png/jpg/jpeg/webp', () => {
		expect(isEditableImagePath('a/b.png')).toBe(true)
		expect(isEditableImagePath('a/b.JPEG')).toBe(true)
		expect(isEditableImagePath('a/b.webp')).toBe(true)
		expect(isEditableImagePath('a/b.gif')).toBe(false)
		expect(isEditableImagePath('a/b.svg')).toBe(false)
		expect(isImagePath('a/b.gif')).toBe(true)
		expect(isImagePath('a/b.md')).toBe(false)
	})
})

describe('buildImageLink', () => {
	it('生成 Obsidian 原生嵌入链接', () => {
		expect(buildImageLink('assets/gpt/a.png')).toBe('![[assets/gpt/a.png]]')
		expect(buildImageLink('assets/gpt/a.png', 480)).toBe('![[assets/gpt/a.png|480]]')
		expect(buildImageLink('/assets/a.png', 0)).toBe('![[assets/a.png]]')
		expect(buildImageLink('assets\\a.png', 320)).toBe('![[assets/a.png|320]]')
		expect(buildImageLink('')).toBe('')
	})
})

describe('parseImageReferences', () => {
	it('解析 Wikilink 嵌入与别名、尺寸、锚点', () => {
		const refs = parseImageReferences('前面 ![[assets/cat.png|480]] 中间 [[dog.JPG#x]]')
		expect(refs.map((r) => r.link)).toEqual(['assets/cat.png', 'dog.JPG'])
		expect(refs[0].index).toBe(3)
	})

	it('解析 Markdown 图片语法（含标题与尖括号）', () => {
		const refs = parseImageReferences('![alt](assets/a.png "title") 和 ![](<assets/b c.webp>) 以及 ![](a%20b.jpg)')
		expect(refs.map((r) => r.link)).toEqual(['assets/a.png', 'assets/b c.webp', 'a b.jpg'])
	})

	it('忽略普通链接文本', () => {
		expect(parseImageReferences('没有引用的普通文本')).toEqual([])
		expect(parseFirstImageLink('普通文本')).toBeNull()
	})

	it('pickNearestImageLink 按光标位置选择最近的图片', () => {
		const line = '![[a.png]] 文字 ![[b.png]] 结尾'
		expect(pickNearestImageLink(line, 0)).toBe('a.png')
		expect(pickNearestImageLink(line, 5)).toBe('a.png')
		expect(pickNearestImageLink(line, 12)).toBe('b.png')
		expect(pickNearestImageLink(line, 18)).toBe('b.png')
		expect(pickNearestImageLink('没有图片', 3)).toBeNull()
	})
})

describe('sanitizeVaultFolder', () => {
	it('规范化斜杠、去掉首尾斜杠与空段', () => {
		expect(sanitizeVaultFolder('assets\\gpt-image/')).toBe('assets/gpt-image')
		expect(sanitizeVaultFolder('/assets//gpt image/')).toBe('assets/gpt image')
		expect(sanitizeVaultFolder('./assets/../secret')).toBe('assets/secret')
		expect(sanitizeVaultFolder('')).toBe('')
	})
})
