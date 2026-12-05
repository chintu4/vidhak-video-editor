---
name: vidhak-video-editor-ops
description: Low-token operational workflow for maintaining and upgrading the vidhak AI video editor (Cloudflare Pages + Worker + ffmpeg.wasm + Groq API) with verified deployments and zero bloat.
---

# Vidhak Video Editor — Low-Token Operations Skill

## Goal
Ship clean, verified updates to `chintu4/vidhak-video-editor` (`https://vidhak.com/ai-video-editor/`) while minimizing input/output tokens and avoiding wasted retries.

## Token-Saving Rules
1. **Compact payloads:** In `videoContext`, cap transcript text (~600 chars), top 20 short segments, and top 5–6 silence/clip items; slice chat history to the last 6 messages and keep `max_completion_tokens` lean (~750).
2. **Concise prompts & code:** Keep system instructions dense and rule-focused without prose filler. Make targeted edits instead of rewriting unrelated sections.
3. **Batch independent calls:** Fetch required files or run independent checks in parallel rather than sequential single-step turns.

## Video Editing & WASM Guardrails
- **Framing & safe zones:** Support `9:16`, `16:9`, `4:5`, `1:1` (`crop` vs `pad`); keep key text/captions out of top/bottom UI safe zones.
- **Cuts & speed:** Note that `-c copy` snaps to keyframes while re-encoding (`libx264`, `yuv420p`, `-movflags +faststart`) gives frame accuracy. Use `setpts=(1/S)*PTS` for video speed and `atempo` (chained `0.5–2.0`) for audio speed.
- **Audio & multilingual:** Target ~`-14 LUFS` with `-ar 48000` / `-ar 44100` and `-shortest` alignment. Keep scripts/captions multilingual while routing Orpheus TTS only to supported languages (English / Arabic) with `englishSpeakText` or uploaded audio fallbacks.
- **Cleanup & verification:** Clean temporary `ffmpeg.wasm` virtual FS files in `finally` blocks, verify DOM IDs before deploying, and sync both Cloudflare and GitHub `main`.
