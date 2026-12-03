# vidhak-video-editor

Zero-cost browser-based AI video editor served at `https://vidhak.com/ai-video-editor/`.

## Architecture ($0/month)
- **Client-side video engine (`@ffmpeg/ffmpeg`):** Cutting, trimming, and audio extraction run 100% locally in WebAssembly—zero server CPU/RAM or video upload bandwidth.
- **Edge API & Subpath Router (`worker/index.ts`):** Cloudflare Worker mounted on `vidhak.com/ai-video-editor*` serves the Cloudflare Pages bundle and forwards extracted ~1 MB MP3 audio to Groq's free `whisper-large-v3-turbo` tier.
- **Static Hosting:** Cloudflare Pages (`base: '/ai-video-editor/'`).

## Setup & Deploy
1. Install dependencies & build:
   ```bash
   npm install
   npm run build
   ```
2. Deploy frontend to Cloudflare Pages (`vidhak-video-editor`) and add your free Groq key to the Worker:
   ```bash
   npx wrangler pages deploy dist --project-name=vidhak-video-editor
   npx wrangler secret put GROQ_API_KEY
   npx wrangler deploy
   ```
