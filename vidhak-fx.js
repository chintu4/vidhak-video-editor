(() => {
  const EFFECT_PRESETS = {
    bw: () => 'hue=s=0',
    grayscale: () => 'hue=s=0',
    noir: () => 'hue=s=0',
    warm: (amt) => `colorbalance=rs=${(0.12 * amt).toFixed(2)}:gs=${(0.04 * amt).toFixed(2)}:bs=${(-0.12 * amt).toFixed(2)}`,
    golden: (amt) => `colorbalance=rs=${(0.12 * amt).toFixed(2)}:gs=${(0.04 * amt).toFixed(2)}:bs=${(-0.12 * amt).toFixed(2)}`,
    cool: (amt) => `colorbalance=rs=${(-0.10 * amt).toFixed(2)}:gs=${(0.02 * amt).toFixed(2)}:bs=${(0.14 * amt).toFixed(2)}`,
    cinema: (amt) => `colorbalance=rs=${(-0.10 * amt).toFixed(2)}:gs=${(0.02 * amt).toFixed(2)}:bs=${(0.14 * amt).toFixed(2)}`,
    vintage: () => 'colorchannelmixer=.393:.769:.189:0:.349:.686:.168:0:.272:.534:.131',
    sepia: () => 'colorchannelmixer=.393:.769:.189:0:.349:.686:.168:0:.272:.534:.131',
    vivid: (amt) => `eq=contrast=${(1 + 0.2 * amt).toFixed(2)}:saturation=${(1 + 0.45 * amt).toFixed(2)}`,
    pop: (amt) => `eq=contrast=${(1 + 0.2 * amt).toFixed(2)}:saturation=${(1 + 0.45 * amt).toFixed(2)}`,
    blur: (amt) => `gblur=sigma=${(1.5 + 4.5 * amt).toFixed(1)}`,
    soft: (amt) => `gblur=sigma=${(1.5 + 4.5 * amt).toFixed(1)}`,
    sharpen: (amt) => `unsharp=5:5:${(0.6 + 1.4 * amt).toFixed(2)}:5:5:0.0`,
    crisp: (amt) => `unsharp=5:5:${(0.6 + 1.4 * amt).toFixed(2)}:5:5:0.0`,
  };

  window.VidhakFxModule = {
    compileEffect(name, opts = {}) {
      const key = String(name || '').trim().toLowerCase();
      const amt = Math.max(0.1, Math.min(1.0, Number(opts?.intensity ?? 0.6)));
      const fn = EFFECT_PRESETS[key];
      return fn ? fn(amt) : null;
    },
    compileFade(mode, sec, effDur) {
      const d = Math.max(0.1, Math.min(3.0, Number(sec) || 0.5));
      const m = ['in', 'out', 'both'].includes(String(mode)) ? String(mode) : 'both';
      const vf = [];
      const af = [];
      if (m === 'in' || m === 'both') {
        vf.push(`fade=t=in:st=0:d=${d}`);
        af.push(`afade=t=in:st=0:d=${d}`);
      }
      if (m === 'out' || m === 'both') {
        const outStart = effDur && effDur > d + 0.1 ? Number((effDur - d).toFixed(2)) : 0;
        vf.push(`fade=t=out:st=${outStart}:d=${d}`);
        af.push(`afade=t=out:st=${outStart}:d=${d}`);
      }
      return { vf, af };
    },
  };
})();
