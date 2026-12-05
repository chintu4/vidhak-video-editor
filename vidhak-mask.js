export async function buildSubjectMaskPlan(videoEl, opts = {}) {
  const layer = opts.layer === 'behind-person' ? 'behind-person' : 'foreground';
  const start = Math.max(0, Number(opts.start) || 0);
  const end = Math.max(start + 0.5, Number(opts.end) || start + 3.0);
  const w = Number(videoEl?.videoWidth || 720);
  const h = Number(videoEl?.videoHeight || 1280);
  return {
    layer,
    start,
    end,
    dimensions: { width: w, height: h },
    requiresSegmentationModel: layer === 'behind-person',
    note: layer === 'behind-person'
      ? 'Subject mask pass required to place text between background and segmented person.'
      : 'Standard foreground overlay path.',
  };
}
