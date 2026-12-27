<p align="center">
  <img src="assets/logo.svg" alt="JXG GPT Image Creator logo" width="92">
</p>

<h1 align="center">JXG GPT Image Creator</h1>

<p align="center"><strong>JXG · Juexinggu</strong> — an Obsidian plugin for GPT Image generation and editing.</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-2.0.10-8a817c?style=flat-square&labelColor=3f3b38" alt="Version 2.0.10">
  <img src="https://img.shields.io/badge/license-Apache--2.0-8a817c?style=flat-square&labelColor=3f3b38" alt="License Apache 2.0">
  <img src="https://img.shields.io/badge/Obsidian-%E2%89%A51.7.2-8a817c?style=flat-square&labelColor=3f3b38" alt="Obsidian 1.7.2 or later">
</p>

English · [Chinese (Simplified)](./README.zh-CN.md)

> Plugin ID: `jxgai-image-creator` · Version: 2.0.10

JXG GPT Image Creator covers the full workflow inside Obsidian: write a prompt, generate or edit an image, preview it, save it to your vault, and insert it into a note. It focuses on GPT Image only — no chat assistant and no other image providers. It works with the official OpenAI API and any OpenAI-compatible API relay, and your API Key stays in your local vault.

## Features

- **Dedicated GPT Image API configuration**: API Key (masked by default in settings), Base URL (official endpoint or any compatible relay), Model ID (any compatible model), output folder, default size, default quality, and request timeout.
- **Image generation**: supports Chinese and English prompts, shows size / quality / count options based on model capabilities, handles both Base64 and URL responses from the API, and saves every result to your vault automatically.
- **Image editing**: pick an existing image from your vault or upload a local image from your computer (PNG / JPG / WebP), describe the changes you want, and call the `/images/edits` endpoint. Local uploads are copied into your vault attachment folder automatically. If your relay does not support editing, the plugin shows a clear error instead of faking success.
- **Three entry points**:
  1. The ribbon icon (GPT Image creation) opens the dedicated sidebar panel.
  2. Three commands in the command palette (you can assign your own hotkeys).
  3. Select text in a Markdown note and run **Generate image from selected text** to fill the prompt automatically, generate the image, and insert it after the selection without overwriting your text.
- **Complete result panel**: status and elapsed time, image preview (click to enlarge), save to vault, insert into the current note, regenerate, and cancel an in-flight request.
- **Safe saving**: the output folder is created automatically; existing files are never overwritten (a numeric suffix is appended); when no folder is configured, the plugin follows Obsidian's attachment location setting; the file extension is chosen from the actual image format.
- **Clear error messages**: authentication failures, wrong URLs, unknown models, unsupported sizes or quality, rate limits, timeouts, malformed responses, Base64 decode errors, save failures, and unsupported editing all produce readable messages.
- **Native look and feel**: built on Obsidian theme variables, automatically adapting to light and dark themes.

## Interface preview

<p align="center">
  <img src="assets/screenshots/panel-edit.png" alt="JXG GPT Image Creator edit panel" width="680">
</p>

<p align="center">
  <sub><b>JXG GPT Image Creator</b> · Pick an image, describe the changes, and the result is saved to your vault automatically — ready to preview and insert into the current note.</sub>
</p>

## Installation

### Method 1: Community plugin directory (requires GitHub access)

1. Open **Settings → Community plugins → Browse**.
2. Search for **JXG GPT Image Creator** and click **Install**.
3. Enable the plugin in **Settings → Community plugins**.

### Method 2: One-click installer (recommended for regions without GitHub access)

No GitHub access is needed. The installer downloads files from the CNB mirror, verifies their SHA256, locates your vault, installs the plugin, and enables it.

- **Windows**: download [install-windows.bat](https://cnb.cool/dazhizn.ocg/jxgai-image-creator/-/releases/download/2.0.10/install-windows.bat), fully quit Obsidian, and double-click it to run (if Windows SmartScreen warns, click **More info → Run anyway**).
- **macOS**: download [jxg-installer-macos.zip](https://cnb.cool/dazhizn.ocg/jxgai-image-creator/-/releases/download/2.0.10/jxg-installer-macos.zip), extract it, and double-click `install-macos.command` (if prompted about an unverified developer, right-click → **Open**).

Follow the prompts, then launch Obsidian. If the plugin is not enabled automatically, go to **Settings → Community plugins**, turn off restricted mode, and enable **JXG GPT Image Creator**.

> The plugin itself works offline apart from the image API calls you configure; installing or updating it via the installer needs no proxy. Community market installation and in-app updates use GitHub. To update on a GitHub-blocked network, run the newer installer again — your plugin settings (`data.json`) are preserved. Desktop only; on iOS use the community market.

### Method 3: Manual installation

1. Download [jxgai-image-creator.zip from CNB](https://cnb.cool/dazhizn.ocg/jxgai-image-creator/-/releases/download/2.0.10/jxgai-image-creator.zip) or the `main.js`, `manifest.json`, and `styles.css` files from the [2.0.10 GitHub Release](https://github.com/dazhizn/jxgai-image-creator/releases/tag/2.0.10).
2. Put `main.js`, `manifest.json`, and `styles.css` into `<your vault>/.obsidian/plugins/jxgai-image-creator/`.
3. Restart or reload Obsidian, open **Settings → Community plugins**, and enable **JXG GPT Image Creator**.
4. The ribbon icon (GPT Image creation) appears in the left sidebar; you can also search for **JXG GPT Image Creator** in the command palette.

> Note: `assets/logo.svg` is the brand logo in the repository. The runtime icon is bundled into `main.js`, so you do not need to copy it.

### Build from source

```bash
npm install
npm run build      # type-check and build main.js
```

## Quick start

1. Open **Settings → JXG GPT Image Creator**.
2. Fill in:
   - **API Key**: your OpenAI or relay key (hidden by default; click the eye icon to reveal it).
   - **API Base URL**: for example `https://api.openai.com/v1` or `https://your-relay.example.com/v1`.
   - **Model ID**: defaults to `gpt-image-2.5-flare`; you can enter any model your relay supports, such as `gpt-image-2.6`, `gpt-image-2.5-sunburst`, or `gpt-image-2`. After configuring the API Key and Base URL, click **Refresh model list** to load available models from `GET /models` and pick one from the dropdown.
3. Open the sidebar with the ribbon icon or the command **Open image creator panel**.
4. Enter a prompt, choose size and quality (count only appears when the model supports it), and click **Generate image** (or press `Ctrl`/`Cmd + Enter`).
5. The image is saved to your vault automatically. Preview it, open it, insert it into the current note, or regenerate it from the result panel.

## API configuration

### Base URL rules

The plugin normalizes the address you enter and never duplicates `/v1`:

| What you enter | Actual request URL |
| --- | --- |
| `https://api.openai.com/v1` | `https://api.openai.com/v1/images/generations` |
| `https://api.openai.com` | `https://api.openai.com/v1/images/generations` |
| `https://relay.example.com/v1/images/generations` | Normalized back to the root; editing uses `https://relay.example.com/v1/images/edits` |
| `https://relay.example.com/openai` | `https://relay.example.com/openai/v1/images/generations` |

The settings page shows the resolved request URL under the Base URL field as you type.

### Models and parameters

The plugin infers the supported parameters from the model ID and never sends parameters the model does not support:

| Model | Sizes | Quality | Count `n` |
| --- | --- | --- | --- |
| `gpt-image-2.5-*` / `gpt-image-2.6-*` | Auto, 1024×1024, 1536×1024, 1024×1536, 2048×2048, 2560×1440, 3840×2160 | Auto / Low / Medium / High / Ultra / Extreme | 1–10 (UI offers 1–4) |
| `gpt-image-2` | Auto, 1024×1024, 1536×1024, 1024×1536, 2048×2048, 2560×1440 | Auto / Low / Medium / High | 1–10 (UI offers 1–4) |
| `gpt-image-1.5` / `gpt-image-1` / `chatgpt-image-latest` | Auto, 1024×1024, 1536×1024, 1024×1536 | Auto / Low / Medium / High | 1–10 (UI offers 1–4) |
| Any other custom model ID | Auto, 1024×1024, 1536×1024, 1024×1536 | Auto / Low / Medium / High | `n` is not sent (single image) |

- **Auto** size and quality are omitted from the request body so the server picks its defaults; `n` is omitted when it equals 1.
- Parameters not exposed in the UI (such as `response_format`, `background`, `output_format`) are not sent, reducing the chance that a relay rejects the request for unknown parameters.
- Model names change over time: legacy models such as `gpt-image-1` and `gpt-image-1.5` still work on some relays, and newer model names can always be typed manually in settings or via **Custom model…** in the sidebar.

### Custom models and relay model list

- The **Model ID** field accepts any text and offers preset suggestions via a datalist.
- In the sidebar model dropdown, choosing **Custom model…** lets you type a model ID directly; press Enter or blur the field to apply it.
- **Refresh model list** calls `GET {Base URL}/v1/models` with Bearer authentication, caches the models available to your API Key, and fills both the settings dropdown and the sidebar dropdown (image models are sorted first and labeled). The result is cached locally, so you can pick a model directly next time.
- Some relays do not implement `/models` or return 403 or an empty list. In that case the plugin shows a message, and manual entry keeps working. The cached list contains model names only; size, quality, and count limits still depend on your relay's documentation.

## Three ways to use the plugin

### 1. Sidebar panel

- **Header**: plugin name, current model, and API configuration status (click it to jump to the plugin settings when the API is not configured yet).
- **Mode**: **Generate image** / **Edit image**.
- **Prompt area**: multi-line input, character count, **Clear prompt**, and `Ctrl/⌘ + Enter` to generate.
- **Parameters**: model, image size, image quality, and image count (only shown when the model supports it).
- **Actions**: generate / edit, cancel while a request is running, and clear content.
- **Result area**: status and elapsed time, image preview (click to view full size), save image, insert into the current note, and regenerate.

### 2. Command palette

| Command | Description |
| --- | --- |
| Open image creator panel | Opens or focuses the sidebar |
| Generate image from selected text | Uses the selected text as the prompt and fills the sidebar; after you confirm, the generated image link is inserted after the original selection |
| Edit current image | Opens the sidebar in Edit mode with the current image or selected image link preloaded |

- The plugin interface is currently in Simplified Chinese; command names above are translated for readability. All commands can be bound to custom hotkeys in **Settings → Hotkeys**.
- If no Markdown note is open, no text is selected, or no image link is selected, the plugin shows a clear message.

Images recognized by **Edit current image**: the currently open image file; a selected image link such as `![[image.png]]`, `[[image.png]]`, or `![alt](assets/image.png)`; or the image link on the line where the cursor sits.

### 3. Generate directly from a note

1. Select a paragraph in a Markdown note.
2. Run **Generate image from selected text**.
3. The sidebar opens with the prompt filled in; adjust it if needed.
4. Click **Generate image**.
5. The image is saved to your vault, and `![[path|width]]` is inserted after the original selection (the selected text is never overwritten).

## Image saving and asset management

- **Output folder**: set **Image output folder** to a path relative to the vault root, such as `assets/gpt-image`. Leave it empty to use Obsidian's attachment location setting.
- **Automatic folder creation**: missing folders are created level by level.
- **Naming**: `jxgai-YYYYMMDD-HHmmss.png`; when generating multiple images at once, files are named `jxgai-YYYYMMDD-HHmmss-1.png`, `-2.png`, and so on.
- **No overwriting**: if a file with the same name already exists in a custom folder, a `-2`, `-3`, … suffix is appended.
- **Format detection**: the extension is determined from the actual response bytes (PNG / JPEG / WebP / GIF), not from request parameters.
- **Embed format**: native Obsidian wiki embed `![[path|width]]`; the display width is configurable (Original / 320 / 480 / 640 / 800).
- **No temporary URLs**: when the API returns a URL, the plugin downloads the image immediately and stores it in the vault; temporary links are never used as the final result.

## Troubleshooting

| Message | Likely cause and fix |
| --- | --- |
| API Key not configured | Enter your API Key in the plugin settings |
| API authentication failed (HTTP 401) | Wrong or expired key, or the relay requires a dedicated token |
| API access denied (HTTP 403) | The key lacks access to the model, or the account is not verified |
| Endpoint not found (HTTP 404) | Wrong Base URL, or the relay does not implement the endpoint |
| Invalid model name or model unsupported by this API | Check that the Model ID matches the relay's model list |
| The current model does not support the selected size / quality | Choose Auto or a supported option in the parameter area |
| Too many requests or insufficient quota (HTTP 429) | Retry later and check your balance and rate limits |
| Request timed out | Check your network, or increase **Request timeout** in settings (60–600 seconds) |
| Network connection failed | Check your network, proxy, and Base URL |
| Invalid API response format | The Base URL may point to a non-OpenAI-compatible endpoint or a web page |
| No image data in the response | The relay did not return `data[].b64_json` or `url` in the OpenAI Images format |
| Failed to decode image data | The Base64 payload is invalid or not an image (possibly truncated by the relay) |
| The relay or model does not support the image edit endpoint | The relay does not implement `/images/edits`; use a model or relay that supports editing — generation still works |
| Failed to save the image | Check that the output folder is valid and the vault is writable |
| No selected text / no image selected | Select text or an image link in a note first, as prompted |

The UI shows readable messages; the raw API error is appended in smaller text after **API response: …** — no stack traces are shown.

## Development and build

```bash
npm install         # Install dependencies
npm run typecheck   # TypeScript type check (tsc --noEmit)
npm run lint        # ESLint with eslint-plugin-obsidianmd rules
npm test            # Vitest unit tests (123 tests)
npm run build       # Type check + production build, outputs main.js
npm run verify      # Distribution self-check (manifest / main.js / styles.css / icon / license)
npm run dev         # Watch mode for development
```

### Project structure

```
JxgAI_ImageCreator/
├── manifest.json           # Plugin manifest (id / name / author / version / minAppVersion)
├── versions.json           # Version to minimum Obsidian version mapping
├── main.js                 # Build output (installable)
├── styles.css              # Styles (installable; uses Obsidian theme variables)
├── assets/logo.svg         # Brand logo
├── src/
│   ├── main.ts             # Plugin entry: view, ribbon, commands, settings
│   ├── settings.ts         # Settings structure, defaults, and validation
│   ├── api/
│   │   ├── gptImageClient.ts  # Generate / edit requests, timeout, URL download, response handling
│   │   ├── multipart.ts       # multipart/form-data builder
│   │   └── response.ts        # Response JSON parsing
│   ├── core/
│   │   ├── errors.ts       # Error mapping
│   │   ├── models.ts       # Model capability table and parameter trimming
│   │   ├── url.ts          # Base URL normalization and endpoint building
│   │   ├── base64.ts       # Base64 decoding and image format detection
│   │   └── notes.ts        # Image link generation and parsing
│   ├── storage/imageStore.ts  # Folder creation, collision-free naming, vault writes
│   └── ui/
│       ├── view.ts             # Sidebar view
│       ├── settingTab.ts       # Settings tab (declarative API on 1.13+, display() fallback on 1.7.2–1.12)
│       ├── imagePickerModal.ts # Vault image picker modal
│       ├── previewModal.ts     # Full-size image preview modal
│       └── icon.ts             # Plugin icon
├── test/                   # Vitest unit tests (obsidian / requestUrl mocked)
├── scripts/verify-dist.mjs # Distribution self-check
├── LICENSE                 # Apache License 2.0
├── NOTICE                  # Third-party license notice (MIT part)
├── README.md               # English documentation (this file)
└── README.zh-CN.md         # Chinese documentation
```

### Technical notes

- No runtime dependency on axios or the OpenAI SDK. All requests use Obsidian's built-in `requestUrl`:
  - bypasses browser CORS restrictions, which helps with API relays;
  - does not send `X-Stainless-*` headers (some relays reject requests that include them);
  - works on desktop and mobile (`isDesktopOnly: false`).
- Uses only stable Obsidian APIs (`Plugin`, `ItemView`, `Modal`, `PluginSettingTab`, `Setting`, `addCommand`, `addRibbonIcon`, `requestUrl`, `normalizePath`, `addIcon`, `setIcon`), with a minimum app version of 1.7.2. On Obsidian 1.13+ the settings tab also implements `getSettingDefinitions()` so settings appear in settings search.

## Testing

- **Unit tests (123 tests)**: Base URL normalization, model parameter trimming, Base64 decoding and format detection, error mapping, generate / edit request construction, URL image download, timeout and network errors, multipart encoding, output folder and collision-free naming logic, image link parsing, settings validation, and `/models` parsing and refresh.
- **Static checks**: `tsc --noEmit`, `eslint .` (0 errors), `npm run build`, and `node scripts/verify-dist.mjs` all pass.
- **Obsidian local acceptance test**: the built artifact was installed into a separate Obsidian test vault and exercised against a local mock API that returns real PNG bytes (no real API calls), covering the sidebar, commands, settings persistence, generation and saving, editing, note insertion, and error paths.

> Note: automated tests use mocked responses. They do not prove that every third-party relay behaves identically.

## Privacy

- Your API Key, Base URL, model, and output preferences are stored only in the plugin data file inside your vault (`<vault>/.obsidian/plugins/jxgai-image-creator/data.json`). Nothing is uploaded to any third-party server controlled by the plugin author.
- The plugin sends network requests only to the API Base URL you configure (and to the image URLs returned by that API) for generating, editing, and downloading images. It has no telemetry, analytics, accounts, or remote code loading.

## Disclaimer

- This is an independent third-party Obsidian plugin. It is not affiliated with, endorsed by, or sponsored by OpenAI or Obsidian.
- The names "GPT", "GPT Image", "OpenAI", and "Obsidian" are used only to describe the compatible API capabilities and the host application; all trademarks belong to their respective owners.
- The plugin only sends requests to the API endpoint you configure (and image URLs returned by that API); your API Key and generated content stay in your local vault. See [Privacy](#privacy) above.

## License

- This project is licensed under the **Apache License 2.0**. See [LICENSE](./LICENSE) for the full text and [NOTICE](./NOTICE) for third-party copyright notices.
