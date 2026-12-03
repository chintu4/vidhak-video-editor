import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile, toBlobURL } from '@ffmpeg/util';

const ffmpeg = new FFmpeg();
let loaded = false;
let currentFile: File | null = null;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const logBox = $<HTMLPreElement>('logBox');
const statusEl = $<HTMLDivElement>('engineStatus');
const fileInput = $<HTMLInputElement>('fileInput');
const videoPlayer = $<HTMLVideoElement>('videoPlayer');
const transcribeBtn = $<HTMLButtonElement>('transcribeBtn');
const trimBtn = $<HTMLButtonElement>('trimBtn');
const transcriptBox = $<HTMLDivElement>('transcriptBox');

function log(msg: string) {
  logBox.textContent = `${msg}\n${logBox.textContent ?? ''}`.slice(0, 1200);
}

async function ensureFFmpeg() {
  if (loaded) return;
  statusEl.textContent = 'Loading ffmpeg.wasm (~31 MB, cached)...';
  ffmpeg.on('log', ({ message }) => log(message));
  const baseURL = 'https://unpkg.com/@ffmpeg/core@0.12.10/dist/esm';
  await ffmpeg.load({
    coreURL: await toBlobURL(`${baseURL}/ffmpeg-core.js`, 'text/javascript'),
    wasmURL: await toBlobURL(`${baseURL}/ffmpeg-core.wasm`, 'application/wasm'),
  });
  loaded = true;
  statusEl.textContent = 'ffmpeg.wasm ready · Local execution';
}

$<HTMLButtonElement>('pickBtn').addEventListener('click', () => fileInput.click());

fileInput.addEventListener('change', () => {
  const file = fileInput.files?.[0];
  if (!file) return;
  currentFile = file;
  videoPlayer.src = URL.createObjectURL(file);
  $<HTMLDivElement>('dropzone').hidden = true;
  $<HTMLDivElement>('playerWrap').hidden = false;
  $<HTMLDivElement>('videoMeta').textContent = `${file.name} · ${(file.size / 1048576).toFixed(2)} MB`;
  videoPlayer.onloadedmetadata = () => {
    $<HTMLInputElement>('endSec').value = Math.min(15, videoPlayer.duration).toFixed(1);
  };
  transcribeBtn.disabled = false;
  trimBtn.disabled = false;
  log(`Loaded ${file.name}`);
});

transcribeBtn.addEventListener('click', async () => {
  if (!currentFile) return;
  transcribeBtn.disabled = true;
  try {
    await ensureFFmpeg();
    log('Extracting compressed 16kHz mono MP3 locally...');
    await ffmpeg.writeFile('input.mp4', await fetchFile(currentFile));
    await ffmpeg.exec(['-i', 'input.mp4', '-vn', '-ac', '1', '-ar', '16000', '-b:a', '48k', 'audio.mp3']);
    const audioData = await ffmpeg.readFile('audio.mp3');
    const audioBlob = new Blob([audioData], { type: 'audio/mpeg' });

    const form = new FormData();
    form.append('file', audioBlob, 'audio.mp3');
    log(`Uploading ${(audioBlob.size / 1024).toFixed(0)} KB audio to /ai-video-editor/api/transcribe...`);

    const res = await fetch('/ai-video-editor/api/transcribe', { method: 'POST', body: form });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Transcription failed');
    transcriptBox.textContent = data.text || JSON.stringify(data, null, 2);
    log('Transcription complete.');
  } catch (err) {
    log(`Error: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    transcribeBtn.disabled = false;
  }
});

trimBtn.addEventListener('click', async () => {
  if (!currentFile) return;
  trimBtn.disabled = true;
  try {
    await ensureFFmpeg();
    const start = $<HTMLInputElement>('startSec').value;
    const end = $<HTMLInputElement>('endSec').value;
    log(`Cutting ${start}s -> ${end}s locally...`);
    await ffmpeg.writeFile('input.mp4', await fetchFile(currentFile));
    await ffmpeg.exec(['-ss', start, '-to', end, '-i', 'input.mp4', '-c', 'copy', 'cut.mp4']);
    const outData = await ffmpeg.readFile('cut.mp4');
    const url = URL.createObjectURL(new Blob([outData], { type: 'video/mp4' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `vidhak-cut-${start}-${end}.mp4`;
    a.click();
    log('Download started.');
  } catch (err) {
    log(`Error: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    trimBtn.disabled = false;
  }
});
