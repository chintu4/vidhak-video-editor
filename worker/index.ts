export default {
  async fetch(request, env) {
    const url = new URL(request.url);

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

    // 2. Conversational AI Video Editing Copilot (Groq Llama 3.3 70B Versatile)
    if (url.pathname === '/ai-video-editor/api/chat' && request.method === 'POST') {
      if (!env.GROQ_API_KEY) {
        return Response.json({ error: 'GROQ_API_KEY secret not configured on Worker' }, { status: 500 });
      }
      const body = await request.json();
      const messages = Array.isArray(body.messages) ? body.messages : [];
      const videoContext = body.videoContext || {};

      const systemPrompt = `You are the built-in AI Video Editing Copilot inside vidhak Video (browser-based ffmpeg.wasm editor).
Discuss edits naturally with the user, suggest improvements, and return executable browser ffmpeg.wasm actions when they ask to edit their video.

Current loaded video context:
${JSON.stringify(videoContext, null, 2)}

ALWAYS respond with a valid JSON object matching this exact schema:
{
  "reply": "Clear, concise, friendly response discussing the edit or explaining what you prepared.",
  "action": null | {
    "label": "Short button label e.g. Trim 4s–18s or Speed up 1.25x",
    "type": "trim" | "ffmpeg",
    "start": 0,
    "end": 10,
    "ffmpegArgs": ["-i", "INPUT_FILE", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-movflags", "+faststart", "output.mp4"],
    "outputName": "vidhak-edited.mp4"
  }
}

CRITICAL RULES for "action":
- Set "action" to null if the user is only brainstorming/asking questions or no video is loaded yet.
- For simple time cuts ("cut intro", "keep 5s to 20s", "extract highlight"), set "type": "trim" with numeric "start" and "end" seconds.
- For other edits (speed up/slow down, mute, vertical 9:16 crop, 720p resize, grayscale, compress, extract mp3), set "type": "ffmpeg" with single-pass ffmpeg args using "INPUT_FILE" as the input filename and "output.mp4" (or "output.mp3") as the output filename.
- Whenever writing "output.mp4", ALWAYS include "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-movflags", "+faststart" (and "-c:a", "aac" unless "-an" is used) so the edited video is 100% playable inside the browser player.`;

      const upstream = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.GROQ_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'llama-3.3-70b-versatile',
          response_format: { type: 'json_object' },
          temperature: 0.35,
          max_tokens: 900,
          messages: [
            { role: 'system', content: systemPrompt },
            ...messages.slice(-12),
          ],
        }),
      });

      const data = await upstream.json();
      if (!upstream.ok) {
        return Response.json({ error: data.error?.message || 'Groq chat error' }, { status: upstream.status });
      }
      const rawContent = data.choices?.[0]?.message?.content || '{}';
      try {
        const parsed = JSON.parse(rawContent);
        return Response.json({
          reply: parsed.reply || 'Done.',
          action: parsed.action || null,
        });
      } catch {
        return Response.json({ reply: rawContent, action: null });
      }
    }

    // 3. Proxy static frontend assets from Cloudflare Pages
    const origin = env.PAGES_ORIGIN || 'https://vidhak-video-editor.pages.dev';
    const target = new URL(url.pathname.replace(/^\/ai-video-editor/, '') || '/', origin);
    target.search = url.search;
    const assetRes = await fetch(new Request(target.toString(), request));
    const headers = new Headers(assetRes.headers);
    headers.set('Cross-Origin-Opener-Policy', 'same-origin');
    headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
    return new Response(assetRes.body, { status: assetRes.status, headers });
  },
};
