/**
 * 交付物自检：检查可安装文件、manifest、样式、图标与许可证是否齐全且一致。
 * 用法：node scripts/verify-dist.mjs
 */
import { existsSync, readFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
let failures = 0

const ok = (message) => console.log(`  [OK] ${message}`)
const fail = (message) => {
	failures++
	console.error(`  [FAIL] ${message}`)
}

const read = (file) => readFileSync(resolve(root, file), 'utf8')

console.log('1. 必需文件')
for (const file of [
	'manifest.json',
	'versions.json',
	'main.js',
	'styles.css',
	'assets/logo.svg',
	'README.md',
	'README.zh-CN.md',
	'LICENSE',
	'NOTICE',
	'package.json',
	'tsconfig.json',
	'esbuild.config.mjs',
	'eslint.config.mjs'
]) {
	if (existsSync(resolve(root, file)) && statSync(resolve(root, file)).size > 0) ok(file)
	else fail(`缺少或为空：${file}`)
}

console.log('\n2. manifest.json')
const manifest = JSON.parse(read('manifest.json'))
const expectManifest = {
	id: 'jxgai-image-creator',
	name: 'JXG GPT Image Creator',
	author: 'JxgAI',
	isDesktopOnly: false
}
for (const [key, value] of Object.entries(expectManifest)) {
	if (manifest[key] === value) ok(`${key} = ${JSON.stringify(value)}`)
	else fail(`${key} 期望 ${JSON.stringify(value)}，实际 ${JSON.stringify(manifest[key])}`)
}
if (/^\d+\.\d+\.\d+$/.test(manifest.version ?? '')) ok(`version = ${manifest.version}`)
else fail(`version 非语义化版本号：${manifest.version}`)
if (typeof manifest.description === 'string' && manifest.description.length >= 10) ok('description 已填写')
else fail('description 缺失或过短')
if (manifest.authorUrl === undefined) ok('authorUrl 未填写（可选字段，发布前可补自己的主页）')
else if (/^https?:\/\/\S+$/.test(manifest.authorUrl)) ok(`authorUrl = ${manifest.authorUrl}`)
else fail(`authorUrl 不合法：${manifest.authorUrl}`)
if (!/obsidian/i.test(manifest.description ?? '')) ok('description 不含 Obsidian')
else fail('description 不应包含 Obsidian')
if (manifest.description?.endsWith('.')) ok('description 以句号结尾')
else fail('description 应以句号结尾')
if ((manifest.description ?? '').length <= 250) ok(`description 长度 ${manifest.description.length} ≤ 250`)
else fail(`description 过长（${manifest.description.length} > 250）`)
if (/^\d+\.\d+\.\d+$/.test(manifest.version ?? '')) ok(`version = ${manifest.version}`)
if (typeof manifest.minAppVersion === 'string') ok(`minAppVersion = ${manifest.minAppVersion}`)
else fail('minAppVersion 缺失')

console.log('\n3. versions.json')
const versions = JSON.parse(read('versions.json'))
if (versions[manifest.version] === manifest.minAppVersion) ok(`versions 与 manifest 一致（${manifest.version} → ${manifest.minAppVersion}）`)
else fail(`versions.json 中缺少 ${manifest.version}: ${manifest.minAppVersion}`)

console.log('\n4. 构建产物')
const bundle = read('main.js')
// esbuild 压缩会把中文转成 \uXXXX 转义，检查中文字符串前先还原
const decodedBundle = bundle.replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
const bundleSize = statSync(resolve(root, 'main.js')).size
if (bundleSize > 40_000) ok(`main.js 体积 ${(bundleSize / 1024).toFixed(1)} KB`)
else fail(`main.js 体积异常（${bundleSize} 字节）`)
for (const [label, pattern] of [
	['插件入口类导出', /exports\.default|module\.exports=.*default/],
	['自定义图标 ID', /jxgai-image-creator/],
	['生成接口路径', /images\/generations/],
	['编辑接口路径', /images\/edits/],
	['视图类型', /jxgai-image-creator-view/],
	['中文错误提示', /鉴权失败/]
]) {
	if (pattern.test(decodedBundle)) ok(`main.js 包含：${label}`)
	else fail(`main.js 缺少：${label}`)
}
const requires = [...bundle.matchAll(/require\(["']([^"']+)["']\)/g)].map((m) => m[1])
const allowedRequires = new Set(['obsidian', 'electron'])
const badRequires = requires.filter((name) => !allowedRequires.has(name) && !name.startsWith('node:'))
if (badRequires.length === 0) ok(`运行时仅依赖 Obsidian 内置模块（${[...new Set(requires)].join(', ')}）`)
else fail(`发现未打包进 bundle 的外部依赖：${badRequires.join(', ')}`)
if (!/from\s+["'](axios|openai)["']/.test(bundle) && !/require\(["'](axios|openai)["']\)/.test(bundle)) {
	ok('未引入 axios / openai 运行时依赖')
} else fail('仍依赖 axios 或 openai')
if (/sk-[A-Za-z0-9]{20,}/.test(bundle)) fail('main.js 中疑似硬编码 API Key')
else ok('未发现硬编码 API Key')

console.log('\n5. styles.css')
const css = read('styles.css')
if (css.includes('.jxgai-creator')) ok('包含侧边栏样式 .jxgai-creator')
else fail('缺少侧边栏样式')
if (css.includes('--background-primary') && css.includes('--text-normal')) ok('使用 Obsidian 主题变量（自动适配深浅色）')
else fail('未使用 Obsidian 主题变量')
if (!/#fff(fff)?\b/i.test(css.replace(/color:\s*#ffffff/gi, '').replace(/rgba\(255,\s*255,\s*255/gi, ''))) {
	ok('未硬编码大面积浅色背景')
} else fail('发现可能的硬编码浅色背景')

console.log('\n6. 图标与许可')
const logo = read('assets/logo.svg')
if (logo.includes('<svg') && logo.includes('viewBox="0 0 512 512"')) ok('assets/logo.svg 为独立 SVG 图标')
else fail('assets/logo.svg 非法')
const license = read('LICENSE')
if (license.includes('Apache License') && license.includes('Version 2.0') && license.includes('limitations under the License')) {
	ok('LICENSE 为 Apache License 2.0 全文')
} else fail('LICENSE 缺少 Apache License 2.0 文本')
const pkg = JSON.parse(read('package.json'))
if (pkg.license === 'Apache-2.0') ok('package.json license = Apache-2.0')
else fail(`package.json license 应为 Apache-2.0，实际 ${pkg.license}`)
const notice = read('NOTICE')
if (notice.includes('MIT License') && notice.includes('Copyright (c) 2024 TarsLab') && notice.includes('of this software')) {
	ok('NOTICE 保留 MIT 部分的原始版权与许可声明')
} else fail('NOTICE 缺少 MIT 部分的原始版权与许可声明')

console.log('\n7. README 语言')
const readme = read('README.md')
if (/[\u4e00-\u9fff]/.test(readme)) fail('README.md 含中文字符（社区要求英文 README；中文说明放入 README.zh-CN.md）')
else ok('README.md 为纯英文正文（中文见 README.zh-CN.md）')

console.log('\n8. 清理检查')
for (const file of ['data.json', 'src/providers/gemini.ts', 'src/providers/gptImage.ts']) {
	if (existsSync(resolve(root, file))) fail(`不应存在：${file}`)
}
ok('无残留的旧服务商代码与本地 data.json')

console.log('\n9. 一键安装器一致性')
import { createHash } from 'node:crypto'
const sha256File = (name) => createHash('sha256').update(readFileSync(resolve(root, name))).digest('hex')
for (const f of ['install/install-windows.bat', 'install/install-macos.command', 'install/install-windows.bat.tpl', 'install/install-macos.command.tpl', 'scripts/render-installers.mjs']) {
	if (existsSync(resolve(root, f))) ok(`存在：${f}`)
	else fail(`缺少安装器相关文件：${f}`)
}
const gaText = read('.gitattributes')
if (gaText.includes('install/install-windows.bat -text')) ok('.gitattributes 保留 .bat CRLF（-text）')
else fail('.gitattributes 缺少 install/install-windows.bat -text')
const winBat = readFileSync(resolve(root, 'install/install-windows.bat'))
if (winBat.includes(Buffer.from('\r\n'))) ok('install-windows.bat 为 CRLF 换行')
else fail('install-windows.bat 不是 CRLF 换行')
const batText = winBat.toString('utf8')
const macText = read('install/install-macos.command')
const hashes = { manifest: sha256File('manifest.json'), main: sha256File('main.js'), css: sha256File('styles.css') }
for (const [label, text] of [['Windows', batText], ['macOS', macText]]) {
	if (text.includes(`'${manifest.version}'`) || text.includes(`"${manifest.version}"`)) ok(`${label} 安装器版本号与 manifest 一致（${manifest.version}）`)
	else fail(`${label} 安装器版本号与 manifest ${manifest.version} 不一致`)
	if (text.includes(`'${manifest.id}'`) || text.includes(`"${manifest.id}"`)) ok(`${label} 安装器插件 ID 正确`)
	else fail(`${label} 安装器插件 ID 不正确`)
	for (const h of Object.values(hashes)) {
		if (text.includes(h)) ok(`${label} 安装器包含匹配的 SHA256（${h.slice(0, 8)}…）`)
		else fail(`${label} 安装器 SHA256 与当前构建产物不匹配，请运行 npm run render:installers ${manifest.version}`)
	}
}

console.log('')
if (failures > 0) {
	console.error(`交付物自检失败：${failures} 项`)
	process.exit(1)
}
console.log('交付物自检全部通过。')
