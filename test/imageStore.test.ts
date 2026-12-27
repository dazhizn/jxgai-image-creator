import { describe, expect, it } from 'vitest'
import type { App } from 'obsidian'
import {
	buildImageFileName,
	ensureFolder,
	formatFileTimestamp,
	getUniquePathInFolder,
	importLocalImageToVault,
	saveImageToVault
} from '../src/storage/imageStore'
import { pngBytes } from './helpers'

class FakeVault {
	files = new Map<string, ArrayBuffer>()
	folders = new Set<string>()
	createdFolders: string[] = []
	failCreate = false

	getAbstractFileByPath(path: string): unknown {
		if (this.files.has(path)) return { path, name: path.split('/').pop() }
		if (this.folders.has(path)) return { path }
		return null
	}

	async createFolder(path: string): Promise<void> {
		if (this.folders.has(path)) throw new Error('Folder already exists.')
		this.folders.add(path)
		this.createdFolders.push(path)
	}

	async createBinary(path: string, data: ArrayBuffer): Promise<unknown> {
		if (this.failCreate) throw new Error('disk full')
		if (this.files.has(path)) throw new Error('File already exists.')
		this.files.set(path, data)
		return { path, name: path.split('/').pop() }
	}
}

function makeApp(attachmentBase = '') {
	const vault = new FakeVault()
	const attachmentCalls: string[] = []
	const app = {
		vault,
		fileManager: {
			getAvailablePathForAttachment: async (filename: string) => {
				attachmentCalls.push(filename)
				return attachmentBase ? `${attachmentBase}/${filename}` : filename
			}
		}
	} as unknown as App
	return { app, vault, attachmentCalls }
}

const NOW = new Date(2026, 11, 23, 1, 47, 32) // 2026-12-23 01:47:32 本地时间
const png = () => ({ bytes: pngBytes().buffer as ArrayBuffer, ext: 'png' })

describe('文件名生成', () => {
	it('时间戳格式为 YYYYMMDD-HHmmss', () => {
		expect(formatFileTimestamp(NOW)).toBe('20261223-014732')
	})

	it('单张与多张的命名', () => {
		expect(buildImageFileName(NOW, 1, 1, 'png')).toBe('jxgai-20261223-014732.png')
		expect(buildImageFileName(NOW, 1, 3, 'webp')).toBe('jxgai-20261223-014732-1.webp')
		expect(buildImageFileName(NOW, 2, 3, 'jpg')).toBe('jxgai-20261223-014732-2.jpg')
		expect(buildImageFileName(NOW, 1, 1, '../weird')).toBe('jxgai-20261223-014732.weird')
		expect(buildImageFileName(NOW, 1, 1, '')).toBe('jxgai-20261223-014732.png')
	})
})

describe('ensureFolder / getUniquePathInFolder', () => {
	it('逐级创建不存在的目录并跳过已存在的层级', async () => {
		const { app, vault } = makeApp()
		vault.folders.add('assets')
		await ensureFolder(app, 'assets/gpt-image/2026')
		expect(vault.createdFolders).toEqual(['assets/gpt-image', 'assets/gpt-image/2026'])
		await ensureFolder(app, 'assets/gpt-image')
		expect(vault.createdFolders).toEqual(['assets/gpt-image', 'assets/gpt-image/2026'])
	})

	it('目录内同名时自动追加序号，不覆盖已有文件', () => {
		const { app, vault } = makeApp()
		vault.folders.add('assets')
		vault.files.set('assets/a.png', new ArrayBuffer(1))
		vault.files.set('assets/a-2.png', new ArrayBuffer(1))
		expect(getUniquePathInFolder(app, 'assets', 'a.png')).toBe('assets/a-3.png')
		expect(getUniquePathInFolder(app, 'assets', 'b.png')).toBe('assets/b.png')
		expect(getUniquePathInFolder(app, 'assets/', 'a.png')).toBe('assets/a-3.png')
	})
})

describe('saveImageToVault', () => {
	it('自定义目录：自动创建目录并保存，返回 Vault 路径', async () => {
		const { app, vault, attachmentCalls } = makeApp()
		const saved = await saveImageToVault(app, png(), { folder: 'assets/gpt-image', now: NOW })
		expect(saved.path).toBe('assets/gpt-image/jxgai-20261223-014732.png')
		expect(vault.createdFolders).toEqual(['assets', 'assets/gpt-image'])
		expect(vault.files.has(saved.path)).toBe(true)
		expect(vault.files.get(saved.path)?.byteLength).toBe(pngBytes().byteLength)
		expect(attachmentCalls).toHaveLength(0)
	})

	it('自定义目录：同名文件已存在时不覆盖，自动追加 -2', async () => {
		const { app, vault } = makeApp()
		vault.folders.add('assets/gpt-image')
		vault.files.set('assets/gpt-image/jxgai-20261223-014732.png', new ArrayBuffer(1))
		const saved = await saveImageToVault(app, png(), { folder: 'assets/gpt-image', now: NOW })
		expect(saved.path).toBe('assets/gpt-image/jxgai-20261223-014732-2.png')
		expect(vault.files.get('assets/gpt-image/jxgai-20261223-014732.png')?.byteLength).toBe(1)
		expect(vault.files.get('assets/gpt-image/jxgai-20261223-014732-2.png')?.byteLength).toBe(pngBytes().byteLength)
	})

	it('多张图片使用序号文件名', async () => {
		const { app, vault } = makeApp()
		const first = await saveImageToVault(app, png(), { folder: 'out', now: NOW, index: 1, total: 2 })
		const second = await saveImageToVault(app, png(), { folder: 'out', now: NOW, index: 2, total: 2 })
		expect(first.path).toBe('out/jxgai-20261223-014732-1.png')
		expect(second.path).toBe('out/jxgai-20261223-014732-2.png')
		expect(vault.files.size).toBe(2)
	})

	it('未设置目录：使用 Obsidian 附件保存路径并自动补建父目录', async () => {
		const { app, vault, attachmentCalls } = makeApp('course-images/assets')
		const saved = await saveImageToVault(app, png(), { folder: '', now: NOW })
		expect(attachmentCalls).toEqual(['jxgai-20261223-014732.png'])
		expect(saved.path).toBe('course-images/assets/jxgai-20261223-014732.png')
		expect(vault.createdFolders).toEqual(['course-images', 'course-images/assets'])
		expect(vault.files.has(saved.path)).toBe(true)
	})

	it('未设置目录且附件位于 Vault 根目录时直接保存', async () => {
		const { app, vault } = makeApp('')
		const saved = await saveImageToVault(app, png(), { folder: '   ', now: NOW })
		expect(saved.path).toBe('jxgai-20261223-014732.png')
		expect(vault.createdFolders).toEqual([])
		expect(vault.files.has(saved.path)).toBe(true)
	})

	it('写入失败时抛出中文 SAVE_FAILED', async () => {
		const { app, vault } = makeApp()
		vault.failCreate = true
		const error = await saveImageToVault(app, png(), { folder: 'assets', now: NOW }).catch((e: unknown) => e as Error)
		expect(error).toMatchObject({ code: 'SAVE_FAILED' })
		expect((error as Error).message).toContain('图片保存失败')
		expect((error as { detail?: string }).detail).toContain('disk full')
	})

	it('保存目录中的 .. 片段被清理，不会写到 Vault 之外', async () => {
		const { app, vault } = makeApp()
		const saved = await saveImageToVault(app, png(), { folder: '../outside/./x', now: NOW })
		expect(saved.path).toBe('outside/x/jxgai-20261223-014732.png')
		expect(vault.files.has('outside/x/jxgai-20261223-014732.png')).toBe(true)
	})
})

describe('importLocalImageToVault', () => {
	it('保留本地原文件名写入附件目录并自动建父目录', async () => {
		const { app, vault, attachmentCalls } = makeApp('assets/attachments')
		const file = await importLocalImageToVault(app, '我的图片.png', png().bytes)
		expect(file.path).toBe('assets/attachments/我的图片.png')
		expect(attachmentCalls).toEqual(['我的图片.png'])
		expect(vault.createdFolders).toEqual(['assets', 'assets/attachments'])
		expect(vault.files.get(file.path)?.byteLength).toBe(pngBytes().byteLength)
	})

	it('同名文件已存在时自动追加序号，不覆盖原文件', async () => {
		const { app, vault } = makeApp('assets')
		vault.folders.add('assets')
		vault.files.set('assets/demo.webp', new ArrayBuffer(2))
		const file = await importLocalImageToVault(app, 'demo.webp', png().bytes)
		expect(file.path).toBe('assets/demo-2.webp')
		expect(vault.files.get('assets/demo.webp')?.byteLength).toBe(2)
	})

	it('剥离路径目录与非法字符，防止路径穿越', async () => {
		const { app } = makeApp('')
		const file = await importLocalImageToVault(app, '../../a/b:测试?.jpeg', png().bytes)
		expect(file.path).not.toContain('..')
		expect(file.path.startsWith('assets')).toBe(false)
		expect(file.name).toMatch(/\.jpeg$/)
	})

	it('非 PNG/JPG/WebP 扩展名或空文件直接拒绝', async () => {
		const { app, vault } = makeApp()
		await expect(importLocalImageToVault(app, 'a.gif', png().bytes)).rejects.toMatchObject({
			code: 'UNSUPPORTED_IMAGE'
		})
		await expect(importLocalImageToVault(app, 'a.png', new ArrayBuffer(0))).rejects.toMatchObject({
			code: 'UNSUPPORTED_IMAGE'
		})
		expect(vault.files.size).toBe(0)
	})
})
