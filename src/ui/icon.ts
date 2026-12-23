/** 插件自定义图标（SVG 内容使用 100×100 坐标系，由 Obsidian addIcon 注册）。 */
export const ICON_ID = 'jxgai-image-creator'

/**
 * 单色线性图标：叠放双相框 + 山峰 + 太阳，跟随主题文字色（currentColor）。
 * 与 assets/logo.svg 的品牌图形保持一致。
 */
export const ICON_SVG = `
<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
  <path d="M 40.2 18.9 L 10.0 31.0 L 35.9 91.9 L 80.8 74.1" stroke-width="4.4"/>
  <rect x="40.2" y="7.6" width="49.7" height="66.5" stroke-width="4.4"/>
  <rect x="43.8" y="15.8" width="42.1" height="48.0" stroke-width="4.4"/>
  <path d="M 44.3 39.1 L 57.8 32.9 L 69.8 40.8 L 78.2 34.5 L 84.2 39.3" stroke-width="4"/>
  <path d="M 69.8 40.8 L 71.4 44.4" stroke-width="3.4"/>
  <circle cx="69.8" cy="32.4" r="3.6" stroke-width="2.8"/>
</g>
`
