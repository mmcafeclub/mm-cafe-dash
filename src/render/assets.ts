import { ATLAS_MANIFEST } from '../core/atlasManifest.ts';
import { CHARACTERS, CHARACTER_MAP } from '../core/config.ts';
import type { CharacterId } from '../core/types.ts';

const atlases = new Map<string, HTMLImageElement>();
const heroes = new Map<string, HTMLImageElement>();
const busts = new Map<string, HTMLImageElement>();

function loadImageWithTimeout(src: string, timeoutMs = 8000): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    let settled = false;
    const img = new Image();
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, timeoutMs);

    img.onload = () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(img);
      }
    };
    img.onerror = () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(null);
      }
    };
    img.src = src;
  });
}

async function loadWithFallback(primary: string, fallback: string): Promise<HTMLImageElement | null> {
  const first = await loadImageWithTimeout(primary, 6000);
  if (first) return first;
  return loadImageWithTimeout(fallback, 5000);
}

/**
 * Preload character atlases, heroes, and busts with real progress reporting.
 * Never throws or blocks forever — safe timeouts + vector fallbacks protect gameplay!
 */
export async function preloadAllAssets(onProgress?: (pct: number) => void): Promise<void> {
  const jobs: Array<() => Promise<void>> = [];
  for (const ch of CHARACTERS) {
    const entry = ATLAS_MANIFEST.characters[ch.id];
    if (entry) {
      jobs.push(async () => {
        const img = await loadWithFallback(entry.image, entry.imagePng);
        if (img) atlases.set(ch.id, img);
      });
    }
    jobs.push(async () => {
      const img = await loadWithFallback(ch.heroArt, ch.heroArtPng);
      if (img) heroes.set(ch.id, img);
    });
    jobs.push(async () => {
      const img = await loadWithFallback(ch.bustArt, ch.bustArtPng);
      if (img) busts.set(ch.id, img);
    });
  }

  let done = 0;
  const total = jobs.length;
  onProgress?.(0);

  await Promise.all(
    jobs.map(async (job) => {
      await job();
      done += 1;
      onProgress?.(Math.round((done / Math.max(1, total)) * 100));
    }),
  );
}

export function getHeroImage(charId: CharacterId): HTMLImageElement | null {
  return heroes.get(charId) ?? null;
}

export function getBustImage(charId: CharacterId): HTMLImageElement | null {
  return busts.get(charId) ?? null;
}

export function drawCharacterFrame(
  ctx: CanvasRenderingContext2D,
  charId: CharacterId,
  animName: string,
  frameOffset: number,
  x: number,
  y: number,
  drawH: number,
  flipX = false,
): boolean {
  const img = atlases.get(charId);
  const meta = ATLAS_MANIFEST.characters[charId];
  const cell = ATLAS_MANIFEST.cell;

  if (!img || !meta) {
    // Graceful stylized vector fallback if atlas hasn't finished decoding
    const ch = CHARACTER_MAP[charId];
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = ch.accent;
    ctx.strokeStyle = '#1C1719';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(0, -drawH * 0.36, 20, drawH * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FCE3CF';
    ctx.beginPath();
    ctx.arc(0, -drawH * 0.72, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#2B1F1C';
    ctx.beginPath();
    ctx.arc(0, -drawH * 0.75, 19, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return false;
  }

  const frames = meta.anims[animName] ?? meta.anims.idle_front ?? meta.anims.walk_s ?? [0];
  const frameIdx = frames[Math.abs(Math.floor(frameOffset)) % frames.length];
  const col = frameIdx % meta.cols;
  const row = Math.floor(frameIdx / meta.cols);

  const scale = drawH / cell.h;
  const drawW = cell.w * scale;
  const footX = cell.footX * scale;
  const footY = cell.footY * scale;

  ctx.save();
  ctx.translate(x, y);
  if (flipX) ctx.scale(-1, 1);
  ctx.drawImage(img, col * cell.w, row * cell.h, cell.w, cell.h, -footX, -footY, drawW, drawH);
  ctx.restore();
  return true;
}
