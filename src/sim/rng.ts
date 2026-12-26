let rngFn: () => number = () => Math.random();
let cosmeticRngFn: () => number = () => Math.random();

export function setRng(fn: () => number): void {
  rngFn = fn;
}

export function resetRng(): void {
  rngFn = () => Math.random();
}

export function setCosmeticRng(fn: () => number): void {
  cosmeticRngFn = fn;
}

export function resetCosmeticRng(): void {
  cosmeticRngFn = () => Math.random();
}

export function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Gameplay RNG stream — deterministic per seed across spawns, timers, orders, and pacing.
export function rand(): number {
  return rngFn();
}

export function randChoice<T>(arr: readonly T[]): T {
  return arr[Math.floor(rand() * arr.length)];
}

export function randRange(min: number, max: number): number {
  return min + rand() * (max - min);
}

export function randInt(min: number, max: number): number {
  return Math.floor(min + rand() * (max - min + 1));
}

// Independent cosmetic RNG stream — particles, confetti, quotes, steam, shake.
export function cosmeticRand(): number {
  return cosmeticRngFn();
}

export function cosmeticChoice<T>(arr: readonly T[]): T {
  return arr[Math.floor(cosmeticRand() * arr.length)];
}

export function cosmeticRange(min: number, max: number): number {
  return min + cosmeticRand() * (max - min);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function pickWeighted<K extends string>(weights: Partial<Record<K, number>>): K {
  const entries = (Object.entries(weights) as Array<[K, number]>).filter(([, w]) => w > 0);
  const total = entries.reduce((sum, [, w]) => sum + w, 0);
  let r = rand() * total;
  for (const [key, w] of entries) {
    r -= w;
    if (r <= 0) return key;
  }
  return entries[0][0];
}

export function samplePacing(pacing: Array<[number, number]>, progress: number): number {
  const p = Math.max(0, Math.min(1, progress));
  for (let i = 0; i < pacing.length - 1; i++) {
    const [p0, v0] = pacing[i];
    const [p1, v1] = pacing[i + 1];
    if (p >= p0 && p <= p1) {
      return lerp(v0, v1, (p - p0) / Math.max(0.0001, p1 - p0));
    }
  }
  return pacing[pacing.length - 1][1];
}
