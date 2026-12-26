/**
 * How a theme exposes a photo. The curve comes from the picture's own 16 x 16
 * grid of tones, so the workers that print it and the engine that puts words
 * on it always agree.
 */

export const toSrgb = (l: number) => (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055);
export const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));

export type Exposure = { lo: number; hi: number; gamma: number };

const AS_IS: Exposure = { lo: 0, hi: 1, gamma: 1 };

/** Black point, white point, and middle, read from a picture's tones. */
export function exposure(lum: string): Exposure {
  if (lum.length < 512) return AS_IS;
  const tones = Array.from({ length: 256 }, (_, i) => toSrgb(Number(lum.slice(i * 2, i * 2 + 2)) / 99)).sort((a, b) => a - b);
  // Each cell is an average, so the picture itself goes a little further.
  const lo = Math.max(0, Math.min(0.3, tones[5]! - 0.05));
  const hi = Math.min(1, Math.max(0.74, lo + 0.45, tones[250]! + 0.12));
  const middle = clamp((tones[128]! - lo) / (hi - lo), 0.02, 0.98);
  // A dark picture is opened and a pale one is closed, up to a point.
  const gamma = clamp(Math.log(clamp(middle, 0.42, 0.58)) / Math.log(middle), 0.42, 1.7);
  return { lo, hi, gamma };
}

export const expose = (v: number, e: Exposure) => clamp((v - e.lo) / (e.hi - e.lo)) ** e.gamma;

/** More contrast around the middle. */
export const curve = (v: number, k: number) => {
  const c = clamp((v - 0.5) * k + 0.5);
  return c * c * (3 - 2 * c);
};

export const MONO_CONTRAST = 1.1;
