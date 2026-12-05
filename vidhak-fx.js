export function buildFxFilter(op, { effDur = null, canProcessAudio = true } = {}) {
  const vf = [];
  const af = [];
  if (!op || typeof op !== 'object') return { vf, af };

  if (op.op === 'effect') {
    const amt = Math.max(0.1, Math.min(1.0, Number(op.opts?.intensity ?? 0.6)));
    const name = String(op.name || '').toLowerCase();
    if (name === 'bw' || name === 'grayscale' || name === 'noir') {
      vf.push('hue=s=0');
    } else if (name === 'warm' || name === 'golden') {
      vf.push(`colorbalance=rs=${(0.12 * amt).toFixed(2)}:gs=${(0.04 * amt).toFixed(2)}:bs=${(-0.12 * amt).toFixed(2)}`);
    } else if (name === 'cool' || name === 'cinema') {
      vf.push(`colorbalance=rs=${(-0.10 * amt).toFixed(2)}:gs=${(0.02 * amt).toFixed(2)}:bs=${(0.14 * amt).toFixed(2)}`);
    } else if (name === 'vintage' || name === 'sepia') {
      vf.push('colorchannelmixer=.393:.769:.189:0:.349:.686:.168:0:.272:.534:.131');
    } else if (name === 'vivid' || name === 'pop') {
      vf.push(`eq=contrast=${(1 + 0.2 * amt).toFixed(2)}:saturation=${(1 + 0.45 * amt).toFixed(2)}`);
    } else if (name === 'blur' || name === 'soft') {
      const sigma = (1.5 + 4.5 * amt).toFixed(1);
      vf.push(`gblur=sigma=${sigma}`);
    } else if (name === 'sharpen' || name === 'crisp') {
      vf.push('unsharp=5:5:0.8:5:5:0.0');
    } else if (name === 'vignette') {
      vf.push('vignette=PI/4');
    }
  } else if (op.op === 'fade') {
    const d = Math.max(0.1, Math.min(3.0, Number(op.sec) || 0.5));
    if (op.mode === 'in' || op.mode === 'both') {
      vf.push(`fade=t=in:st=0:d=${d}`);
      if (canProcessAudio) af.push(`afade=t=in:st=0:d=${d}`);
    }
    if (op.mode === 'out' || op.mode === 'both') {
      const outStart = effDur && effDur > d + 0.1 ? Number((effDur - d).toFixed(2)) : 0;
      vf.push(`fade=t=out:st=${outStart}:d=${d}`);
      if (canProcessAudio) af.push(`afade=t=out:st=${outStart}:d=${d}`);
    }
  }

  return { vf, af };
}
