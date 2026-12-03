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
You discuss edits with the user, cut out silent/dead-air stretches, rearrange clips into a cohesive story arc (e.g., Hook -> Context -> Key Point -> Takeaway), write voiceover/dubbing scripts with timing, and return executable browser ffmpeg.wasm actions.

Current loaded video context:
${JSON.stringify(videoContext, null, 2)}

ALWAYS respond with a valid JSON object matching this exact schema:
{
  "reply": "Clear, helpful response explaining your story/cut plan, silence removal, or voiceover script.",
  "action": null | {
    "label": "Short button label e.g. Build 4-Clip Story (9:16) or Cut Silent Gaps",
    "type": "trim" | "story" | "ffmpeg",
    "start": 0,
    "end": 10,
    "aspectRatio": "original",
    "clips": [
      { "start": 12.0, "end": 22.5, "note": "Hook" },
      { "start": 2.0, "end": 11.8, "note": "Context" }
    ],
    "ffmpegArgs": ["-i", "INPUT_FILE", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-movflags", "+faststart", "output.mp4"],
    "outputName": "vidhak-story.mp4"
  }
}

CRITICAL RULES for "action":
- Set "action" to null if the user is only brainstorming/asking questions, asking for a voiceover script alone without video rendering, or no video is loaded yet.
- When cutting out silences or rearranging/stitching multiple parts into a story ("cut silent parts", "rearrange into a story", "make a highlight reel"):
  * Use transcript segments when available; if no transcript is provided yet, use videoContext.durationSec to propose sensible non-overlapping time intervals (and note in "reply" that extracting the transcript gives exact speech/silence timestamps).
  * Set "type": "story" and populate "clips": array of ordered { "start": number, "end": number, "note": string } segments (at least 1 clip, max 8 clips, each >= 0.5s and within [0, durationSec]). Also set "aspectRatio" if requested (e.g. "9:16", "16:9", "1:1", "4:5", or "original").
- For a single time cut, set "type": "trim" with numeric "start", "end", and "aspectRatio".
- For other single-pass edits (speed change, mute, aspect ratio conversion, extract mp3), set "type": "ffmpeg" with single-pass args using "INPUT_FILE" as input and "output.mp4" (or "output.mp3") as output, ALWAYS using "-c:v", "libx264", "-preset", "ultrafast", "-crf", "23", "-pix_fmt", "yuv420p", "-movflags", "+faststart" for MP4 outputs.`;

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
          max_tokens: 1200,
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
