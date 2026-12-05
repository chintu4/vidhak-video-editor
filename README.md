# vidhak Video Editor

Zero-install, browser-based AI video editor running local video/audio processing via WebAssembly alongside edge AI endpoints on Cloudflare Workers.

## Architecture & Long-Term Reliability

* **Frontend (`index.html` on Cloudflare Pages):** Self-contained studio UI with instant `/sample.mp4` preview, dual-handle visual trim scrubber, aspect ratio reframing (`Original`, `9:16`, `16:9`, `1:1`, `4:5`), automatic silence/framing scan, multilingual script/translation + multi-chunk voiceover/dubbing, Whisper transcription (`.TXT` / `.SRT`), and `libass` caption burn-in using self-hosted `/font.ttf`.
* **Edge Proxy (`worker/index.ts` on Cloudflare Workers):**
  * Serves `/ai-video-editor/vendor/@ffmpeg/*` same-origin with `COOP`, `COEP`, and `CORP` headers plus multi-CDN fallback (`jsDelivr` -> `unpkg`) so Dedicated Workers never get blocked by cross-origin isolation.
  * Proxies `/ai-video-editor/api/chat` with multi-model fallback (`openai/gpt-oss-120b` -> `openai/gpt-oss-20b` -> `llama-3.3-70b-versatile`).
  * Proxies `/ai-video-editor/api/transcribe` with Whisper fallback (`whisper-large-v3-turbo` -> `whisper-large-v3`).
  * Proxies `/ai-video-editor/api/tts` and exposes `/ai-video-editor/api/health`.

## Maintenance Notes

* Keep `GROQ_API_KEY` configured as a secret binding on the `vidhak-video-editor-proxy` Worker.
* Always redeploy `/index.html`, `/sample.mp4`, and `/font.ttf` together when publishing a new Cloudflare Pages release so asset manifests stay complete.
