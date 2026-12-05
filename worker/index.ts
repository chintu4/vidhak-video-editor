export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const originHeader = request.headers.get('Origin') || '';
    const allowedOrigins = new Set([
      'https://vidhak.com',
      'https://www.vidhak.com',
      'https://vidhak-video-editor.pages.dev',
    ]);
    const isAllowedOrigin =
      allowedOrigins.has(originHeader) ||
      /^https:\/\/[a-z0-9-]+\.vidhak\.com$/i.test(originHeader) ||
      /^https:\/\/[a-z0-9-]+\.vidhak-video-editor\.pages\.dev$/i.test(originHeader);

    const corsHeaders = {};
    if (isAllowedOrigin) {
      corsHeaders['Access-Control-Allow-Origin'] = originHeader;
      corsHeaders['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
      corsHeaders['Access-Control-Allow-Headers'] = 'Content-Type';
      corsHeaders['Vary'] = 'Origin';
    }

    if (request.method === 'OPTIONS' && url.pathname.startsWith('/ai-video-editor/api/')) {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    // Health check endpoint for long-term monitoring
    if (url.pathname === '/ai-video-editor/api/health' && request.method === 'GET') {
      return Response.json(
        {
          ok: true,
          service: 'vidhak-video-editor-proxy',
          groqConfigured: Boolean(env.GROQ_API_KEY),
          timestamp: new Date().toISOString(),
        },
        { headers: { 'Cache-Control': 'no-store', ...corsHeaders } }
      );
    }

    // 0. Same-origin proxy for @ffmpeg/* packages with COEP/COOP/CORP headers required for Dedicated Workers
    if (url.pathname.startsWith('/ai-video-editor/vendor/')) {
      const pkgPath = url.pathname.slice('/ai-video-editor/vendor/'.length);
      if (!pkgPath.startsWith('@ffmpeg/') || pkgPath.includes('..')) {
        return new Response('Forbidden vendor path', { status: 403 });
      }
      const upstreams = [
        `https://cdn.jsdelivr.net/npm/${pkgPath}`,
        `https://unpkg.com/${pkgPath}`,
      ];
      let lastRes = null;
      for (const targetUrl of upstreams) {
        try {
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
        } catch {
          // Try next upstream mirror
        }
      }
      return new Response('Upstream vendor asset unavailable', { status: lastRes ? lastRes.status : 502 });
    }

    // 0b. Model Context Protocol (MCP) JSON-RPC 2.0 endpoint for external AI agents/clients
    if (url.pathname === '/ai-video-editor/mcp') {
      if (request.method === 'OPTIONS') {
        return new Response(null, {
          status: 204,
          headers: {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type, Mcp-Session-Id',
          },
        });
      }
      if (request.method === 'GET') {
        return Response.json(
          {
            name: 'vidhak-video-editor-mcp',
            version: '1.0.0',
            protocolVersion: '2024-11-05',
            endpoint: 'https://vidhak.com/ai-video-editor/mcp',
            tools: ['plan_trim', 'plan_aspect_reframe', 'plan_story_arc', 'prepare_voiceover_script'],
          },
          { headers: { 'Access-Control-Allow-Origin': '*' } }
        );
      }
      if (request.method === 'POST') {
        let rpc;
        try {
          rpc = await request.json();
        } catch {
          return Response.json(
            { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } },
            { status: 400, headers: { 'Access-Control-Allow-Origin': '*' } }
          );
        }
        const id = rpc?.id ?? null;
        const method = rpc?.method || '';
        const params = rpc?.params || {};

        if (method === 'initialize') {
          return Response.json(
            {
              jsonrpc: '2.0',
              id,
              result: {
                protocolVersion: '2024-11-05',
                capabilities: { tools: {} },
                serverInfo: { name: 'vidhak-video-editor-mcp', version: '1.0.0' },
              },
            },
            { headers: { 'Access-Control-Allow-Origin': '*' } }
          );
        }
        if (method === 'notifications/initialized' || method === 'ping') {
          return Response.json(
            { jsonrpc: '2.0', id, result: {} },
            { headers: { 'Access-Control-Allow-Origin': '*' } }
          );
        }
        if (method === 'tools/list') {
          return Response.json(
            {
              jsonrpc: '2.0',
              id,
              result: {
                tools: [
                  {
                    name: 'plan_trim',
                    description: 'Plan a start-to-end video trim with optional aspect ratio.',
                    inputSchema: {
                      type: 'object',
                      properties: {
                        startSec: { type: 'number' },
                        endSec: { type: 'number' },
                        aspectRatio: { type: 'string' },
                      },
                      required: ['startSec', 'endSec'],
                    },
                  },
                  {
                    name: 'plan_aspect_reframe',
                    description: 'Plan aspect ratio reframing (9:16, 16:9, 1:1, 4:5) with crop or pad fit mode.',
                    inputSchema: {
                      type: 'object',
                      properties: {
                        aspectRatio: { type: 'string' },
                        fitMode: { type: 'string', enum: ['crop', 'pad'] },
                      },
                      required: ['aspectRatio'],
                    },
                  },
                  {
                    name: 'plan_story_arc',
                    description: 'Plan a multi-clip sequence stitched in order for short-form storytelling.',
                    inputSchema: {
                      type: 'object',
                      properties: {
                        clips: {
                          type: 'array',
                          items: {
                            type: 'object',
                            properties: {
                              start: { type: 'number' },
                              end: { type: 'number' },
                              note: { type: 'string' },
                            },
                            required: ['start', 'end'],
                          },
                        },
                      },
                      required: ['clips'],
                    },
                  },
                  {
                    name: 'prepare_voiceover_script',
                    description: 'Prepare a clean spoken narration script scaled to target duration.',
                    inputSchema: {
                      type: 'object',
                      properties: {
                        topic: { type: 'string' },
                        durationSec: { type: 'number' },
                        language: { type: 'string' },
                      },
                      required: ['topic'],
                    },
                  },
                ],
              },
            },
            { headers: { 'Access-Control-Allow-Origin': '*' } }
          );
        }
        if (method === 'tools/call') {
          const toolName = params?.name || '';
          const args = params?.arguments || {};
          let payload;
          if (toolName === 'plan_trim') {
            payload = {
              type: 'trim',
              start: Number(args.startSec ?? 0),
              end: Number(args.endSec ?? 10),
              aspectRatio: args.aspectRatio || 'original',
            };
          } else if (toolName === 'plan_aspect_reframe') {
            payload = {
              type: 'trim',
              start: 0,
              end: Number(args.endSec ?? 30),
              aspectRatio: args.aspectRatio || '9:16',
              fitMode: args.fitMode || 'crop',
            };
          } else if (toolName === 'plan_story_arc') {
            payload = {
              type: 'story',
              clips: Array.isArray(args.clips) ? args.clips : [],
            };
          } else if (toolName === 'prepare_voiceover_script') {
            const dur = Number(args.durationSec || 15);
            const words = Math.max(12, Math.round(dur * 2));
            const lang = args.language || 'English';
            payload = {
              language: lang,
              targetWordCount: words,
              script: `Quick highlight on ${args.topic || 'this video'} in ${lang}, paced cleanly for ${dur} seconds.`,
            };
          } else {
            return Response.json(
              { jsonrpc: '2.0', id, error: { code: -32601, message: `Unknown MCP tool: ${toolName}` } },
              { status: 404, headers: { 'Access-Control-Allow-Origin': '*' } }
            );
          }
          return Response.json(
            {
              jsonrpc: '2.0',
              id,
              result: {
                content: [{ type: 'text', text: JSON.stringify(payload) }],
              },
            },
            { headers: { 'Access-Control-Allow-Origin': '*' } }
          );
        }
        return Response.json(
          { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } },
          { status: 404, headers: { 'Access-Control-Allow-Origin': '*' } }
        );
      }
    }

    // 1. AI transcription proxy (Groq Whisper with automatic model fallback)
    if (url.pathname === '/ai-video-editor/api/transcribe' && request.method === 'POST') {
      if (!env.GROQ_API_KEY) {
        return Response.json({ error: 'GROQ_API_KEY secret not configured on Worker' }, { status: 500, headers: corsHeaders });
      }
      const incoming = await request.formData();
      const file = incoming.get('file');
      if (!file) {
        return Response.json({ error: 'Missing audio file' }, { status: 400, headers: corsHeaders });
      }

      const whisperModels = ['whisper-large-v3-turbo', 'whisper-large-v3'];
      let lastStatus = 502;
      let lastErrText = 'Transcription failed';

      for (const model of whisperModels) {
        const groqForm = new FormData();
        groqForm.append('file', file);
        groqForm.append('model', model);
        groqForm.append('response_format', 'verbose_json');

        const upstream = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
          method: 'POST',
          headers: { Authorization: `Bearer ${env.GROQ_API_KEY}` },
          body: groqForm,
        });
        if (upstream.ok) {
          const headers = new Headers(upstream.headers);
          headers.set('Content-Type', 'application/json');
          for (const [k, v] of Object.entries(corsHeaders)) headers.set(k, v);
          return new Response(upstream.body, { status: 200, headers });
        }
        lastStatus = upstream.status;
        lastErrText = await upstream.text();
        if (![400, 404, 429, 500, 502, 503].includes(upstream.status)) break;
      }

      let parsedErr = {};
      try { parsedErr = JSON.parse(lastErrText); } catch {}
      return Response.json(
        { error: parsedErr.error?.message || lastErrText.slice(0, 240) || `HTTP ${lastStatus}` },
        { status: lastStatus, headers: corsHeaders }
      );
    }

    // 1b. AI Text-to-Speech proxy (Groq Orpheus V1)
    if (url.pathname === '/ai-video-editor/api/tts' && request.method === 'POST') {
      if (!env.GROQ_API_KEY) {
        return Response.json({ error: 'GROQ_API_KEY secret not configured on Worker' }, { status: 500, headers: corsHeaders });
      }
      let body;
      try {
        body = await request.json();
      } catch {
        return Response.json({ error: 'Invalid JSON request body' }, { status: 400, headers: corsHeaders });
      }
      const rawText = String(body.text || '').trim();
      if (!rawText) {
        return Response.json({ error: 'Voiceover text is required' }, { status: 400, headers: corsHeaders });
      }
      const lang = String(body.language || 'English');
      const isArabic = /arabic/i.test(lang) || /[\u0600-\u06FF]/.test(rawText);
      const model = isArabic ? 'canopylabs/orpheus-arabic-saudi' : 'canopylabs/orpheus-v1-english';
      const englishVoices = ['troy', 'austin', 'daniel', 'autumn', 'diana', 'hannah'];
      const arabicVoices = ['fahad', 'sultan', 'abdullah', 'lulwa', 'noura', 'aisha'];
      const requestedVoice = String(body.voice || '').toLowerCase();
      const voice = isArabic
        ? (arabicVoices.includes(requestedVoice) ? requestedVoice : 'fahad')
        : (englishVoices.includes(requestedVoice) ? requestedVoice : 'troy');
      const input = rawText.slice(0, 195);

      const upstream = await fetch('https://api.groq.com/openai/v1/audio/speech', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.GROQ_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          voice,
          input,
          response_format: 'wav',
        }),
      });

      if (!upstream.ok) {
        const errText = await upstream.text();
        let errJson = {};
        try { errJson = JSON.parse(errText); } catch {}
        return Response.json(
          { error: errJson.error?.message || errText.slice(0, 240) || `HTTP ${upstream.status}` },
          { status: upstream.status, headers: corsHeaders }
        );
      }

      return new Response(upstream.body, {
        status: 200,
        headers: {
          'Content-Type': 'audio/wav',
          'Cross-Origin-Resource-Policy': 'same-origin',
          'Cache-Control': 'no-store',
          ...corsHeaders,
        },
      });
    }

    // 2. Conversational AI Video Editing Copilot (Groq GPT-OSS 120B -> GPT-OSS 20B -> Llama 3.3 70B fallback)
    if (url.pathname === '/ai-video-editor/api/chat' && request.method === 'POST') {
      if (!env.GROQ_API_KEY) {
        return Response.json({ error: 'GROQ_API_KEY secret not configured on Worker' }, { status: 500, headers: corsHeaders });
      }
      let body;
      try {
        body = await request.json();
      } catch {
        return Response.json({ error: 'Invalid JSON request body' }, { status: 400, headers: corsHeaders });
      }
      const messages = Array.isArray(body.messages) ? body.messages : [];
      const videoContext = body.videoContext || {};

      const systemPrompt = `You are the Senior AI Video Editing Copilot for vidhak Video (browser ffmpeg.wasm + Groq editor).
Be concise and accurate. Return ONLY valid JSON:
{
  "reply": "Short response in user's requested language.",
  "voiceoverText": null | "Spoken script in requested language (<=1400 chars, no timestamps/brackets, ~2 words/sec * durationSec).",
  "englishSpeakText": null | "English spoken equivalent (<=1400 chars, no timestamps/brackets) for English TTS.",
  "action": null | {
    "label": "Short action label",
    "type": "trim" | "story" | "ffmpeg",
    "start": 0,
    "end": 10,
    "aspectRatio": "original",
    "clips": [{"start": 0.0, "end": 2.0, "note": "Cut"}],
    "ffmpegArgs": ["-i", "INPUT_FILE", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "23", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "output.mp4"],
    "outputName": "vidhak-edited.mp4"
  }
}

Domain & WASM Rules:
- Framing/Safe zones: 9:16 (Reels/Shorts/TikTok), 16:9 (YouTube/desktop), 4:5, 1:1; crop fills & trims edges, pad fits with bars; keep key text clear of top/bottom UI safe zones.
- Cuts & tempo: -c copy is fast but keyframe-snapped; re-encode (libx264 + yuv420p + +faststart) for exact cuts/filters. Video speed S -> setpts=(1/S)*PTS; audio speed -> atempo (chain 0.5-2.0 stages). Hook early (1-3s), cut dead air, structure Hook->Context->Value->Takeaway.
- Audio & language: target ~ -14 LUFS (true peak <= -1.0 dBTP, pin sample rate); duck bed under voiceover; align length (-shortest). Whisper & scripts support global languages; Orpheus TTS is English/Saudi-Arabic-only (use englishSpeakText or uploaded audio for other languages).
- Grounding: when videoContext.videoLoaded is false, set action to null and ask user to load/sample a video for timeline edits. Never invent paths or claim renders without an action.

Context: ${JSON.stringify(videoContext)}
`;

      const models = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'llama-3.3-70b-versatile'];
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
            max_completion_tokens: 750,
            messages: [
              { role: 'system', content: systemPrompt },
              ...messages.slice(-6),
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
            return Response.json(
              {
                reply: parsed.reply || 'Done.',
                voiceoverText: parsed.voiceoverText || null,
                englishSpeakText: parsed.englishSpeakText || null,
                action: videoContext.videoLoaded === false ? null : (parsed.action || null),
                model,
              },
              { headers: corsHeaders }
            );
          } catch {
            return Response.json(
              { reply: rawContent || 'Done.', voiceoverText: null, action: null, model },
              { headers: corsHeaders }
            );
          }
        }

        lastStatus = upstream.status;
        lastError = data.error?.message || rawText.slice(0, 240) || `HTTP ${upstream.status}`;
        if (![400, 404, 429, 500, 502, 503].includes(upstream.status)) break;
      }

      return Response.json({ error: lastError }, { status: lastStatus, headers: corsHeaders });
    }

    // 3. Proxy static frontend assets from Cloudflare Pages (including /sample.mp4 and /font.ttf)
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
