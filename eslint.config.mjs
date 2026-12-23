import pluginJs from '@eslint/js'
import prettierConfig from 'eslint-config-prettier'
import obsidianmd from 'eslint-plugin-obsidianmd'
import globals from 'globals'
import tseslint from 'typescript-eslint'

export default tseslint.config(
	{
		ignores: [
			'node_modules/**',
			'main.js',
			'build/**',
			'dist/**',
			'.obsidian-test-profile/**',
			'obsidian-test-vault/**',
			'vitest.config.ts'
		]
	},
	pluginJs.configs.recommended,
	...tseslint.configs.recommended,
	...obsidianmd.configs.recommended,
	prettierConfig,
	{
		// 界面文案为中文并包含品牌/模型专有名词，不适用英文 sentence-case 规则
		rules: { 'obsidianmd/ui/sentence-case': 'off' }
	},
	{
		files: ['*.mjs', 'scripts/**/*.mjs'],
		languageOptions: { globals: { ...globals.node } },
		// 构建与校验脚本是 Node CLI，需要向终端输出结果
		rules: { 'obsidianmd/no-nodejs-modules': 'off', 'obsidianmd/rule-custom-message': 'off' }
	},
	{
		files: ['**/*.ts'],
		languageOptions: {
			globals: { ...globals.browser, ...globals.node },
			parserOptions: {
				projectService: true,
				tsconfigRootDir: import.meta.dirname
			}
		},
		rules: {
			'@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
			'@typescript-eslint/ban-ts-comment': 'off',
			'@typescript-eslint/no-explicit-any': 'warn',
			'@typescript-eslint/await-thenable': 'warn',
			'@typescript-eslint/no-floating-promises': 'warn',
			'@typescript-eslint/no-misused-promises': 'warn',
			'@typescript-eslint/no-unnecessary-type-assertion': 'warn',
			'@typescript-eslint/no-unsafe-argument': 'warn',
			'@typescript-eslint/no-unsafe-assignment': 'warn',
			'@typescript-eslint/no-unsafe-call': 'warn',
			'@typescript-eslint/no-unsafe-member-access': 'warn',
			'@typescript-eslint/no-unsafe-return': 'warn'
		}
	},
	{
		files: ['test/**/*.ts', 'scripts/**/*.mjs', 'esbuild.config.mjs'],
		rules: {
			'@typescript-eslint/no-unsafe-assignment': 'off',
			'@typescript-eslint/no-unsafe-member-access': 'off',
			'@typescript-eslint/no-unsafe-call': 'off',
			'@typescript-eslint/no-unsafe-argument': 'off',
			'@typescript-eslint/no-unsafe-return': 'off',
			'@typescript-eslint/no-explicit-any': 'off'
		}
	}
)
