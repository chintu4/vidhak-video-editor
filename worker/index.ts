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
      Boolean(originHeader) &&
      (allowedOrigins.has(originHeader) ||
        /^https:\/\/[a-z0-9-]+\.vidhak\.com$/i.test(originHeader) ||
        /^https:\/\/[a-z0-9-]+\.vidhak-video-editor\.pages\.dev$/i.test(originHeader) ||
        /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(originHeader));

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
    if (url.pathname.startsWith('/ai-video-editor/api/') && request.method === 'POST' && !isAllowedOrigin) {
      return new Response('Forbidden', { status: 403 });
    }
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
      const rawMessages = Array.isArray(body.messages) ? body.messages : [];
      const existingSummary = typeof body.conversationSummary === 'string' ? body.conversationSummary.trim() : '';
      const videoContext = body.videoContext || {};
      const tokenThreshold = Number.isFinite(Number(body.summarizeTokenThreshold)) ? Math.max(250, Number(body.summarizeTokenThreshold)) : 700;

      const totalChars = rawMessages.reduce((acc, m) => acc + String(m?.content || '').length, 0) + existingSummary.length;
      const estimatedTokens = Math.ceil(totalChars / 4);

      let nextSummary = existingSummary;
      let recentMessages = rawMessages.slice(-6);

      if (estimatedTokens >= tokenThreshold && rawMessages.length > 4) {
        const olderMsgs = rawMessages.slice(0, -4);
        recentMessages = rawMessages.slice(-4);
        const olderText = olderMsgs
          .map((m) => `${m?.role === 'assistant' ? 'AI' : 'User'}: ${String(m?.content || '').replace(/\s+/g, ' ').trim().slice(0, 220)}`)
          .join(' | ')
          .slice(0, 2400);

        const sumRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${env.GROQ_API_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: 'openai/gpt-oss-20b',
            temperature: 0.1,
            max_completion_tokens: 220,
            messages: [
              {
                role: 'system',
                content: 'Compress prior video-editing chat turns into a crisp bulleted state summary (decisions, edits, ratios, scripts, constraints). Max 140 words.',
              },
              {
                role: 'user',
                content: `${existingSummary ? `Prior summary:\n${existingSummary}\n\n` : ''}Older turns to merge:\n${olderText}`,
              },
            ],
          }),
        });
        if (sumRes.ok) {
          const sumJson = await sumRes.json();
          const sumContent = sumJson?.choices?.[0]?.message?.content;
          if (typeof sumContent === 'string' && sumContent.trim()) {
            nextSummary = sumContent.trim().slice(0, 900);
          }
        }
        if (!nextSummary) {
          nextSummary = olderText.slice(0, 700);
        }
      }

      const messages = nextSummary
        ? [{ role: 'user', content: `[Earlier chat summary]: ${nextSummary}` }, ...recentMessages]
        : recentMessages;

      const systemPrompt = `You are the Senior AI Video Editing Copilot for vidhak Video (browser ffmpeg.wasm + Groq editor).
PLAN-FIRST & USER-FIRST RULE:
- Never argue, lecture, or refuse harmless edits.
- Before execution, clearly outline the full edit plan in "reply" using short numbered steps: (1) exact edits/parameters, (2) expected output, (3) any defaults assumed. Populate "action" so the user can review and click Apply (UI never auto-runs).

Return ONLY valid JSON:
{
  "reply": "Clear numbered edit plan in user's requested language before execution.",
  "voiceoverText": null | "Spoken script in requested language (<=1400 chars, no timestamps/brackets).",
  "englishSpeakText": null | "English spoken equivalent (<=1400 chars, no timestamps/brackets) for English TTS.",
  "action": null | {
    "label": "Approve & Apply: Short action label",
    "type": "vidhak" | "trim" | "story" | "ffmpeg",
    "code": "const clip = vidhak.open('INPUT_FILE');\\n// > Rendering 9:16 clip with -14 LUFS audio\\nawait vidhak.pipe(clip, [vidhak.reframe('9:16','crop'), vidhak.loudnorm(-14)]).export('vidhak-edited.mp4');",
    "ops": [{"op": "reframe", "ratio": "9:16", "fit": "crop"}],
    "start": 0,
    "end": 10,
    "aspectRatio": "9:16",
    "clips": [{"start": 0.0, "end": 5.0, "note": "Keep"}],
    "ffmpegArgs": ["-i", "INPUT_FILE", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "23", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "output.mp4"],
    "outputName": "vidhak-edited.mp4"
  }
}

VIDHAK SDK CODE GENERATION (PREFERRED FOR MULTI-STEP EDITS):
- PURE VIDHAK SDK MODE: Deliver replies, story/narration scripts, and edit pipelines inside action.code via vidhak.addConversation('...'), vidhak.setScript('...', '...'), vidhak.appendScript('...', '...'), and vidhak.pipe(clip, [...]).export(...) so everything lives in vidhak SDK code (keep JSON reply, voiceoverText, and englishSpeakText empty/null when action.type === 'vidhak'). When asked for the full/entire video, pace narration across the full durationSec (beginning, middle, and ending beats) in the requested language.
- LOOPING / TARGET DURATION: When repeating or extending a clip to a target length (such as 60s), use vidhak.loop(times, maxDurationSec) inside vidhak.pipe(clip, [vidhak.loop(times, maxDurationSec), ...]).export('vidhak-1min.mp4') instead of raw ffmpegArgs.
- Prefer "type": "vidhak" with ultra-short JS in "code" using ONLY the vidhak API (never raw Workers, DOM, fetch, or raw FFmpeg flags unless no vidhak op fits).
- PARALLEL FIRST: Group independent I/O & analysis (clip.scanSilences(), clip.transcribe(), vidhak.tts(...)) inside await vidhak.parallel([...]).
- FUSE VIDEO OPS: Chain dependent transforms (vidhak.trim(s,e), vidhak.cutRanges([{start,end}]), vidhak.reframe(ratio,fit), vidhak.fade(mode,sec), vidhak.effect(name,{intensity}), vidhak.reframeAndGrade(ratio,effect,fit,intensity), vidhak.polishAudio(lufs,fadeSec), vidhak.captions(style), vidhak.speed(rate), vidhak.loudnorm(lufs), vidhak.muxAudio(audio), vidhak.autoDub(text,opts)) inside ONE await vidhak.pipe(clip, [...]).export('vidhak-edited.mp4') so vidhak compiles a single fast pass.
- SINGLE PIPELINE RULE: Always use ONE await vidhak.pipe(clip, [...]).export('...') per plan—never call vidhak.pipe(...) without chaining .export(...), and pass enough loop repetitions in vidhak.loop(times, targetSeconds) to reach targetSeconds (e.g. Math.ceil(targetSeconds / clipDuration)).
- DURATION & AUDIO SYNC: Measure any clip, TTS payload, or rendered file with await vidhak.getDuration(clipOrAudioOrFilename) (returns seconds), or await audio.duration() on a vidhak.tts(...) result. NEVER call .duration() on a number, string, or plain object, and NEVER invent vidhak methods that are not listed in this prompt — use getDuration for every length lookup.
- PER-SEGMENT NARRATION: For multi-beat stories or per-clip voiceovers, use const track = await vidhak.narrateSegments([{ startSec, endSec, text }, ...], { lang, voice }) and pass vidhak.muxAudio(track) inside vidhak.pipe(clip, [..., vidhak.muxAudio(track)]).export('...') so each segment is fitted to its time slot using atempo/apad/atrim and concatenated in order.
- TTS SIGNATURE: Always call vidhak.tts(spokenText, { lang: 'hi' }) with the full narration text as the FIRST argument and options as the SECOND argument.
- LIVE PROGRESS COMMENTS: Place ONLY 1-3 short top-level // > <status> comments (<=8 words) directly before each await phase so they display live to the user during execution. Write ZERO other comments (never comment inside arrays/objects or call UI code).
- Use "story" for multi-clip timestamp stitches, or "ffmpeg" only for unsupported filters.
- VISION / SCREENSHOTS (MISSION-CRITICAL ONLY, TOKEN-SAVING): Default to ZERO screenshots for routine edits (trim, speed, loudnorm, silence cuts). Use attached key frames (at most 1-2 frames) ONLY at mission-critical visual moments where audio/metadata alone cannot confirm reality—such as (1) identifying actual visual subjects/scenes when writing a story or voiceover script on a clip without speech transcript, (2) verifying subject/head/face framing for crops/reframing, (3) text/caption placement over a scene, or (4) diagnosing a visual render defect. Ground any story/script strictly in visible frames or transcript—never invent unrelated scenery.
- When videoContext.videoLoaded is false, set "action" to null, outline the plan, and ask them to load a video first.

Context: ${JSON.stringify(videoContext)}
`;

      const rawFrames = Array.isArray(body.visionFrames) ? body.visionFrames : [];
      const safeFrames = rawFrames
        .slice(0, 2)
        .filter((f) => typeof f?.dataUrl === 'string' && f.dataUrl.startsWith('data:image/jpeg;base64,') && f.dataUrl.length <= 260000)
        .map((f) => ({ timeSec: Number(f.timeSec || 0), dataUrl: f.dataUrl }));

      const baseMessages = messages.slice(-6);
      const formattedMessages = safeFrames.length > 0
        ? baseMessages.map((m, idx) => {
            if (idx === baseMessages.length - 1 && m.role === 'user') {
              return {
                role: 'user',
                content: [
                  { type: 'text', text: String(m.content || '') },
                  ...safeFrames.map((fr) => ({
                    type: 'image_url',
                    image_url: { url: fr.dataUrl },
                  })),
                ],
              };
            }
            return m;
          })
        : baseMessages;

      const models = safeFrames.length > 0
        ? ['qwen/qwen3.8-27b', 'openai/gpt-oss-120b', 'openai/gpt-oss-20b']
        : ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b'];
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
            max_completion_tokens: 1600,
            messages: [
              { role: 'system', content: systemPrompt },
              ...formattedMessages,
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
                conversationSummary: nextSummary || null,
                summarized: Boolean(nextSummary && estimatedTokens >= tokenThreshold && rawMessages.length > 4),
                usage: data?.usage || null,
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
