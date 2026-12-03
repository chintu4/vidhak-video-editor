const GROQ_BASE = 'https://api.groq.com/openai/v1';
const PAGES_FALLBACK = 'https://vidhak-video-editor.pages.dev';

const SYSTEM_PROMPT = `You are vidhak AI Director, a concise, sharp video editing collaborator inside a browser-based video editor (ffmpeg.wasm).
Help the user brainstorm, discuss pacing, hooks, cuts, audio, and edits for their video.
You MUST reply with a valid JSON object with two keys:
- "reply": string (friendly, concise, actionable response; refer to exact timestamps if a transcript is provided)
- "action": null OR an executable edit object when the user asks for or agrees to a specific edit:
  - {"type":"trim","start":0,"end":15,"label":"Trim 0s -> 15s"}
  - {"type":"speed","factor":1.5,"label":"Speed up 1.5x"}
  - {"type":"mute","label":"Mute audio"}
  - {"type":"extract_audio","label":"Extract MP3 audio"}
Only include "action" when there is a clear, concrete edit to apply; otherwise set "action" to null.`;

async function callGroqChat(apiKey, messages, model) {
  return fetch(`${GROQ_BASE}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.4,
      max_tokens: 700,
      response_format: { type: 'json_object' },
    }),
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // 1. AI Transcription (Groq Whisper Large v3 Turbo)
    if (url.pathname === '/ai-video-editor/api/transcribe' && request.method === 'POST') {
      if (!env.GROQ_API_KEY) {
        return Response.json({ error: 'GROQ_API_KEY secret not configured on Worker' }, { status: 500 });
      }
      const incoming = await request.formData();
      const file = incoming.get('file');
      if (!file) return Response.json({ error: 'Missing audio file' }, { status: 400 });

      const groqForm = new FormData();
      groqForm.append('file', file);
      groqForm.append('model', 'whisper-large-v3-turbo');
      groqForm.append('response_format', 'verbose_json');

      const upstream = await fetch(`${GROQ_BASE}/audio/transcriptions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.GROQ_API_KEY}` },
        body: groqForm,
      });
      return new Response(upstream.body, {
        status: upstream.status,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // 2. AI Video Editing Chat (Groq openai/gpt-oss-120b with 20b fallback)
    if (url.pathname === '/ai-video-editor/api/chat' && request.method === 'POST') {
      if (!env.GROQ_API_KEY) {
        return Response.json({ error: 'GROQ_API_KEY secret not configured on Worker' }, { status: 500 });
      }
      let body;
      try {
        body = await request.json();
      } catch {
        return Response.json({ error: 'Invalid JSON body' }, { status: 400 });
      }

      const history = Array.isArray(body.messages) ? body.messages.slice(-12) : [];
      const ctxParts = [];
      if (body.video) {
        ctxParts.push(`Loaded video: ${body.video.name} (${body.video.duration}s, ${body.video.sizeMB} MB).`);
      } else {
        ctxParts.push('No video file loaded yet.');
      }
      if (body.transcript) {
        ctxParts.push(`Timestamped transcript:\n${String(body.transcript).slice(0, 6000)}`);
      }

      const messages = [
        { role: 'system', content: `${SYSTEM_PROMPT}\n\nContext:\n${ctxParts.join('\n')}` },
        ...history,
      ];

      let upstream = await callGroqChat(env.GROQ_API_KEY, messages, 'openai/gpt-oss-120b');
      if (upstream.status === 429 || upstream.status === 404 || upstream.status >= 500) {
        upstream = await callGroqChat(env.GROQ_API_KEY, messages, 'openai/gpt-oss-20b');
      }

      const raw = await upstream.json();
      if (!upstream.ok) {
        return Response.json({ error: raw.error?.message || 'Chat request failed' }, { status: upstream.status });
      }

      const content = raw.choices?.[0]?.message?.content || '{}';
      try {
        const parsed = JSON.parse(content);
        return Response.json({
          reply: parsed.reply || content,
          action: parsed.action || null,
          model: raw.model,
        });
      } catch {
        return Response.json({ reply: content, action: null, model: raw.model });
      }
    }

    // 3. Proxy static frontend assets from Cloudflare Pages
    const origin = env.PAGES_ORIGIN || PAGES_FALLBACK;
    const target = new URL(url.pathname.replace(/^\/ai-video-editor/, '') || '/', origin);
    target.search = url.search;
    const assetRes = await fetch(new Request(target.toString(), request));
    const headers = new Headers(assetRes.headers);
    headers.set('Cross-Origin-Opener-Policy', 'same-origin');
    headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
    return new Response(assetRes.body, { status: assetRes.status, headers });
  },
};
