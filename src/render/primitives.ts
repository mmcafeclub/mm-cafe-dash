import { TABLE_COLOR_META } from '../core/config.ts';
import type { TableColor } from '../core/types.ts';

export function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function drawHeartShape(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, 0.3);
  ctx.bezierCurveTo(-0.5, -0.25, -1.0, 0.1, 0, 1.0);
  ctx.bezierCurveTo(1.0, 0.1, 0.5, -0.25, 0, 0.3);
  ctx.fill();
  ctx.restore();
}

export function drawStarShape(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? radius : radius * 0.38;
    const angle = (i * Math.PI) / 4;
    const px = Math.cos(angle) * r;
    const py = Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Color-blind-friendly shape motif paired with each table color (diamond / club / star / leaf).
 */
export function drawColorMotif(
  ctx: CanvasRenderingContext2D,
  color: TableColor,
  x: number,
  y: number,
  r: number,
  fillOverride?: string,
): void {
  const meta = TABLE_COLOR_META[color];
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = fillOverride ?? meta.ink;
  ctx.beginPath();
  switch (meta.shape) {
    case 'diamond':
      ctx.moveTo(0, -r);
      ctx.lineTo(r * 0.85, 0);
      ctx.lineTo(0, r);
      ctx.lineTo(-r * 0.85, 0);
      ctx.closePath();
      break;
    case 'club':
      ctx.arc(0, -r * 0.36, r * 0.44, 0, Math.PI * 2);
      ctx.arc(-r * 0.4, r * 0.18, r * 0.42, 0, Math.PI * 2);
      ctx.arc(r * 0.4, r * 0.18, r * 0.42, 0, Math.PI * 2);
      break;
    case 'star':
      for (let i = 0; i < 10; i++) {
        const rr = i % 2 === 0 ? r : r * 0.44;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
        else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath();
      break;
    case 'leaf':
      ctx.moveTo(0, -r);
      ctx.quadraticCurveTo(r * 1.0, -r * 0.15, 0, r);
      ctx.quadraticCurveTo(-r * 1.0, -r * 0.15, 0, -r);
      ctx.closePath();
      break;
  }
  ctx.fill();
  ctx.restore();
}

export function drawHeartMeter(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  hearts: number,
  maxHearts = 5,
  frozen = false,
  pulsePhase = 0,
): void {
  const size = 6.0;
  const gap = 11.2;
  const startX = cx - ((maxHearts - 1) * gap) / 2;
  const low = hearts <= 1.5;
  const lowPulse = low ? 1 + Math.sin(pulsePhase * 12) * 0.2 : 1;

  ctx.save();
  const pillW = maxHearts * gap + 12;
  ctx.fillStyle = frozen ? 'rgba(232, 246, 255, 0.96)' : 'rgba(251, 244, 234, 0.96)';
  ctx.strokeStyle = frozen ? '#3897C4' : low ? '#C41E2A' : '#B8A692';
  ctx.lineWidth = low ? 2.0 : 1.4;
  drawRoundedRect(ctx, cx - pillW / 2, cy - 8, pillW, 16, 8);
  ctx.fill();
  ctx.stroke();

  for (let i = 0; i < maxHearts; i++) {
    const hx = startX + i * gap;
    const fillAmt = Math.max(0, Math.min(1, hearts - i));
    const color = frozen ? '#3897C4' : fillAmt > 0 ? '#C41E2A' : '#DDD2C2';
    drawHeartShape(ctx, hx, cy - 3.2, size * (i === Math.floor(hearts) && fillAmt > 0 ? lowPulse : 1), color);
  }
  ctx.restore();
}

export function drawGuideArrow(ctx: CanvasRenderingContext2D, x: number, y: number, phase: number): void {
  const bob = Math.sin(phase * 7) * 7;
  ctx.save();
  ctx.translate(x, y + bob);

  ctx.fillStyle = 'rgba(227, 176, 75, 0.36)';
  ctx.beginPath();
  ctx.arc(0, -10, 22, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#F6C95B';
  ctx.strokeStyle = '#1C1719';
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 11);
  ctx.lineTo(-15, -8);
  ctx.lineTo(-6, -8);
  ctx.lineTo(-6, -24);
  ctx.lineTo(6, -24);
  ctx.lineTo(6, -8);
  ctx.lineTo(15, -8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function drawSpeechBubble(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  accent = '#1C1719',
): void {
  ctx.save();
  ctx.font = '800 12px "Plus Jakarta Sans", system-ui, sans-serif';
  const tw = ctx.measureText(text).width;
  const bw = Math.max(60, tw + 18);
  const bh = 24;
  const bx = x - bw / 2;
  const by = y - bh;

  ctx.fillStyle = '#FBF4EA';
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.2;
  drawRoundedRect(ctx, bx, by, bw, bh, 10);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#FBF4EA';
  ctx.beginPath();
  ctx.moveTo(x - 5, by + bh - 1);
  ctx.lineTo(x + 5, by + bh - 1);
  ctx.lineTo(x, by + bh + 6);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.beginPath();
  ctx.moveTo(x - 5, by + bh);
  ctx.lineTo(x, by + bh + 6);
  ctx.lineTo(x + 5, by + bh);
  ctx.stroke();

  ctx.fillStyle = '#1C1719';
  ctx.textAlign = 'center';
  ctx.fillText(text, x, by + 16);
  ctx.restore();
}
