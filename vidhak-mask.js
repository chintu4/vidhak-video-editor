(() => {
  function estimateForegroundBox(videoEl) {
    const vw = Number(videoEl?.videoWidth || 0);
    const vh = Number(videoEl?.videoHeight || 0);
    if (!vw || !vh) {
      return { x: 0.2, y: 0.15, w: 0.6, h: 0.75, confidence: 'fallback' };
    }
    try {
      const cw = 96;
      const ch = Math.max(54, Math.round((vh / vw) * cw));
      const canvas = document.createElement('canvas');
      canvas.width = cw;
      canvas.height = ch;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(videoEl, 0, 0, cw, ch);
      const { data } = ctx.getImageData(0, 0, cw, ch);

      // Estimate center-weighted subject bounds via border-vs-center color/luma delta
      let borderR = 0, borderG = 0, borderB = 0, borderN = 0;
      for (let y = 0; y < ch; y++) {
        for (let x = 0; x < cw; x++) {
          if (x < 6 || x >= cw - 6 || y < 6 || y >= ch - 6) {
            const i = (y * cw + x) * 4;
            borderR += data[i];
            borderG += data[i + 1];
            borderB += data[i + 2];
            borderN++;
          }
        }
      }
      const bR = borderN ? borderR / borderN : 120;
      const bG = borderN ? borderG / borderN : 120;
      const bB = borderN ? borderB / borderN : 120;

      let minX = cw, maxX = 0, minY = ch, maxY = 0, hits = 0;
      for (let y = 2; y < ch - 2; y++) {
        for (let x = 2; x < cw - 2; x++) {
          const i = (y * cw + x) * 4;
          const dist = Math.abs(data[i] - bR) + Math.abs(data[i + 1] - bG) + Math.abs(data[i + 2] - bB);
          if (dist > 42) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
            hits++;
          }
        }
      }
      if (hits < 25 || maxX <= minX || maxY <= minY) {
        return { x: 0.2, y: 0.15, w: 0.6, h: 0.75, confidence: 'center-prior' };
      }
      return {
        x: Number(Math.max(0, minX / cw).toFixed(2)),
        y: Number(Math.max(0, minY / ch).toFixed(2)),
        w: Number(Math.min(1, (maxX - minX) / cw).toFixed(2)),
        h: Number(Math.min(1, (maxY - minY) / ch).toFixed(2)),
        confidence: 'luma-delta',
      };
    } catch {
      return { x: 0.2, y: 0.15, w: 0.6, h: 0.75, confidence: 'fallback' };
    }
  }

  window.VidhakMaskModule = {
    planBehindSubjectText(videoEl, text = '', opts = {}) {
      const subjectBox = estimateForegroundBox(videoEl);
      const start = Math.max(0, Number(opts?.start ?? 0.5));
      const end = Math.max(start + 0.5, Number(opts?.end ?? (start + 3.0)));
      const cleanText = String(text || 'TITLE').trim().slice(0, 48);
      return {
        layerMode: 'behind-subject',
        text: cleanText,
        start,
        end,
        subjectBox,
        requiresSegmentationMask: true,
        summary: `Behind-subject text "${cleanText}" (${start.toFixed(1)}s–${end.toFixed(1)}s) planned around subject box [${subjectBox.x}, ${subjectBox.y}, ${subjectBox.w}, ${subjectBox.h}].`,
      };
    },
  };
})();
