/**
 * 测试环境准备：Obsidian 在渲染进程中提供 `window`，插件代码也按此访问定时器。
 * Node 环境下把 global 暴露为 window，保证与真实运行环境一致。
 */
const scope = global as unknown as { window?: unknown }
if (typeof scope.window === 'undefined') {
	scope.window = scope
}
