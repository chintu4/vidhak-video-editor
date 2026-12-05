// --- Worker-native Edge TTS (Unofficial, Sec-MS-GEC v2) ---
const EDGE_READALOUD_BASE = 'speech.platform.bing.com/consumer/speech/synthesize/readaloud';
const EDGE_TRUSTED_CLIENT_TOKEN = '6A5AA1D4EAFF4E9FB37E23D68491D6F4';
const EDGE_SYNTHESIS_URL = `https://${EDGE_READALOUD_BASE}/edge/v1`;
const EDGE_CHROMIUM_FULL_VERSION = '143.0.3650.75';
const EDGE_CHROMIUM_MAJOR_VERSION = '143';
const EDGE_SEC_MS_GEC_VERSION = `2-${EDGE_CHROMIUM_FULL_VERSION}`;
const EDGE_WIN_EPOCH_SECONDS = 11644473600;
const EDGE_TOKEN_WINDOW_SECONDS = 300;

const EDGE_SHA256_INITIAL = [
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
  0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
];
const EDGE_SHA256_PREFIX_STATE = [
  0xfd9fbea2, 0x91243ce7, 0xbe499094, 0xcd2e1e0a,
  0x6c006f49, 0x04bd35ab, 0xfeb0a7e4, 0x03effbd2,
];
const EDGE_SHA256_PREFIX_SCHEDULE = [
  0xeb24bf9e, 0x1558691f, 0xa0c09ee2, 0x0cfa32ba,
  0xa622ee8c, 0xd1dd9491, 0xc0dd25a0, 0xf9e70ab6,
  0xf0c31573, 0x7058ce4e, 0x7188e606, 0x00e5ab33,
  0xd258b060, 0x72766564,
];
const EDGE_SHA256_ROUND_CONSTANTS = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];
const EDGE_SHA256_ROUND_14_ADJUSTMENT = 0xc9dc06a7;
const EDGE_SHA256_PREFIX_BLOCK_CONSTANTS = EDGE_SHA256_ROUND_CONSTANTS.map((c, i) => (i === 14 ? EDGE_SHA256_ROUND_14_ADJUSTMENT : c));
const EDGE_SHA256_SIGMA0_ADJUSTMENT = 0x059c0b80;
const EDGE_SHA256_SIGMA1_ADJUSTMENT = 0x000b92c0;
const EDGE_CS64_COEFFICIENTS = [
  [0xe82e91b1, 0xb32700d0], [0x44de24c6, 0x88dff51d], [0x3beb65bc, 0x29514038],
  [0xc89c5933, 0xb328cbdf], [0x8d1ec211, 0xd405b4d5], [0x314ef5d5, 0x26e55f3c],
  [0xe92491b1, 0x607801c6], [0xf0a5b9d5, 0x82b2c1fb], [0x06064cf3, 0xfa51a3da],
  [0xda79fa60, 0x207cc464], [0xbed20560, 0x3c3c74f3], [0x89f9c9f8, 0xd2d14b61],
  [0x35fa38c6, 0xbb04a2c1], [0xcb49e3c6, 0xc5626167],
];
const EDGE_CS64_FACTOR = 0x82893933;
const EDGE_CS64_ADJUSTMENT0 = 0xf2f90b1a;
const EDGE_CS64_ADJUSTMENT1 = 0x0b1a0000;

function edgeRotr(v, b) { return ((v >>> b) | (v << (32 - b))) >>> 0; }
function edgeRol16(v) { return ((v << 16) | (v >>> 16)) >>> 0; }
function edgeSigma0(v) { return (edgeRotr(v, 7) ^ edgeRotr(v, 18) ^ (v >>> 3)) >>> 0; }
function edgeSigma1(v) { return (edgeRotr(v, 17) ^ edgeRotr(v, 19) ^ (v >>> 10)) >>> 0; }

function edgeExpandSchedule(words, firstWord = 16) {
  for (let i = firstWord; i < 64; i += 1) {
    words[i] = (edgeSigma1(words[i - 2]) + words[i - 7] + edgeSigma0(words[i - 15]) + words[i - 16]) >>> 0;
  }
}

function edgeCompress(state, words, firstRound = 0) {
  const constants = firstRound === 14 ? EDGE_SHA256_PREFIX_BLOCK_CONSTANTS : EDGE_SHA256_ROUND_CONSTANTS;
  let [a, b, c, d, e, f, g, h] = state;
  for (let i = firstRound; i < 64; i += 1) {
    const t1 = (h + (edgeRotr(e, 6) ^ edgeRotr(e, 11) ^ edgeRotr(e, 25)) + (g ^ (e & (f ^ g))) + constants[i] + words[i]) >>> 0;
    const t2 = ((edgeRotr(a, 2) ^ edgeRotr(a, 13) ^ edgeRotr(a, 22)) + ((a & b) | (c & (a | b)))) >>> 0;
    h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
  }
  return [a, b, c, d, e, f, g, h];
}

function edgePrefixBlockState(payload) {
  const words = new Array(14).fill(0);
  words.push((payload[0] << 16) | (payload[1] << 8) | payload[2]);
  words.push(((payload[3] << 24) | (payload[4] << 16) | (payload[5] << 8) | payload[6]) >>> 0);
  for (let i = 16; i < 30; i += 1) {
    let v = EDGE_SHA256_PREFIX_SCHEDULE[i - 16] + (i === 16 ? ((edgeSigma1(words[14]) ^ EDGE_SHA256_SIGMA1_ADJUSTMENT) >>> 0) : edgeSigma1(words[i - 2]));
    if (i >= 21) v += words[i - 7];
    if (i === 29) v += (edgeSigma0(words[14]) ^ EDGE_SHA256_SIGMA0_ADJUSTMENT) >>> 0;
    words.push(v >>> 0);
  }
  words.push((edgeSigma1(words[28]) + words[23] + edgeSigma0(words[15]) + words[14] + EDGE_SHA256_ROUND_14_ADJUSTMENT - EDGE_SHA256_ROUND_CONSTANTS[14]) >>> 0);
  edgeExpandSchedule(words, 31);
  const working = edgeCompress(EDGE_SHA256_PREFIX_STATE, words, 14);
  return EDGE_SHA256_INITIAL.map((v, i) => (v + working[i]) >>> 0);
}

function edgeSha256Digest(payload) {
  const messageLength = 57 + payload.length;
  const zeroPadding = (((55 - messageLength) % 64) + 64) % 64;
  const tail = new Uint8Array(payload.length - 7 + 1 + zeroPadding + 8);
  tail.set(payload.subarray(7));
  tail[payload.length - 7] = 0x80;
  const tailView = new DataView(tail.buffer);
  const bitLength = messageLength * 8;
  tailView.setUint32(tail.length - 8, Math.floor(bitLength / 4294967296));
  tailView.setUint32(tail.length - 4, bitLength >>> 0);
  let state = edgePrefixBlockState(payload);
  for (let offset = 0; offset < tail.length; offset += 64) {
    const words = [];
    for (let i = 0; i < 16; i += 1) words.push(tailView.getUint32(offset + i * 4));
    edgeExpandSchedule(words);
    const working = edgeCompress(state, words);
    state = state.map((v, i) => (v + working[i]) >>> 0);
  }
  const digest = new Uint8Array(32);
  const digestView = new DataView(digest.buffer);
  state.forEach((v, i) => digestView.setUint32(i * 4, v));
  return digest;
}

function edgeCs64Digest(payload, digest) {
  const digestView = new DataView(digest.buffer, digest.byteOffset, digest.byteLength);
  const keyA = (digestView.getUint32(0, true) | 1) >>> 0;
  const keyB = (digestView.getUint32(4, true) | 1) >>> 0;
  const factors = [Math.imul(keyA, EDGE_CS64_FACTOR) >>> 0, Math.imul(keyB, EDGE_CS64_FACTOR) >>> 0];
  const terms = EDGE_CS64_COEFFICIENTS.map(([c], i) => Math.imul(c, factors[i % 2]) >>> 0);
  const offsets = EDGE_CS64_COEFFICIENTS.map(([, o]) => o);
  const byteLength = Math.ceil((payload.length + 1) / 8) * 8;
  const bytes = new Uint8Array(byteLength);
  bytes.set(payload, 1);
  const view = new DataView(bytes.buffer);
  for (let offset = 0, idx = 0; offset < byteLength; offset += 4, idx += 1) {
    const word = view.getUint32(offset, true);
    const even = idx % 2 === 0;
    let term = Math.imul(word, even ? keyA : keyB);
    let off = Math.imul(edgeRol16(word), even ? 0xef0569fb : 0xc31713db);
    if (idx === 0) {
      term += Math.imul(EDGE_CS64_ADJUSTMENT0, factors[0]);
      off += EDGE_CS64_ADJUSTMENT1;
    }
    terms.push(term >>> 0);
    offsets.push(off >>> 0);
  }
  let swapAcc = 0, swapLast = 0, state = 0, acc = 0;
  for (let i = 0; i < terms.length; i += 2) {
    const x = terms[i], y = terms[i + 1];
    let q = Math.imul(edgeRol16((offsets[i] + x) >>> 0), 0x76f50f34) >>> 0;
    swapAcc = (swapAcc + Math.imul(edgeRol16(q), 0xc3efea97) + q) >>> 0;
    q = Math.imul(edgeRol16((offsets[i + 1] + y) >>> 0), 0x1881ce3c) >>> 0;
    swapLast = (Math.imul(edgeRol16(q), 0x35bd1ec9) + q) >>> 0;
    swapAcc = (swapAcc + swapLast) >>> 0;
    state = (Math.imul(state, keyA) + x) >>> 0;
    state = Math.imul(edgeRol16(state), 0xcf98b111) >>> 0;
    state = Math.imul(edgeRol16(state), 0x87085b9f) >>> 0;
    state = Math.imul(edgeRol16(state), 0x12ceb96d) >>> 0;
    state = Math.imul(edgeRol16(state), 0x257e1d83) >>> 0;
    acc = (acc + state) >>> 0;
    let t = (Math.imul(state, keyB) + y) >>> 0;
    t = Math.imul(edgeRol16(t), 0xa27416f5) >>> 0;
    t = Math.imul(edgeRol16(t), 0xd38396ff) >>> 0;
    t = Math.imul(edgeRol16(t), 0x7c932b89) >>> 0;
    state = Math.imul(edgeRol16(t), 0xbfa49f69) >>> 0;
    acc = (acc + state) >>> 0;
  }
  return [(swapLast ^ state) >>> 0, (swapAcc ^ acc) >>> 0];
}

function edgeToHex(bytes) {
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
}

function generateEdgeSecMsGec(unixSeconds = Date.now() / 1000) {
  let ticks = unixSeconds + EDGE_WIN_EPOCH_SECONDS;
  ticks -= ticks % EDGE_TOKEN_WINDOW_SECONDS;
  ticks *= 1e7;
  const payload = new TextEncoder().encode(`${ticks.toFixed(0)}${EDGE_TRUSTED_CLIENT_TOKEN}`);
  const digest = edgeSha256Digest(payload);
  const checksum = new Uint8Array(8);
  const checksumView = new DataView(checksum.buffer);
  edgeCs64Digest(payload, digest).forEach((w, i) => checksumView.setUint32(i * 4, w, true));
  return `${edgeToHex(checksum)}-${edgeToHex(digest)}`;
}

function escapeXmlForEdge(text) {
  return String(text || '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, ' ')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function normalizeEdgeVoiceName(shortVoice) {
  const trimmed = String(shortVoice || '').trim();
  const shortMatch = /^([a-z]{2,})-([A-Z]{2,})-(.+Neural)$/.exec(trimmed);
  if (!shortMatch) return trimmed;
  const [, lang, region, name] = shortMatch;
  return `Microsoft Server Speech Text to Speech Voice (${lang}-${region}, ${name})`;
}

function resolveEdgeVoice(lang, requestedVoice, rawText) {
  const v = String(requestedVoice || '').trim();
  if (/^[a-z]{2,}-[A-Z]{2,}-.+Neural$/i.test(v)) return v;
  const isFemale = ['autumn', 'diana', 'hannah', 'lulwa', 'noura', 'aisha', 'swara', 'shruti', 'pallavi', 'ava'].includes(v.toLowerCase());
  const l = String(lang || '').toLowerCase();
  if (/^hi\b|hindi/.test(l) || /[\u0900-\u097F]/.test(rawText)) {
    return isFemale ? 'hi-IN-SwaraNeural' : 'hi-IN-MadhurNeural';
  }
  if (/^te\b|telugu/.test(l) || /[\u0C00-\u0C7F]/.test(rawText)) {
    return isFemale ? 'te-IN-ShrutiNeural' : 'te-IN-MohanNeural';
  }
  if (/^ta\b|tamil/.test(l) || /[\u0B80-\u0BFF]/.test(rawText)) {
    return isFemale ? 'ta-IN-PallaviNeural' : 'ta-IN-ValluvarNeural';
  }
  if (/^ar\b|arabic/.test(l) || /[\u0600-\u06FF]/.test(rawText)) {
    return isFemale ? 'ar-SA-ZariyahNeural' : 'ar-SA-HamedNeural';
  }
  if (/^es\b|spanish/.test(l)) {
    return isFemale ? 'es-ES-ElviraNeural' : 'es-ES-AlvaroNeural';
  }
  if (/^fr\b|french/.test(l)) {
    return isFemale ? 'fr-FR-DeniseNeural' : 'fr-FR-HenriNeural';
  }
  if (/^de\b|german/.test(l)) {
    return isFemale ? 'de-DE-KatjaNeural' : 'de-DE-ConradNeural';
  }
  if (/^ja\b|japanese/.test(l) || /[\u3040-\u30FF]/.test(rawText)) {
    return isFemale ? 'ja-JP-NanamiNeural' : 'ja-JP-KeitaNeural';
  }
  return isFemale ? 'en-US-AvaMultilingualNeural' : 'en-US-AndrewMultilingualNeural';
}

async function synthesizeEdgeTts(text, shortVoice) {
  const secMsGec = generateEdgeSecMsGec();
  const connectionId = crypto.randomUUID().replace(/-/g, '');
  const muidBytes = new Uint8Array(16);
  crypto.getRandomValues(muidBytes);
  const muid = edgeToHex(muidBytes);

  const wsUrl = new URL(EDGE_SYNTHESIS_URL);
  wsUrl.searchParams.set('TrustedClientToken', EDGE_TRUSTED_CLIENT_TOKEN);
  wsUrl.searchParams.set('Sec-MS-GEC', secMsGec);
  wsUrl.searchParams.set('Sec-MS-GEC-Version', EDGE_SEC_MS_GEC_VERSION);
  wsUrl.searchParams.set('ConnectionId', connectionId);

  const upgradeRes = await fetch(wsUrl.toString(), {
    headers: {
      'User-Agent': `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${EDGE_CHROMIUM_MAJOR_VERSION}.0.0.0 Safari/537.36 Edg/${EDGE_CHROMIUM_MAJOR_VERSION}.0.0.0`,
      'Accept-Language': 'en-US,en;q=0.9',
      'Accept-Encoding': 'gzip, deflate, br, zstd',
      Pragma: 'no-cache',
      'Cache-Control': 'no-cache',
      'Sec-WebSocket-Version': '13',
      Upgrade: 'websocket',
      Cookie: `muid=${muid};`,
    },
  });

  if (upgradeRes.status !== 101 || !upgradeRes.webSocket) {
    throw new Error(`Edge TTS WebSocket upgrade failed (HTTP ${upgradeRes.status})`);
  }

  const ws = upgradeRes.webSocket;
  const fullVoice = normalizeEdgeVoiceName(shortVoice);
  const requestId = crypto.randomUUID().replace(/-/g, '');
  const ts = new Date().toISOString().replace(/[-:.]/g, '').slice(0, -1);

  return await new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;

    const finish = (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      try { ws.close(); } catch {}
      if (err) {
        reject(err instanceof Error ? err : new Error(String(err)));
        return;
      }
      if (totalBytes === 0) {
        reject(new Error('Edge TTS returned empty audio stream'));
        return;
      }
      const out = new Uint8Array(totalBytes);
      let offset = 0;
      for (const c of chunks) {
        out.set(c, offset);
        offset += c.byteLength;
      }
      resolve(out);
    };

    const timeout = setTimeout(() => finish(new Error('Edge TTS timed out')), 25000);

    ws.addEventListener('message', (event) => {
      if (settled) return;
      const data = event.data;
      if (typeof data === 'string') {
        if (data.includes('Path:turn.end')) {
          finish(null);
        }
        return;
      }
      const bytes = data instanceof Uint8Array
        ? data
        : (data instanceof ArrayBuffer ? new Uint8Array(data) : null);
      if (!bytes || bytes.byteLength < 2) return;
      const headerLen = (bytes[0] << 8) | bytes[1];
      if (bytes.byteLength < 2 + headerLen) return;
      const headerText = new TextDecoder().decode(bytes.subarray(2, 2 + headerLen));
      if (headerText.includes('Path:audio') && headerText.includes('audio/mpeg')) {
        const body = bytes.subarray(2 + headerLen);
        if (body.byteLength > 0) {
          chunks.push(body);
          totalBytes += body.byteLength;
        }
      }
    });

    ws.addEventListener('close', () => finish(totalBytes > 0 ? null : new Error('Edge TTS closed before audio completed')));
    ws.addEventListener('error', (e) => finish(new Error(e?.message || 'Edge TTS WebSocket error')));

    ws.accept();
    ws.send(
      `X-Timestamp:${ts}\r\n` +
      'Content-Type:application/json; charset=utf-8\r\n' +
      'Path:speech.config\r\n\r\n' +
      '{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":"false","wordBoundaryEnabled":"false"},"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}\r\n'
    );
    const ssml = `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='en-US'><voice name='${fullVoice}'><prosody pitch='+0Hz' rate='+0%' volume='+0%'>${escapeXmlForEdge(text)}</prosody></voice></speak>`;
    ws.send(
      `X-RequestId:${requestId}\r\n` +
      'Content-Type:application/ssml+xml\r\n' +
      `X-Timestamp:${ts}Z\r\n` +
      'Path:ssml\r\n\r\n' +
      ssml
    );
  });
}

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

    // 1b. AI Text-to-Speech proxy (Edge TTS Unofficial for multilingual/Hindi + Groq Orpheus V1 for English)
    if (url.pathname === '/ai-video-editor/api/tts' && request.method === 'POST') {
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
      const lang = String(body.language || body.lang || 'English').trim();
      const requestedVoice = String(body.voice || '').trim();
      const requestedProvider = String(body.provider || '').toLowerCase();
      const hasNonAscii = /[^\x00-\x7F]/.test(rawText);
      const isEnglishLang = /^en\b|^english$/i.test(lang);
      const isEdgeVoice = /^[a-z]{2,}-[A-Z]{2,}-.+Neural$/i.test(requestedVoice);
      const preferEdge = requestedProvider === 'edge' || isEdgeVoice || hasNonAscii || !isEnglishLang || !env.GROQ_API_KEY;

      if (!preferEdge && env.GROQ_API_KEY) {
        const englishVoices = ['troy', 'austin', 'daniel', 'autumn', 'diana', 'hannah'];
        const groqVoice = englishVoices.includes(requestedVoice.toLowerCase()) ? requestedVoice.toLowerCase() : 'troy';
        const upstream = await fetch('https://api.groq.com/openai/v1/audio/speech', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${env.GROQ_API_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: 'canopylabs/orpheus-v1-english',
            voice: groqVoice,
            input: rawText.slice(0, 195),
            response_format: 'wav',
          }),
        });
        if (upstream.ok) {
          return new Response(upstream.body, {
            status: 200,
            headers: {
              'Content-Type': 'audio/wav',
              'X-TTS-Provider': 'groq',
              'X-TTS-Voice': groqVoice,
              'Access-Control-Expose-Headers': 'X-TTS-Provider, X-TTS-Voice',
              'Cross-Origin-Resource-Policy': 'same-origin',
              'Cache-Control': 'no-store',
              ...corsHeaders,
            },
          });
        }
      }

      const edgeVoice = resolveEdgeVoice(lang, requestedVoice, rawText);
      try {
        const mp3Bytes = await synthesizeEdgeTts(rawText.slice(0, 2000), edgeVoice);
        return new Response(mp3Bytes, {
          status: 200,
          headers: {
            'Content-Type': 'audio/mpeg',
            'X-TTS-Provider': 'edge',
            'X-TTS-Voice': edgeVoice,
            'Access-Control-Expose-Headers': 'X-TTS-Provider, X-TTS-Voice',
            'Cross-Origin-Resource-Policy': 'same-origin',
            'Cache-Control': 'no-store',
            ...corsHeaders,
          },
        });
      } catch (edgeErr) {
        const msg = edgeErr instanceof Error ? edgeErr.message : String(edgeErr);
        return Response.json(
          { error: `Edge TTS synthesis failed (${edgeVoice}): ${msg}` },
          { status: 502, headers: corsHeaders }
        );
      }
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
