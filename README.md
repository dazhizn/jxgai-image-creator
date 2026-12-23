# JXG GPT Image Creator

> 基于 Obsidian 的 GPT Image 图片生成与编辑插件 · 插件 ID：`jxgai-image-creator` · 版本：2.0.8

在 Obsidian 里完成「写提示词 → 生成 / 编辑图片 → 预览 → 保存到知识库 → 插入笔记」的完整流程。
只聚焦 GPT Image，不包含聊天助手或其他图片平台；支持自定义 API 中转站，API Key 只保存在你本机的 Vault 中。

---

## English

**JXG GPT Image Creator** is an Obsidian plugin focused on GPT Image generation and editing. It works with the official OpenAI API and any OpenAI-compatible API relay.

### Features

- Generate images from prompts and edit existing images (PNG / JPG / WebP) through `/images/generations` and `/images/edits`.
- Three entry points: a dedicated sidebar panel, command palette commands, and generation from selected text in a note.
- Results are saved to your vault automatically, can be previewed, and can be inserted into the current note as a native embed.
- Configurable API Key, Base URL, model ID, output folder, default size and quality, display width, and request timeout.
- Uses Obsidian theme variables for light and dark themes.

### Installation

1. Open **Settings → Community plugins → Browse**, search for **JXG GPT Image Creator**, and install it.
2. For a manual installation, copy `main.js`, `manifest.json`, and `styles.css` into `<vault>/.obsidian/plugins/jxgai-image-creator/`, then enable the plugin in **Settings → Community plugins**.

### Usage

1. Open **Settings → JXG GPT Image Creator** and enter your API Key, Base URL, and model ID. Use **Refresh model list** to fetch available models from the configured endpoint.
2. Open the sidebar with the ribbon icon or the command **Open image creator panel**.
3. In the Generate tab, enter a prompt and click **Generate image** (or press `Ctrl`/`Cmd + Enter`). The image is saved to your vault automatically; preview it and insert it into the current note.
4. In the Edit tab, select an image from your vault, describe the changes you want, and generate. Select an image in a note and run **Edit current image** to start from that image.

### Privacy and network

- The plugin sends requests only to the API endpoint you configure.
- Your API Key and settings are stored locally in `<vault>/.obsidian/plugins/jxgai-image-creator/data.json`.
- These requests are the plugin's only network activity; it has no telemetry, analytics, accounts, or remote code loading.

### License

Apache License 2.0. See [LICENSE](./LICENSE) and [NOTICE](./NOTICE) for details.

---

## 功能特性

- **专属 GPT Image API 配置**：API Key（界面默认掩码）、Base URL（可填官方或任意中转站）、Model ID（可自定义任意兼容模型）、保存目录、默认尺寸、默认质量、超时时间。
- **图片生成**：支持中文 / 英文提示词，按模型能力显示尺寸、质量、数量选项；自动识别接口返回的 Base64 与 URL 图片，自动下载并保存到 Vault。
- **图片编辑**：从 Vault 中选择已有图片（PNG / JPG / WebP），输入修改要求，调用 `/images/edits` 接口；中转站不支持编辑时给出明确中文提示，不伪造成功。
- **三种入口**
  1. 左侧 Ribbon 图标「GPT Image 创作」→ 打开独立侧边栏；
  2. 命令面板三条命令（可自行绑定快捷键）；
  3. 在 Markdown 笔记中选中文字 →「根据选中文字生成图片」→ 自动填入提示词、生成后自动插入图片链接，不覆盖原文。
- **结果区完整交互**：生成状态与耗时、图片预览（点击看大图）、保存到 Vault、插入当前笔记、重新生成、取消请求。
- **安全保存**：自定义保存目录自动创建；同名文件不覆盖、自动追加序号；未设置目录时遵循 Obsidian 附件保存位置；按真实图片格式决定扩展名。
- **中文错误提示**：鉴权失败、地址错误、模型不存在、尺寸 / 质量不支持、限流、超时、返回格式异常、Base64 解码失败、保存失败、编辑不支持等均有易懂提示。
- **界面**：遵循 Obsidian 原生风格与主题变量，自动适配深色 / 浅色主题。

---

## 界面预览

<p align="center">
  <img src="assets/screenshots/panel-edit.png" alt="JXG GPT Image Creator 编辑图片面板" width="680">
</p>

<p align="center">
  <sub><b>JXG GPT Image Creator</b> · 选择图片并填写修改要求，结果自动保存至知识库，可预览并插入当前笔记</sub>
</p>

---

## 安装

### 方式一：手动安装（推荐，无需构建）

1. 找到本仓库根目录下的 `main.js`、`styles.css`、`manifest.json` 三个文件（已构建完成）。
2. 在你的 Vault 中创建目录：

   ```
   <你的Vault>/.obsidian/plugins/jxgai-image-creator/
   ```

3. 把 `main.js`、`styles.css`、`manifest.json` 复制到该目录。
4. 重启或重新加载 Obsidian → 打开 **设置 → 第三方插件** → 关闭安全模式（如尚未关闭）→ 找到 **JXG GPT Image Creator** 并启用。
5. 左侧 Ribbon 出现新图标「GPT Image 创作」，或在命令面板搜索「JXG GPT Image Creator」。

> 提示：`assets/logo.svg` 是仓库中的品牌 Logo，运行时图标已内置于 `main.js`，安装时无需复制。

### 方式二：从源码构建

```bash
npm install
npm run build      # 生成 main.js（含 TypeScript 类型检查）
```

---

## 快速上手

1. 打开 **设置 → JXG GPT Image Creator**。
2. 填写：
   - **API Key**：你的 OpenAI 或中转站密钥（输入框默认隐藏，点击眼睛图标可查看）。
   - **API Base URL**：例如 `https://api.openai.com/v1` 或 `https://你的中转站域名/v1`。
   - **Model ID**：默认 `gpt-image-2.5-flare`，可改为中转站支持的任意模型，例如 `gpt-image-2.6`、`gpt-image-2.5-sunburst`、`gpt-image-2` 等；配置好 Key 与 Base URL 后，可点击 **刷新模型列表** 从当前 API 的 `/models` 接口拉取可选模型并直接在下拉中选择。
3. 点击左侧 Ribbon「GPT Image 创作」打开侧边栏。
4. 输入提示词 → 选择尺寸 / 质量（数量仅在模型支持时显示）→ 点击 **生成图片**。
5. 生成完成后图片自动保存到 Vault，可在结果区预览、打开、**插入当前笔记** 或 **重新生成**。

---

## API 配置说明

### Base URL 规则

插件会自动整理你填写的地址，**不会重复拼接 `/v1`**：

| 你填写的 Base URL | 实际请求地址 |
| --- | --- |
| `https://api.openai.com/v1` | `https://api.openai.com/v1/images/generations` |
| `https://api.openai.com` | `https://api.openai.com/v1/images/generations` |
| `https://relay.example.com/v1/images/generations` | 自动还原为根地址，编辑接口为 `https://relay.example.com/v1/images/edits` |
| `https://relay.example.com/openai` | `https://relay.example.com/openai/v1/images/generations` |

设置页在 Base URL 输入框下方实时显示「实际请求地址」，便于核对。

### 模型与参数

插件按模型 ID 推断可提交的参数，**不支持的参数不会强行提交**：

| 模型 | 尺寸 | 质量 | 数量 `n` |
| --- | --- | --- | --- |
| `gpt-image-2.5-*` / `gpt-image-2.6-*` | 自动、1024×1024、1536×1024、1024×1536、2048×2048、2560×1440、3840×2160 | 自动 / 低 / 中 / 高 / 超高 / 极致 | 1–10（界面提供 1–4） |
| `gpt-image-2` | 自动、1024×1024、1536×1024、1024×1536、2048×2048、2560×1440 | 自动 / 低 / 中 / 高 | 1–10（界面提供 1–4） |
| `gpt-image-1.5` / `gpt-image-1` / `chatgpt-image-latest` | 自动、1024×1024、1536×1024、1024×1536 | 自动 / 低 / 中 / 高 | 1–10（界面提供 1–4） |
| 自定义其他模型 ID | 自动、1024×1024、1536×1024、1024×1536 | 自动 / 低 / 中 / 高 | 不提交 `n`（按单张处理） |

- 「自动」的尺寸与质量不会提交到请求体，交由服务端默认处理；`n = 1` 时不提交 `n`。
- 不提交 `response_format`、`background`、`output_format` 等界面未提供的参数，减少中转站因「未知参数」拒绝请求的概率。
- 模型名称会随官方迭代变化：`gpt-image-1`、`gpt-image-1.5` 等旧模型在部分旧中转站仍可用；新模型名可直接在设置或侧边栏「自定义模型…」中填写，不限于内置列表。

### 自定义模型与中转站模型列表

- 设置页 **Model ID** 输入框支持任意文本，并附带预设建议（datalist）。
- 侧边栏模型下拉选择「自定义模型…」后可直接输入模型 ID，回车或失焦生效。
- **刷新模型列表**：设置页「中转站模型列表」点击「刷新模型列表」后，插件请求 `GET {Base URL}/v1/models`（Bearer 鉴权，地址与生图请求相同），把当前 API Key 可用的模型写入本地缓存，并填入设置页与侧边栏的模型下拉框（图片类模型优先排序并标注）；之后打开设置或侧边栏可直接选择。
- 个别中转站不提供 `/models` 接口或返回 403/空列表时，会显示中文提示，原有手动填写方式不受影响；模型列表只包含模型名称，不包含该中转站的参数限制（尺寸/质量/数量仍需按中转站文档选择）。

---

## 三种使用方式

### 1. 左侧侧边栏

- 顶部：插件名称、当前模型、API 配置状态（未配置时点击可直接跳到本插件设置）。
- 模式：**生成图片** / **编辑图片**。
- 提示词区：多行输入、字数统计、「清空提示词」、`Ctrl/⌘ + Enter` 快捷生成。
- 参数区：模型、图片尺寸、图片质量、图片数量（仅模型支持时显示）。
- 操作区：生成 / 编辑图片、取消（请求进行中）、清空内容。
- 结果区：状态与耗时、图片预览（点击查看大图）、保存图片、插入当前笔记、重新生成。

### 2. 命令面板

| 命令 | 说明 |
| --- | --- |
| 打开图片创作面板 | 打开或聚焦侧边栏 |
| 根据选中文字生成图片 | 读取笔记选中文字作为提示词，填入侧边栏；你确认生成后自动把图片链接插入到原文选区之后 |
| 编辑当前图片 | 打开侧边栏并进入「编辑图片」模式，自动带入当前图片或选中的图片链接 |

- 命令均可在 **设置 → 快捷键** 中自行绑定。
- 未打开 Markdown 笔记、未选中文字、未选中图片链接时均会给出明确中文提示。

**「编辑当前图片」识别的图片**：当前打开的是图片文件；或在笔记中选中了 `![[图片.png]]`、`[[图片.png]]`、`![alt](assets/图片.png)` 等图片链接；或把光标放在包含图片链接的行上。

### 3. 笔记内直接生成

1. 在 Markdown 笔记中选中一段文字；
2. 执行「根据选中文字生成图片」；
3. 侧边栏打开并自动填入提示词，可继续修改；
4. 点击「生成图片」；
5. 生成成功后图片保存到 Vault，并自动把 `![[图片路径|宽度]]` 插入到原选区之后（**不会覆盖选中的原文**）。

---

## 图片保存与素材管理

- **保存目录**：设置项「图片保存目录」填写相对 Vault 根目录的路径（如 `assets/gpt-image`）。留空时使用 Obsidian 的「附件默认保存位置」设置。
- **自动建目录**：目录不存在时逐级创建。
- **命名规则**：`jxgai-YYYYMMDD-HHmmss.png`；一次生成多张时为 `jxgai-YYYYMMDD-HHmmss-1.png`、`-2.png`……
- **不覆盖同名文件**：自定义目录内若已存在同名文件，自动追加 `-2`、`-3`……
- **格式识别**：按接口实际返回的文件头识别 PNG / JPEG / WebP / GIF 并决定扩展名，不依赖请求参数。
- **图片插入格式**：Obsidian 原生 Wiki 嵌入 `![[路径|显示宽度]]`；显示宽度可在设置中选择（原始宽度 / 320 / 480 / 640 / 800）。
- **不会只保存临时 URL**：接口返回 URL 时，插件会立即下载图片并写入 Vault；临时链接不作为最终结果。

---

## 常见错误与排查

| 提示 | 常见原因与处理 |
| --- | --- |
| 尚未配置 API Key | 到插件设置填写 API Key |
| API 鉴权失败（HTTP 401） | Key 错误 / 过期 / 中转站要求专用令牌 |
| API 拒绝访问（HTTP 403） | 当前 Key 无该模型权限，或账户未完成验证 |
| 接口地址不存在（HTTP 404） | Base URL 写错，或中转站不支持该接口 |
| 模型名称错误或当前 API 不支持该模型 | 检查 Model ID 是否与中转站模型列表一致 |
| 当前模型不支持所选图片尺寸 / 质量 | 在参数区改为「自动」或更换支持的档位 |
| 请求过于频繁或账户额度不足（HTTP 429） | 稍后重试，检查余额与限流 |
| 请求超时 | 检查网络，或在设置中调大「请求超时」（60–600 秒） |
| 网络连接失败 | 检查网络、代理与 Base URL |
| API 返回格式异常 | Base URL 可能指向了非 OpenAI 兼容接口或中转站返回了网页 |
| 返回中没有图片数据 | 中转站未按 OpenAI Images 格式返回 `data[].b64_json` / `url` |
| 图片数据解码失败 | 返回的 Base64 无效或不是图片（可能被中转站截断） |
| 当前中转站或模型不支持图片编辑接口 | 该中转站未实现 `/images/edits`，换用支持编辑的模型 / 中转站；生成功能仍可用 |
| 图片保存失败 | 检查保存目录是否合法、Vault 是否有写入权限 |
| 未选中文字 / 未选择图片 | 按提示先在笔记中选中文字或图片链接 |

界面只显示中文说明，底层接口原始信息以较小的「接口返回：…」文字附在下面，不展示堆栈。

---

## 开发与构建

```bash
npm install         # 安装依赖
npm run typecheck   # TypeScript 类型检查（tsc --noEmit）
npm run lint        # ESLint（含 eslint-plugin-obsidianmd 规则）
npm test            # Vitest 单元测试（112 项）
npm run build       # 类型检查 + 生产构建，输出 main.js
npm run verify      # 交付物自检（manifest / main.js / styles.css / 图标 / 许可）
npm run dev         # 监听模式（开发用）
```

### 项目结构

```
JxgAI_ImageCreator/
├── manifest.json           # 插件清单（id / name / author / version / minAppVersion）
├── versions.json           # 版本与最低 Obsidian 版本对应表
├── main.js                 # 构建产物（可安装）
├── styles.css              # 样式（可安装，使用 Obsidian 主题变量）
├── assets/logo.svg         # 品牌 Logo
├── src/
│   ├── main.ts             # 插件入口：视图、Ribbon、命令、设置
│   ├── settings.ts         # 设置结构、默认值与校验
│   ├── api/
│   │   ├── gptImageClient.ts  # 生成 / 编辑请求、超时、URL 下载、响应处理
│   │   ├── multipart.ts       # multipart/form-data 构造
│   │   └── response.ts        # 响应 JSON 解析
│   ├── core/
│   │   ├── errors.ts       # 中文错误映射
│   │   ├── models.ts       # 模型能力表与参数裁剪
│   │   ├── url.ts          # Base URL 归一化 / 端点拼接
│   │   ├── base64.ts       # Base64 解码与图片格式识别
│   │   └── notes.ts        # 图片链接生成与解析
│   ├── storage/imageStore.ts  # 目录创建、防重名、写入 Vault
│   └── ui/
│       ├── view.ts             # 侧边栏视图
│       ├── settingTab.ts       # 设置页面
│       ├── imagePickerModal.ts # Vault 图片选择弹窗
│       ├── previewModal.ts     # 大图预览弹窗
│       └── icon.ts             # 插件图标
├── test/                   # Vitest 单元测试（mock obsidian / requestUrl）
├── scripts/verify-dist.mjs # 交付物自检
├── LICENSE                 # Apache License 2.0
├── NOTICE                  # 第三方版权声明（MIT 部分）
└── README.md
```

### 技术选择

- 运行时**不依赖** axios / openai SDK，统一使用 Obsidian 内置 `requestUrl`：
  - 绕过浏览器 CORS 限制，兼容中转站；
  - 不发送 `X-Stainless-*` 请求头（部分中转站会因此拒绝请求）；
  - 桌面端与移动端均可用（`isDesktopOnly: false`）。
- 仅使用 Obsidian 经典稳定 API（`Plugin`、`ItemView`、`Modal`、`PluginSettingTab`、`Setting`、`addCommand`、`addRibbonIcon`、`requestUrl`、`normalizePath`、`addIcon`、`setIcon`），最低支持 Obsidian 1.7.2。

---

## 测试说明

### 已执行的自动化测试（模拟 API，不产生真实费用）

- **单元测试（123 项）**：覆盖 Base URL 归一化、模型参数裁剪、Base64 解码与格式识别、错误映射（含「尺寸不支持但文案提到 model」不误判）、生成 / 编辑请求构造、URL 图片下载、超时与网络异常、multipart 编码、保存目录与防重名逻辑、笔记图片链接解析、设置校验、`/models` 模型列表解析与刷新。
- **构建与静态检查**：`tsc --noEmit`、`eslint .`（0 error）、`npm run build`、`node scripts/verify-dist.mjs` 全部通过。
- **Obsidian 本地模拟验收（57 项检查全部通过）**：构建产物安装到独立的 Obsidian 1.15.1 测试 Vault，配合本地 Mock API（`e2e/mock-server.mjs`，返回真实 PNG，不调用真实接口）实际验证：
  - 侧边栏入口与布局（品牌、模型/API 徽标、生成/编辑页签、提示词计数与清空、参数区按模型能力显隐、空提示词校验）；
  - 命令面板三条中文命令与 Ribbon 图标；
  - 设置页（品牌、API Key 掩码与眼睛切换、Base URL 实时提示且不重复拼接 `/v1`、自定义 Model ID 保存、深浅色主题、配置持久化到 `data.json`）；
  - 生成与保存（自动建目录、`jxgai-YYYYMMDD-HHmmss.png`、PNG 魔数校验、`n=2` 多图、防重名不覆盖、URL 返回自动下载、仅提交支持的参数）；
  - 编辑（图片选择弹窗、multipart 请求、保存与预览、GIF 等格式明确拒绝）；
  - 插入笔记与自动插入（Obsidian 嵌入链接带显示宽度、不覆盖原文、点击侧边栏后仍能定位最近笔记、无 Markdown 笔记时中文提示）；
  - 命令上下文（无选区/无图片提示、选中文字生成后自动插入到选区之后、当前图片编辑）；
  - 错误提示（401 鉴权失败、未配置 Key、尺寸不支持、Base64 解码失败、请求取消）。
  - E2E 脚本与测试产物位于工作区根目录 `e2e/`、`obsidian-test-vault/`、`.obsidian-test-profile/`，**不属于插件安装文件**，交付的插件本体仅为 `JxgAI_ImageCreator/` 目录。

> 说明：本次交付环境中**没有提供真实 API Key**，因此未执行真实 GPT Image 接口调用。上述测试全部为模拟响应测试，不代表真实中转站一定兼容。

### 真实 API 验收步骤（拿到 API Key 后执行）

1. 在设置页填写真实 API Key 与 Base URL，Model ID 先使用中转站文档给出的准确模型名。
2. 观察 Base URL 下方「实际请求地址」是否为 `…/v1/images/generations`。
3. 侧边栏输入「一只橘猫，水彩风格」→ 尺寸选「自动」→ 点击「生成图片」。
4. 预期：显示耗时与成功状态；结果区出现预览图；Vault 保存目录出现 `jxgai-*.png`；点击「插入当前笔记」生成 `![[…]]` 并可正常渲染。
5. 切到「编辑图片」→ 选择一张 PNG/JPG/WebP → 输入修改要求 → 点击「编辑图片」。若中转站返回 404/400 不支持编辑，应看到「当前中转站或模型不支持图片编辑接口」而非假成功。
6. 在笔记中选中一段文字 → 命令面板执行「根据选中文字生成图片」→ 点击生成 → 预期原文保留、图片链接插入到选区之后。
7. 异常路径（可选）：把 API Key 改错应提示「API 鉴权失败（HTTP 401）」；把 Base URL 改为错误域名应提示「接口地址不存在」或「网络连接失败」。

---

## 隐私说明

- API Key、Base URL、模型与保存设置仅保存在当前 Vault 的插件数据文件中，不会上传到任何第三方服务器。
- 插件只会向你配置的 API Base URL（以及接口返回的图片 URL）发起网络请求，用于生成、编辑与下载图片。

---

## 免责声明

- 本项目为独立开发的第三方 Obsidian 插件，与 OpenAI、Obsidian 官方**无任何关联、合作或背书关系**。
- 插件中的 “GPT Image”“GPT” 仅用于说明所调用的图像生成 / 编辑 API 能力；“OpenAI”“GPT”“Obsidian” 等名称与标识归其各自权利人所有。
- 插件运行时只向你自行配置的 API 地址（以及接口返回的图片 URL）发起请求；API Key 与生成内容仅保存在你本地的 Vault 中，详见上方 [隐私说明](#隐私说明)。

*Disclaimer: This is an independent third-party plugin, not affiliated with, endorsed by, or sponsored by OpenAI or Obsidian. "GPT", "GPT Image", "OpenAI" and "Obsidian" are trademarks of their respective owners.*

---

## 许可证

- 本项目采用 **Apache License 2.0**，完整许可文本见 [LICENSE](./LICENSE)；第三方版权声明见 [NOTICE](./NOTICE)。
