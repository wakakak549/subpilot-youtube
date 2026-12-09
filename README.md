# SubPilot

**YouTube bilingual subtitle translation optimized for PLaMo 3 Translate, with support for your own AI API or a local LM Studio model.**

English | [简体中文](README.zh-CN.md)

SubPilot is a Chrome Manifest V3 extension that translates existing YouTube captions and displays them in sync with playback. Bring your own API endpoint, key, and model; no SubPilot account or backend is required.

Current version: **0.1.16**. The settings and popup are currently in Simplified Chinese. The default translation language is Simplified Chinese and can be changed in settings.

## Features

- Bilingual, translation-only, and original-only display, with adjustable font sizes and fullscreen support.
- OpenAI Chat Completions-compatible APIs, including local LM Studio servers.
- Ordinary mode supports up to **100 subtitle segments per request**, with a configurable **15–600 second** look-ahead window.
- Context mode is enabled by default with **16-segment** batches, adjustable from **1 to 256** with a range slider or custom number field. It starts the next batch when half of the current playable queue remains, and displays each subtitle on its original timestamp.
- Local translation cache, bounded retries, cancellation on video changes, and native-caption fallback on errors.
- Native PLaMo 3 Translate requests and output checks catch missing IDs, overly long translations, and echoed instructions.
- Simplified and Traditional Chinese caption tracks stay as native YouTube subtitles and never call the translation API.
- API keys stored in local extension storage; access to your API host is requested when you configure it.

## Install

Requires desktop **Chrome 116+** and a YouTube video with existing captions.

1. Download this repository using **Code → Download ZIP**, then extract it, or clone it:

   ```sh
   git clone https://github.com/wakakak549/subpilot-youtube.git
   ```

2. Open `chrome://extensions/` and enable **Developer mode**.
3. Choose **Load unpacked** and select the repository's **`extension/`** folder.
4. Open SubPilot from Chrome's extension menu, then click the gear button to open settings.
5. Enter your API base URL, key, and exact model ID. Click **保存配置** (Save), grant access to the API host, then click **测试连接** (Test connection).
6. Open a captioned YouTube video and enable its captions. Refresh YouTube tabs that were open before installation.

The checked-in `extension/` folder is ready to load. **Node.js is only needed for development.**

To update an unpacked installation, replace or pull the files, reload SubPilot on `chrome://extensions/`, then refresh YouTube. Version 0.1.16 keeps API settings and uses a distinct native PLaMo request/cache identity so earlier generic JSON results are not reused.

## Configure your API

SubPilot sends requests to **`/chat/completions`** under the base URL. Responses API-only services are not supported. Use a model ID actually served by your provider.

SubPilot recommends the **GGUF version of PLaMo 3 Translate**. The code retains Hy-MT2 support for backward compatibility.

| Setting | Default / behavior |
| --- | --- |
| API base URL | `https://api.openai.com/v1` |
| Model | Your provider's exact model ID |
| API format | Automatic; loopback URLs use compatibility mode |
| Target language | Simplified Chinese; editable |
| Strict JSON output | Enabled by default. Automatically disabled for PLaMo 3 Translate. Turn it off if your service lacks JSON Schema support. |
| Reasoning effort | Low by default. Omitted for PLaMo 3 Translate. Choose Auto if your service rejects this parameter. |
| Request timeout | 120 seconds; configurable from 15 to 300 |
| Ordinary batch size | 6 segments; configurable from 1 to 100 |
| Ordinary look-ahead | 45 seconds; configurable from 15 to 600 |
| Title and caption context | Enabled; 16-segment batches by default, adjustable from 1–256, refill at half the remaining queue, video title and up to 3 captions before and after each batch |

For a remote third-party compatible endpoint, choose **LM Studio / 兼容接口** under **接口兼容设置**. This uses `max_tokens` and omits OpenAI-specific reasoning parameters. For a local proxy that expects OpenAI parameters, explicitly choose **OpenAI**.

The ordinary batch size and look-ahead apply only when context mode is disabled. When **结合标题与前后字幕翻译** (Use title and caption context) is enabled, the extension ignores both values and uses the separate context batch setting. The default is 16 captions; the first batch starts immediately, then another starts when half of the next playable queue remains (8 captions with the default). A queue can contain fewer captions at the end of a video or around sparse captions.

The two ordinary controls are disabled while context mode is enabled, but their saved values are retained and become active again when context mode is turned off. Current missing captions are handled immediately; seeks, cache gaps, sparse captions, the end of a video, and error recovery can still produce smaller requests. Larger context batches can increase latency and output-format failures, so choose a size your model can return reliably. Only one request is active at a time.

API usage, including the connection test, is handled and billed by your configured provider. SubPilot does not include API credit or reuse a ChatGPT/Codex login.

### LM Studio

1. Load a text model and start LM Studio's local server.
2. Enter **`http://localhost:1234/v1`** as the base URL. Bare loopback URLs such as `http://localhost:1234` or `http://127.0.0.1:1234` are also normalized to `/v1`.
3. Click the refresh button next to the model field to fetch model IDs. Select an **already loaded** model using its exact ID.
4. Leave the key empty if server authentication is disabled; otherwise enter the server token. Save and test the connection.

For a LAN-hosted LM Studio server, choose compatibility mode explicitly and make sure the server is reachable from your browser. Increase the timeout for slower models.

### PLaMo 3 Translate

Enter the model ID served by LM Studio, for example `plamo-3-translate-2b`. IDs containing the supported `plamo-3-translate` marker enable the adapter automatically. Settings show the detected adapter and disable the JSON/reasoning controls while preserving their values for general models.

The adapter uses the native `[plamo-translate]` settings block with an explicit target language code such as `zh-hans`, `zh-hant`, `en`, `ja`, or `ko`. The model detects the source language. Requests set `temperature=0` and the official stop tokens `<|plamo:tag|>` and `<|plamo:bos|>`. JSON Schema and reasoning parameters are omitted. The server must apply the bundled GGUF chat template. A custom alias needs the supported marker to enable the adapter. See the [official GGUF model card](https://huggingface.co/pfnet/plamo-3-translate-2b-GGUF).

The extension combines a batch into one continuous passage with `[id]` boundaries. The model translates that passage; the extension maps the returned markers back to cue IDs and timestamps. The title and up to 3 neighboring captions on each side are supplied as native `context`, and omitted when context is disabled. The same default 16-caption batch, 1–256 controls, and 50% refill behavior apply.

Missing, reordered, or reset IDs invalidate the entire group. The extension also retries when a caption containing words yields only punctuation or when the output hits its token limit. In context mode, recovery retries progressively smaller groups while keeping the title, neighboring captions, and full original passage. If a final group of 2–3 captions still fails validation, the extension makes one last request per caption, each with the full original passage as reference. Any caption that still fails falls back to YouTube's original text, and translation continues for later groups. These extra requests increase the wait for the affected passage. The popup shows how many captions fell back and lets you retry. Ordinary mode retains single-caption recovery.

Sample checks used the extension’s translation module with PLaMo 3 Translate 2B loaded locally. A reconstructed 16-caption passage completed in one request in about 1.5 seconds. A 16-caption passage numbered from 100 completed in one request in about 1.7 seconds. A 32-caption example returned all IDs through 32/16/16/8/8 grouped requests in about 9.3 seconds, and a repeat request reused all cached translations. The same sentence containing `bank` was translated with the riverbank sense in a river context and the financial sense in a deposit context. Full-video testing is still pending. The model can still move content across markers, and structural checks alone cannot verify semantic alignment. The extension currently has no separate semantic alignment step for translations without markers.

## Privacy and permissions

- Subtitle text and translation settings are sent to **your configured API endpoint**. With context enabled (the default), requests also include the video title and up to 3 captions on each side of the batch. Recovery requests for smaller groups or individual captions can also include the full original passage as reference. Disable context to omit that background.
- Keys, settings, and translations stay in `chrome.storage.local`, rather than Chrome Sync. Storage access is restricted to trusted extension contexts; content scripts receive settings without the key. Local storage is not a dedicated encrypted secret vault.
- The extension has fixed access to `www.youtube.com` and asks for access to the configured API host when saving or testing its configuration.
- There is no SubPilot analytics service, account system, or translation relay. Your API provider's own data policies still apply.

## Scope and limitations

This release targets regular desktop YouTube **`/watch?v=...`** videos with manual or automatic captions. The active caption language follows YouTube's caption-track selection.

Speech recognition for videos without captions, live streams, Shorts, embedded players, and picture-in-picture overlays are outside the current scope. The extension is distributed as an unpacked extension, not a Chrome Web Store listing. YouTube caption delivery can vary between sessions; when captions cannot be read, SubPilot reports the failure and preserves native-caption display.

## Development

Use **Node.js 22+**:

```sh
npm ci
npm run build
npm test
npm run test:browser
```

On Windows PowerShell, use `npm.cmd` if execution policy blocks `npm.ps1`.

The build bundles local Lucide icons and validates extension resources. Browser checks use a separate profile and a mock translation server. They use installed Chrome on Windows, or Playwright Chromium elsewhere (`npx playwright install chromium`). Set `YTAI_BROWSER_PATH` to override the browser executable. They do not modify your everyday Chrome profile.

Optional checks:

```sh
# A real YouTube page, with a mock translation API
node tests/youtube-smoke.mjs

# A real, already loaded local LM Studio model; sends translation requests
node tests/lmstudio-smoke.mjs

# Native requests, grouped recovery and caching on a loaded local PLaMo 3 Translate
node tests/plamo-smoke.mjs
```

The YouTube smoke script defaults to the standard Windows Chrome path; set `YTAI_BROWSER_PATH` on other systems. LM Studio checks only connect to loopback addresses and do not load or switch models.

The current regression suite covers **84 core tests and 38 browser integration checks**. See the [verification notes](docs/verification.md) and the [merged-subtitle bug report](docs/bugs/merged-subtitles.md) for tested behavior and remaining real-video validation. Local profiles, API diagnostics, and screenshots generated under `.cache/` and `artifacts/` are excluded from Git.

## Contributing

Bug reports and pull requests are welcome. Include the extension version, browser version, API type, model ID, and steps to reproduce. Remove API keys, private URLs, and personal subtitle data from logs before sharing them.

## License and acknowledgements

[MIT](LICENSE). Architecture, portions of caption grouping and overlay behavior, and extension icons are adapted from [MoJo-Spy/youtube-bilingual-subs](https://github.com/MoJo-Spy/youtube-bilingual-subs). The original copyright and MIT license are preserved. UI icons use [Lucide](https://lucide.dev/) under the ISC license.

See [third-party notices](extension/THIRD_PARTY_NOTICES.md) and the [bundled Lucide license](extension/vendor/lucide.LICENSE).
