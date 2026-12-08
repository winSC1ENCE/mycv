/**
 * Seeded pseudo random generator (mulberry32) so that the noise buffer is
 * reproducible. Returns values in [0, 1).
 *
 * @param seed 32 bit integer seed.
 */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Fills a buffer with pink-ish noise: three one-pole filtered white noise
 * sources plus a white part, as in the POC. Coefficients follow the common
 * "Kellet" pink noise filter (source not verified).
 *
 * @param data Output samples, dimensionless amplitude, modified in place.
 * @param random Uniform random source in [0, 1).
 */
export function fillPinkNoise(data: Float32Array, random: () => number): void {
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < data.length; i++) {
    const w = random() * 2 - 1;
    b0 = 0.99765 * b0 + w * 0.099;
    b1 = 0.963 * b1 + w * 0.2965;
    b2 = 0.57 * b2 + w * 1.05;
    data[i] = (b0 + b1 + b2 + w * 0.18) * 0.3;
  }
}
