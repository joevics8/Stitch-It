/**
 * Browser-side lighting help for indoor photos: measuring how bright a frame is,
 * and lifting dark or hazy photos before pose detection and measurement.
 */

export interface LightingResult {
  applied: boolean;
  /** Mean luminance 0–1 before and after. */
  before: number;
  after: number;
}

const luma = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;

/** Mean luminance (0–1) of a video frame or canvas, sampled small so it's cheap. */
export function measureBrightness(source: HTMLVideoElement | HTMLCanvasElement): number {
  const c = document.createElement('canvas');
  c.width = 24;
  c.height = 32;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return 0.5;
  ctx.drawImage(source, 0, 0, c.width, c.height);
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) sum += luma(d[i], d[i + 1], d[i + 2]);
  return sum / (d.length / 4) / 255;
}

/**
 * Auto-levels plus a gamma lift, in place. Dark or hazy photos (dim rooms, a
 * bright window behind the person) get their shadows opened up so the pose
 * model and the silhouette have something to work with. Well-lit photos are
 * left untouched.
 */
export function autoLighten(canvas: HTMLCanvasElement): LightingResult {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { applied: false, before: 0.5, after: 0.5 };
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;

  const hist = new Uint32Array(256);
  let sum = 0;
  let n = 0;
  for (let i = 0; i < d.length; i += 16) {
    // every 4th pixel is plenty for statistics
    const l = Math.round(luma(d[i], d[i + 1], d[i + 2]));
    hist[l]++;
    sum += l;
    n++;
  }
  const mean = sum / n;
  const percentile = (p: number) => {
    let acc = 0;
    for (let v = 0; v < 256; v++) {
      acc += hist[v];
      if (acc >= p * n) return v;
    }
    return 255;
  };
  const lo = percentile(0.01);
  let hi = percentile(0.99);
  if (hi - lo < 100) hi = Math.min(255, lo + 100);

  const before = mean / 255;
  const range = (hi - lo) / 255;
  if (before >= 0.45 && range >= 0.7) return { applied: false, before, after: before };

  // Stretch to the used range, then pick a gamma that brings the mean to ~0.45 (never darkening).
  const stretchedMean = Math.min(0.98, Math.max(0.02, (mean - lo) / (hi - lo)));
  const gamma = Math.min(1, Math.max(0.55, Math.log(0.45) / Math.log(stretchedMean)));

  const lut = new Uint8Array(256);
  let afterSum = 0;
  for (let i = 0; i < 256; i++) {
    const t = Math.min(1, Math.max(0, (i - lo) / (hi - lo)));
    lut[i] = Math.round(255 * Math.pow(t, gamma));
  }
  for (let i = 0; i < d.length; i += 4) {
    d[i] = lut[d[i]];
    d[i + 1] = lut[d[i + 1]];
    d[i + 2] = lut[d[i + 2]];
  }
  for (let v = 0; v < 256; v++) afterSum += lut[v] * hist[v];
  ctx.putImageData(img, 0, 0);
  return { applied: true, before, after: afterSum / n / 255 };
}
