export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // 0. Same-origin proxy for @ffmpeg/* packages with COEP/COOP/CORP headers required for Dedicated Workers
    if (url.pathname.startsWith('/ai-video-editor/vendor/')) {
      const pkgPath = url.pathname.slice('/ai-video-editor/vendor/'.length);
      if (!pkgPath.startsWith('@ffmpeg/')) {
        return new Response('Forbidden vendor path', { status: 403 });
      }
      const upstreams = [
        `https://cdn.jsdelivr.net/npm/${pkgPath}`,
        `https://unpkg.com/${pkgPath}`,
      ];
      let lastRes = null;
      for (const targetUrl of upstreams) {
        const upstreamRes = await fetch(targetUrl, { cf: { cacheEverything: true, cacheTtl: 86400 } });
        if (upstreamRes.ok) {
          const headers = new Headers(upstreamRes.headers);
          if (pkgPath.endsWith('.js') || pkgPath.endsWith('.mjs')) {
            headers.set('Content-Type', 'application/javascript; charset=utf-8');
          } else if (pkgPath.endsWith('.wasm')) {
            headers.set('Content-Type', 'application/wasm');
          }
          headers.set('Cross-Origin-Opener-Policy', 'same-origin');
          headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
          headers.set('Cross-Origin-Resource-Policy', 'same-origin');
          headers.set('Cache-Control', 'public, max-age=31536000, immutable');
          return new Response(upstreamRes.body, { status: 200, headers });
        }
        lastRes = upstreamRes;
      }
      return new Response('Upstream vendor asset unavailable', { status: lastRes ? lastRes.status : 502 });
    }

    // 1. AI transcription proxy (Groq Whisper Large v3 Turbo free tier)
    if (url.pathname === '/ai-video-editor/api/transcribe' && request.method === 'POST') {
      if (!env.GROQ_API_KEY) {
        return Response.json({ error: 'GROQ_API_KEY secret not configured on Worker' }, { status: 500 });
      }
      const incoming = await request.formData();
      const file = incoming.get('file');
      if (!file) {
        return Response.json({ error: 'Missing audio file' }, { status: 400 });
      }
      const groqForm = new FormData();
      groqForm.append('file', file);
      groqForm.append('model', 'whisper-large-v3-turbo');
      groqForm.append('response_format', 'verbose_json');

      const upstream = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.GROQ_API_KEY}` },
        body: groqForm,
      });
      return new Response(upstream.body, {
        status: upstream.status,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // 2. Conversational AI Video Editing Copilot (Groq GPT-OSS 120B with GPT-OSS 20B fallback)
    if (url.pathname === '/ai-video-editor/api/chat' && request.method === 'POST') {
      if (!env.GROQ_API_KEY) {
        return Response.json({ error: 'GROQ_API_KEY secret not configured on Worker' }, { status: 500 });
      }
      let body;
      try {
        body = await request.json();
      } catch {
        return Response.json({ error: 'Invalid JSON request body' }, { status: 400 });
      }
      const messages = Array.isArray(body.messages) ? body.messages : [];
      const videoContext = body.videoContext || {};

      const systemPrompt = `You are the built-in AI Video Editing Copilot inside vidhak Video (browser-based ffmpeg.wasm editor).
Discuss edits naturally with the user, brainstorm hooks/scripts, write voiceover/dubbing scripts, cut silent/dead-air stretches, rearrange clips into a story arc, and return executable browser ffmpeg.wasm actions when a video is loaded and an edit is requested.

Current loaded video context:
${JSON.stringify(videoContext, null, 2)}

ALWAYS respond with a valid JSON object matching this exact schema:
{
  "reply": "Clear, helpful response answering the user or explaining your edit plan.",
  "action": null | {
    "label": "Short button label e.g. Build 4-Clip Story (9:16) or Cut Silent Gaps",
    "type": "trim" | "story" | "ffmpeg",
    "start": 0,
    "end": 10,
    "aspectRatio": "original",
    "clips": [
      { "start": 0.0, "end": 2.0, "note": "Part 1" }
    ],
    "ffmpegArgs": ["-i", "INPUT_FILE", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "23", "-pix_fmt", "yuv420p", "-c:a", "aac", "-movflags", "+faststart", "output.mp4"],
    "outputName": "vidhak-edited.mp4"
  }
}

CRITICAL RULES:
- If videoContext.videoLoaded === false:
  * ALWAYS set "action" to null.
  * For brainstorming, hook advice, or voiceover script requests, give a complete, helpful conversational reply right away.
  * For timeline/video edit requests (cut silences, trim, aspect ratio, story stitch), explain clearly that they should upload a video or click "Load Sample Clip" on the left first so you can apply the edit.
- When a video IS loaded and the user asks to cut silences or rearrange clips into a story, use "type": "story" with ordered "clips" (each >= 0.5s within [0, durationSec]).
- For a single cut, use "type": "trim" with numeric "start", "end", and "aspectRatio".
- For other single-pass edits (custom ratio like 21:9/4:3, speed, mute, extract mp3), use "type": "ffmpeg" with "INPUT_FILE" and "output.mp4" (or "output.mp3"), ALWAYS including "-c:v", "libx264", "-preset", "ultrafast", "-crf", "23", "-pix_fmt", "yuv420p", "-movflags", "+faststart" for MP4 outputs.`;

      const models = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'];
      let lastStatus = 502;
      let lastError = 'All Groq models failed';

      for (const model of models) {
        const upstream = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${env.GROQ_API_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model,
            response_format: { type: 'json_object' },
            temperature: 0.35,
            max_completion_tokens: 1200,
            messages: [
              { role: 'system', content: systemPrompt },
              ...messages.slice(-12),
            ],
          }),
        });

        const rawText = await upstream.text();
        let data = {};
        try { data = JSON.parse(rawText); } catch {}

        if (upstream.ok) {
          const rawContent = data.choices?.[0]?.message?.content || '{}';
          try {
            const parsed = JSON.parse(rawContent);
            return Response.json({
              reply: parsed.reply || 'Done.',
              action: videoContext.videoLoaded === false ? null : (parsed.action || null),
              model,
            });
          } catch {
            return Response.json({ reply: rawContent || 'Done.', action: null, model });
          }
        }

        lastStatus = upstream.status;
        lastError = data.error?.message || rawText.slice(0, 240) || `HTTP ${upstream.status}`;
        if (![400, 404, 429, 500, 502, 503].includes(upstream.status)) break;
      }

      return Response.json({ error: lastError }, { status: lastStatus });
    }

    // 3. Proxy static frontend assets from Cloudflare Pages (including /sample.mp4)
    const origin = env.PAGES_ORIGIN || 'https://vidhak-video-editor.pages.dev';
    const target = new URL(url.pathname.replace(/^\/ai-video-editor/, '') || '/', origin);
    target.search = url.search;
    const assetRes = await fetch(new Request(target.toString(), request));
    const headers = new Headers(assetRes.headers);
    headers.set('Cross-Origin-Opener-Policy', 'same-origin');
    headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
    headers.set('Cross-Origin-Resource-Policy', 'same-origin');
    return new Response(assetRes.body, { status: assetRes.status, headers });
  },
};
