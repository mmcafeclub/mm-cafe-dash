/**
 * Offscreen-cached warm ivory & walnut bistro shell.
 * Deliberately avoids inventing fake architectural walls, street windows, or clutter
 * so the owner's real MM Cafe interior photos & floorplan can drop straight in later.
 */

import type { VenueLayout } from '../core/types.ts';
import { drawRoundedRect } from './primitives.ts';

let cacheCanvas: HTMLCanvasElement | null = null;
let cacheKey = '';
let loadedBackdropUrl = '';
let loadedBackdropImg: HTMLImageElement | null = null;
let loadingBackdropUrl = '';

export function invalidateEnvironmentCache(): void {
  cacheKey = '';
}

function ensureBackdropImage(url: string | undefined): HTMLImageElement | null {
  if (!url) return null;
  if (loadedBackdropUrl === url && loadedBackdropImg) return loadedBackdropImg;
  if (loadingBackdropUrl !== url && typeof Image !== 'undefined') {
    loadingBackdropUrl = url;
    const img = new Image();
    img.onload = () => {
      if (loadingBackdropUrl === url) {
        loadedBackdropUrl = url;
        loadedBackdropImg = img;
        invalidateEnvironmentCache();
      }
    };
    img.onerror = () => {
      if (loadingBackdropUrl === url) {
        loadingBackdropUrl = '';
      }
    };
    img.src = url;
  }
  return null;
}

export function drawCachedEnvironment(
  ctx: CanvasRenderingContext2D,
  layout: VenueLayout,
  dpr: number,
): void {
  const backdrop = ensureBackdropImage(layout.backdropImage);
  const bgKey = backdrop ? loadedBackdropUrl : '';
  const key = `${layout.stageW}|${layout.stageH}|${layout.floor.x}|${layout.floor.y}|${layout.queueZone.x}|${layout.kitchen.x}|${layout.stageSpot.x}|${layout.hasBooth}|${bgKey}|${dpr}`;

  if (!cacheCanvas || cacheKey !== key) {
    cacheCanvas = document.createElement('canvas');
    cacheCanvas.width = Math.ceil(layout.stageW * dpr);
    cacheCanvas.height = Math.ceil(layout.stageH * dpr);
    const ec = cacheCanvas.getContext('2d');
    if (ec) {
      ec.setTransform(dpr, 0, 0, dpr, 0, 0);
      paintEnvironment(ec, layout, backdrop);
    }
    cacheKey = key;
  }

  ctx.drawImage(cacheCanvas, 0, 0, layout.stageW, layout.stageH);
}

function paintEnvironment(c: CanvasRenderingContext2D, layout: VenueLayout, backdrop: HTMLImageElement | null): void {
  const f = layout.floor;

  // Outer warm espresso surround framing the dining room
  const outerGrad = c.createLinearGradient(0, 0, 0, layout.stageH);
  outerGrad.addColorStop(0, '#2B1F1D');
  outerGrad.addColorStop(1, '#1A1314');
  c.fillStyle = outerGrad;
  c.fillRect(0, 0, layout.stageW, layout.stageH);

  // Subtle brass outer trim border
  c.save();
  drawRoundedRect(c, f.x, f.y, f.w, f.h, 20);
  if (backdrop) {
    c.clip();
    c.drawImage(backdrop, f.x, f.y, f.w, f.h);
  } else {
    const floorGrad = c.createRadialGradient(
      f.x + f.w * 0.52,
      f.y + f.h * 0.44,
      80,
      f.x + f.w * 0.5,
      f.y + f.h * 0.5,
      f.w * 0.72,
    );
    floorGrad.addColorStop(0, '#FAF4EB');
    floorGrad.addColorStop(0.75, '#F2E7D8');
    floorGrad.addColorStop(1, '#E6D6C2');
    c.fillStyle = floorGrad;
    c.fill();
    c.clip();
  }

  // Subtle warm terrazzo/bistro tile grid (low contrast, white-room placeholder only)
  if (!backdrop) {
    const tile = 64;
    c.strokeStyle = 'rgba(130, 102, 82, 0.08)';
    c.lineWidth = 1;
    for (let x = f.x; x < f.x + f.w; x += tile) {
      c.beginPath();
      c.moveTo(x, f.y);
      c.lineTo(x, f.y + f.h);
      c.stroke();
    }
    for (let y = f.y; y < f.y + f.h; y += tile) {
      c.beginPath();
      c.moveTo(f.x, y);
      c.lineTo(f.x + f.w, y);
      c.stroke();
    }
  }

  // Subtle diagonal checker accent strip along bottom doorway edge (M.M. café signature)
  const stripY = f.y + f.h - 14;
  for (let x = f.x; x < f.x + f.w; x += 18) {
    const even = Math.floor((x - f.x) / 18) % 2 === 0;
    c.fillStyle = even ? 'rgba(28, 23, 25, 0.14)' : 'rgba(196, 30, 42, 0.12)';
    c.fillRect(x, stripY, 18, 14);
  }

  // Soft overhead ambient glow near the kitchen pass
  const passGlow = c.createRadialGradient(
    layout.kitchen.x + layout.kitchen.w / 2,
    layout.kitchen.y + layout.kitchen.h,
    10,
    layout.kitchen.x + layout.kitchen.w / 2,
    layout.kitchen.y + layout.kitchen.h,
    280,
  );
  passGlow.addColorStop(0, 'rgba(227, 176, 75, 0.16)');
  passGlow.addColorStop(1, 'rgba(227, 176, 75, 0)');
  c.fillStyle = passGlow;
  c.fillRect(f.x, f.y, f.w, 340);

  // Elegant subtle corner watermark ("M.M. café")
  c.fillStyle = 'rgba(122, 31, 75, 0.08)';
  c.font = '700 22px "Playfair Display", Georgia, serif';
  c.textAlign = 'right';
  c.fillText('M.M. café', f.x + f.w - 22, f.y + f.h - 24);

  c.restore();

  // Floor border stroke
  c.strokeStyle = '#C9A875';
  c.lineWidth = 2.5;
  drawRoundedRect(c, f.x, f.y, f.w, f.h, 20);
  c.stroke();

  // Left waiting carpet runner (clean host stand area)
  const q = layout.queueZone;
  c.save();
  drawRoundedRect(c, q.x, q.y, q.w, q.h, 16);
  const rugGrad = c.createLinearGradient(q.x, q.y, q.x + q.w, q.y);
  rugGrad.addColorStop(0, '#7D1922');
  rugGrad.addColorStop(0.5, '#9A222C');
  rugGrad.addColorStop(1, '#7D1922');
  c.fillStyle = rugGrad;
  c.fill();
  c.strokeStyle = '#E3B04B';
  c.lineWidth = 2.5;
  c.stroke();

  // Inner brass carpet pinstripe
  drawRoundedRect(c, q.x + 6, q.y + 6, q.w - 12, q.h - 12, 12);
  c.strokeStyle = 'rgba(227, 176, 75, 0.48)';
  c.lineWidth = 1.4;
  c.stroke();

  // Queue slot subtle rings
  layout.queueSlots.forEach((slot) => {
    c.strokeStyle = 'rgba(251, 244, 234, 0.24)';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(slot.x, slot.y + 4, 22, 0, Math.PI * 2);
    c.stroke();
  });

  // Subtle brass host label at top of carpet
  c.fillStyle = 'rgba(251, 244, 234, 0.85)';
  c.font = '800 10px "Plus Jakarta Sans", system-ui, sans-serif';
  c.textAlign = 'center';
  c.fillText('WAITLIST', q.x + q.w / 2, q.y + 20);
  c.restore();

  // Entry welcome mat at bottom of carpet
  c.fillStyle = '#2B1F1D';
  c.strokeStyle = '#E3B04B';
  c.lineWidth = 2;
  drawRoundedRect(c, layout.door.x - 46, f.y + f.h - 14, 92, 14, 5);
  c.fill();
  c.stroke();

  // Walnut base housing for Kitchen Pass (2 Windows + Cook Rail)
  const kp = layout.kitchen;
  c.save();
  c.fillStyle = 'rgba(28, 23, 25, 0.16)';
  drawRoundedRect(c, kp.x + 4, kp.y + 6, kp.w, kp.h, 16);
  c.fill();

  const passGrad = c.createLinearGradient(0, kp.y, 0, kp.y + kp.h);
  passGrad.addColorStop(0, '#4A342A');
  passGrad.addColorStop(1, '#31211B');
  c.fillStyle = passGrad;
  c.strokeStyle = '#1C1719';
  c.lineWidth = 2.8;
  drawRoundedRect(c, kp.x, kp.y, kp.w, kp.h, 16);
  c.fill();
  c.stroke();

  // Brass counter trim line
  c.strokeStyle = '#E3B04B';
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(kp.x + 14, kp.y + kp.h - 8);
  c.lineTo(kp.x + kp.w - 14, kp.y + kp.h - 8);
  c.stroke();
  c.restore();

  // Walnut base housing for Dish Return Station
  const dd = layout.dishDrop;
  c.save();
  c.fillStyle = 'rgba(28, 23, 25, 0.16)';
  drawRoundedRect(c, dd.x + 4, dd.y + 6, dd.w, dd.h, 16);
  c.fill();

  const dropGrad = c.createLinearGradient(0, dd.y, 0, dd.y + dd.h);
  dropGrad.addColorStop(0, '#5B4034');
  dropGrad.addColorStop(1, '#3C2820');
  c.fillStyle = dropGrad;
  c.strokeStyle = '#1C1719';
  c.lineWidth = 2.8;
  drawRoundedRect(c, dd.x, dd.y, dd.w, dd.h, 16);
  c.fill();
  c.stroke();
  c.restore();

  // Walnut & dark plum base housing for Live Performance Stage Spot
  const st = layout.stageSpot;
  c.save();
  c.fillStyle = 'rgba(28, 23, 25, 0.18)';
  drawRoundedRect(c, st.x + 4, st.y + 6, st.w, st.h, 16);
  c.fill();

  const stageGrad = c.createLinearGradient(0, st.y, 0, st.y + st.h);
  stageGrad.addColorStop(0, '#4F1E37');
  stageGrad.addColorStop(1, '#2D1221');
  c.fillStyle = stageGrad;
  c.strokeStyle = '#1C1719';
  c.lineWidth = 2.8;
  drawRoundedRect(c, st.x, st.y, st.w, st.h, 16);
  c.fill();
  c.stroke();

  c.strokeStyle = '#E3B04B';
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(st.x + 14, st.y + st.h - 8);
  c.lineTo(st.x + st.w - 14, st.y + st.h - 8);
  c.stroke();
  c.restore();
}
