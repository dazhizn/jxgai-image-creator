/**
 * 生成图片的保存逻辑：目录解析、自动建目录、防重名命名、写入 Vault。
 */
import { App, normalizePath, TFile } from 'obsidian'
import { ERROR_MESSAGES, ImageCreatorError } from '../core/errors'
import { getExtension, isEditableImagePath, sanitizeVaultFolder } from '../core/notes'

export interface SaveImageOptions {
	/** 自定义保存目录；为空时使用 Obsidian 附件保存目录 */
	folder: string
	now?: Date
	/** 第几张（从 1 开始） */
	index?: number
	/** 本次共几张；大于 1 时文件名追加序号 */
	total?: number
}

export interface SavedImage {
	path: string
	file: TFile | null
}

const pad2 = (n: number): string => String(n).padStart(2, '0')

/** 生成文件名时间戳：YYYYMMDD-HHmmss。 */
export function formatFileTimestamp(date: Date): string {
	return (
		`${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}` +
		`-${pad2(date.getHours())}${pad2(date.getMinutes())}${pad2(date.getSeconds())}`
	)
}

/** 生成合理的图片文件名，例如 jxgai-20261223-014732.png 或 jxgai-20261223-014732-2.png。 */
export function buildImageFileName(now: Date, index: number, total: number, ext: string): string {
	const safeExt = (ext || 'png').replace(/[^a-z0-9]/gi, '').toLowerCase() || 'png'
	const suffix = total > 1 ? `-${index}` : ''
	return `jxgai-${formatFileTimestamp(now)}${suffix}.${safeExt}`
}

const parentFolder = (path: string): string => {
	const normalized = normalizePath(path)
	const at = normalized.lastIndexOf('/')
	return at > 0 ? normalized.slice(0, at) : ''
}

/** 逐级创建 Vault 中不存在的文件夹。 */
export async function ensureFolder(app: App, folderPath: string): Promise<void> {
	const clean = sanitizeVaultFolder(folderPath)
	if (!clean) return
	const segments = clean.split('/')
	let current = ''
	for (const segment of segments) {
		current = current ? `${current}/${segment}` : segment
		if (app.vault.getAbstractFileByPath(current)) continue
		try {
			await app.vault.createFolder(current)
		} catch (error) {
			// 并发或已存在时忽略；其他错误交给调用方统一提示
			if (!app.vault.getAbstractFileByPath(current)) {
				throw error
			}
		}
	}
}

/** 在指定目录内生成不覆盖已有文件的唯一路径。 */
export function getUniquePathInFolder(app: App, folder: string, fileName: string): string {
	const cleanFolder = sanitizeVaultFolder(folder)
	const dot = fileName.lastIndexOf('.')
	const base = dot > 0 ? fileName.slice(0, dot) : fileName
	const ext = dot > 0 ? fileName.slice(dot) : ''
	for (let n = 1; n < 10000; n++) {
		const name = n === 1 ? `${base}${ext}` : `${base}-${n}${ext}`
		const candidate = normalizePath(cleanFolder ? `${cleanFolder}/${name}` : name)
		if (!app.vault.getAbstractFileByPath(candidate)) return candidate
	}
	throw new Error('无法生成不重复的文件名')
}

/**
 * 保存图片到 Vault：
 * 1. 自定义了保存目录 → 自动创建目录并写入不重名文件；
 * 2. 未设置目录 → 通过 Obsidian 的 getAvailablePathForAttachment 使用当前附件保存策略。
 * 失败时抛出带中文提示的 SAVE_FAILED。
 */
export async function saveImageToVault(
	app: App,
	image: { bytes: ArrayBuffer; ext: string },
	options: SaveImageOptions
): Promise<SavedImage> {
	const now = options.now ?? new Date()
	const index = options.index ?? 1
	const total = options.total ?? 1
	const fileName = buildImageFileName(now, index, total, image.ext)
	const folder = sanitizeVaultFolder(options.folder)

	try {
		if (folder) {
			await ensureFolder(app, folder)
			const path = getUniquePathInFolder(app, folder, fileName)
			const file = await app.vault.createBinary(path, image.bytes)
			return { path, file: file ?? null }
		}

		const attachmentPath = normalizePath(await app.fileManager.getAvailablePathForAttachment(fileName))
		const parent = parentFolder(attachmentPath)
		if (parent) await ensureFolder(app, parent)
		const file = await app.vault.createBinary(attachmentPath, image.bytes)
		return { path: attachmentPath, file: file ?? null }
	} catch (error) {
		const raw = error instanceof Error ? error.message : String(error ?? '')
		throw new ImageCreatorError('SAVE_FAILED', ERROR_MESSAGES.SAVE_FAILED!, {
			detail: raw ? `写入 ${folder || '附件目录'} 失败：${raw}` : undefined,
			cause: error
		})
	}
}

/**
 * 导入电脑本地图片到 Vault：
 * 按 Obsidian 当前附件策略选择保存目录，保留可读的原文件名（非法字符清理、同名自动追加序号）。
 */
export async function importLocalImageToVault(
	app: App,
	sourceName: string,
	bytes: ArrayBuffer
): Promise<TFile> {
	const safeRawName = (sourceName.replace(/\\/g, '/').split('/').pop() ?? '')
		.replace(/[\\/:*?"<>|]/g, '-')
		.trim()
	if (!isEditableImagePath(safeRawName)) {
		throw new ImageCreatorError('UNSUPPORTED_IMAGE', ERROR_MESSAGES.UNSUPPORTED_IMAGE!)
	}
	if (!bytes || bytes.byteLength === 0) {
		throw new ImageCreatorError('UNSUPPORTED_IMAGE', '待导入的图片内容为空，请重新选择文件。')
	}

	const rawBase = safeRawName.replace(/\.[^.]+$/, '')
	const cleanBase =
		rawBase
			.replace(/\s+/g, ' ')
			.replace(/^[.\s]+|[.\s]+$/g, '') || 'image'
	const ext = getExtension(safeRawName) || 'png'
	const fileName = `${cleanBase}.${ext}`

	try {
		const attachmentPath = normalizePath(await app.fileManager.getAvailablePathForAttachment(fileName))
		const folder = parentFolder(attachmentPath)
		const lastSlash = attachmentPath.lastIndexOf('/')
		const targetName = lastSlash >= 0 ? attachmentPath.slice(lastSlash + 1) : attachmentPath
		if (folder) await ensureFolder(app, folder)
		const finalPath = getUniquePathInFolder(app, folder, targetName)
		const file = await app.vault.createBinary(finalPath, bytes)
		return file
	} catch (error) {
		if (error instanceof ImageCreatorError) throw error
		const raw = error instanceof Error ? error.message : String(error ?? '')
		throw new ImageCreatorError('SAVE_FAILED', ERROR_MESSAGES.SAVE_FAILED!, {
			detail: raw ? `导入 ${sourceName} 失败：${raw}` : undefined,
			cause: error
		})
	}
}
