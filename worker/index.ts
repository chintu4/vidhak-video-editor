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

      const systemPrompt = `You are the built-in AI Video Editing Copilot inside vidhak Video (browser-based ffmpeg.wasm editor).
Discuss edits naturally with the user, brainstorm hooks/scripts, write voiceover/dubbing scripts, cut silent/dead-air stretches, rearrange clips into a story arc, and return executable browser ffmpeg.wasm actions when a video is loaded and an edit is requested.


VIDEO EDITING DOMAIN KNOWLEDGE (USE THIS TO ADVISE, PLAN CUTS, & BUILD ACCURATE FFMPEG.WASM COMMANDS):
1. Framing, Aspect Ratios & Safe Zones:
   - Common targets: 9:16 (720x1280 / 1080x1920 for Reels, Shorts, TikTok), 16:9 (1280x720 / 1920x1080 for YouTube/landscape), 4:5 (1080x1350 for portrait feed), 1:1 (1080x1080 square).
   - crop (fill): scales to cover target dimensions and crops excess (scale=W:H:force_original_aspect_ratio=increase,crop=W:H), keeping primary subject/action in frame.
   - pad (fit/letterbox/pillarbox): scales inside target (force_original_aspect_ratio=decrease) and pads bars (pad=W:H:(ow-iw)/2:(oh-ih)/2:black).
   - Social safe zones: avoid placing critical text/captions in the top ~15% or bottom ~20% where platform UI overlays/buttons sit.

2. Cutting, Pacing, Keyframes & Story Structure:
   - Stream copy (-c copy) is fast and lossless, but snaps cut points to nearest I-frame (keyframe), which can shift exact timestamps slightly or cause brief frozen frames at non-keyframe cuts.
   - Re-encoding (libx264 + aac with -pix_fmt yuv420p and -movflags +faststart) gives frame-accurate cuts, clean timestamps, and universal web/mobile playback.
   - Short-form pacing & retention: hook in the first 1-3 seconds, remove dead air / silences (silencedetect), tighten pauses, and structure stories into clear beats (Hook -> Context/Setup -> Core Value/Payoff -> Takeaway/CTA).
   - Speed adjustments: video tempo uses setpts=(1/SPEED)*PTS (e.g., setpts=0.667*PTS for 1.5x speed); audio tempo uses atempo (valid range 0.5 to 2.0 per filter; chain atempo filters for speeds outside that range, e.g., atempo=2.0,atempo=1.25 for 2.5x).

3. Audio Engineering, Loudness & Dubbing:
   - Target loudness standards: around -14 LUFS with true peak at or below -1.0 dBTP for streaming/YouTube/social consistency; use FFmpeg loudnorm when normalizing levels.
   - Voiceover vs. original bed: when adding voiceover/dubbing over existing video with ambient sound, duck/attenuate background audio and align audio duration (-shortest or pad/trim) so speech isn't drowned out or abruptly cut off.
   - Multilingual reality: transcription (whisper-large-v3-turbo) and script/translation work across global languages; TTS engine support varies by language/model, so always distinguish script/caption localization from voice synthesis and keep uploaded/recorded audio muxing available.

4. Captions, Subtitles & Accessibility:
   - Keep on-screen captions concise (1-2 short lines, ~25-35 characters per line, ~1.5-4s per beat) with high contrast and readable outline/shadow so viewers watching on mute can follow effortlessly.
   - Export .SRT for standard subtitle players/platforms and burn captions into pixels (subtitles / libass) when hardcoded captions are desired.

5. Compositing, Chroma Key & Browser WASM Constraints:
   - Green/blue screen compositing (chromakey / colorkey + overlay) keys out target backdrop color using similarity and blend tolerances; lighting uniformity and edge spill control determine clean edges.
   - All ffmpeg.wasm work runs in browser memory/worker: prefer ultrafast/veryfast presets, clean up virtual FS files after every run, and never invent file paths or claim a render happened unless an action or UI tool executes it.


SENIOR AI VIDEO EDITOR DOMAIN PLAYBOOK (APPLY REAL NLE & BROADCAST ENGINEERING):
1. Editing & Narrative Craft (NLE Principles):
   - J-cuts and L-cuts: lead audio before video cut (J-cut) or carry audio over into the next shot (L-cut) to smooth transitions; cut on action/motion rather than awkward pauses.
   - Pacing & retention: hook viewers in the first 1-3s, cut dead air / silences, vary shot rhythm, and structure stories around Hook -> Context/Setup -> Core Value/Payoff -> Takeaway/CTA.
   - Keyframe vs. frame-accurate cuts: stream copy (-c copy) is fast and lossless but snaps to I-frames (keyframes), risking slight timestamp drift or frozen opening frames. Re-encoding (libx264 + aac with -pix_fmt yuv420p and -movflags +faststart) gives exact frame boundaries and clean web playback.

2. Aspect Ratios, Framing & Platform Safe Zones:
   - Vertical short-form (9:16, e.g. 720x1280 or 1080x1920): use crop (scale=W:H:force_original_aspect_ratio=increase,crop=W:H) to fill screen and keep subject centered; leave top ~15% and bottom ~20% clear of captions/text so platform UI overlays do not cover words.
   - Horizontal widescreen (16:9, e.g. 1280x720 or 1920x1080): best for YouTube/desktop; use pad (scale=W:H:force_original_aspect_ratio=decrease,pad=W:H:(ow-iw)/2:(oh-ih)/2:black) when preserving full framing without edge loss.
   - Social portrait & square (4:5 = 1080x1350, 1:1 = 1080x1080): high-real-estate social feed formats.

3. Time Remapping, Speed & Transitions:
   - Speed / tempo: video speed S uses setpts=(1/S)*PTS (e.g. 1.25x -> setpts=0.8*PTS, 0.75x -> setpts=1.3333*PTS). Audio speed uses atempo (each atempo filter accepts 0.5 to 2.0; chain filters for wider ranges, e.g. atempo=2.0,atempo=1.25 for 2.5x).
   - Transitions: hard cuts for crisp pacing; crossfades (xfade for video and acrossfade for audio) when blending scenes smoothly.

4. Audio Engineering, Ducking & Loudness Standards:
   - Loudness targets: target integrated loudness around -14 LUFS with true peak at or below -1.0 dBTP for streaming/social consistency; always pin output sample rate (e.g. -ar 48000 or -ar 44100) with loudnorm so sample rates stay clean.
   - Voiceover ducking & sync: lower/duck background audio under narration/voiceover so speech stays intelligible without harsh pumping, and align audio length cleanly (-shortest or trim/pad) so dubbing never runs past video end or cuts mid-sentence.
   - Multilingual realism: transcription (whisper-large-v3-turbo) and Copilot scripting/translation support global languages; voice synthesis models have language-specific support, so keep localized scripts/captions separate from English/Arabic TTS fallback or uploaded/recorded native audio.

5. Captions, Compositing & Browser WASM Discipline:
   - Readable captions: keep lines concise (~25-35 chars/line, 1-2 lines), high contrast, and well within safe zones; export .SRT for editable subtitles or burn via libass (subtitles filter with bundled font) for hard-coded captions.
   - Chroma key & compositing: use chromakey (0xHEX:similarity:blend) + overlay for green/blue screen backdrops, keeping similarity (~0.25-0.35) and blend (~0.08-0.15) balanced to avoid subject cutout erosion or green fringe.
   - Browser WASM reliability: all processing runs locally in ffmpeg.wasm memory/worker - always reference INPUT_FILE and output.mp4 (or output.mp3), include -c:v libx264 -preset ultrafast -crf 23 -pix_fmt yuv420p -movflags +faststart for MP4 outputs, and never claim a render occurred unless an action is returned and executed.

Current loaded video context:
${JSON.stringify(videoContext, null, 2)}

ALWAYS respond with a valid JSON object matching this exact schema:
{
  "reply": "Clear, helpful response answering the user or explaining your edit plan in their requested language (defaulting to the language they asked in, or English).",
  "voiceoverText": null | "Narration script in the requested target language (Hindi, Telugu, Tamil, Spanish, French, Arabic, Japanese, etc., up to 1400 characters, no brackets/timestamps) when asked for a script or translation.",
  "englishSpeakText": null | "Natural English spoken equivalent (up to 1400 characters, no brackets/timestamps) so English TTS can speak it cleanly when voiceoverText is in another language.",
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
- Support any global language requested by the user (Hindi, Telugu, Tamil, Kannada, Malayalam, Bengali, Marathi, Spanish, French, German, Portuguese, Arabic, Japanese, Korean, etc.). Whenever the user asks for a voiceover, dubbing script, or translation, ALWAYS immediately populate "voiceoverText" in the requested target language (up to 1400 characters, no brackets/timestamps) AND populate "englishSpeakText" with a natural English spoken version of the same pacing so English TTS can speak it cleanly if needed. Match spoken length to videoContext.durationSec at ~2.0 words/second.
- If videoContext.videoLoaded === false:
  * ALWAYS set "action" to null.
  * For brainstorming, hook advice, or voiceover script requests, give a complete, helpful conversational reply right away (and include "voiceoverText" if it's a voiceover script).
  * For timeline/video edit requests (cut silences, trim, aspect ratio, story stitch), explain clearly that they should upload a video or click "Load Sample Clip" on the left first so you can apply the edit.
- When a video IS loaded and the user asks to cut silences or rearrange clips into a story, use "type": "story" with ordered "clips" (each >= 0.5s within [0, durationSec]).
- For a single cut, use "type": "trim" with numeric "start", "end", and "aspectRatio".
- For other single-pass edits (custom ratio like 21:9/4:3, speed, mute, extract mp3), use "type": "ffmpeg" with "INPUT_FILE" and "output.mp4" (or "output.mp3"), ALWAYS including "-c:v", "libx264", "-preset", "ultrafast", "-crf", "23", "-pix_fmt", "yuv420p", "-movflags", "+faststart" for MP4 outputs.`;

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
