import { MENU } from '../core/config.ts';
import type { DishId, HandItem } from '../core/types.ts';
import { drawRoundedRect, drawStarShape } from './primitives.ts';

function plate(ctx: CanvasRenderingContext2D, rx: number, ry: number): void {
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#3B2C26';
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.ellipse(0, 5, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(227, 176, 75, 0.45)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.ellipse(0, 5, rx - 3.5, ry - 2.2, 0, 0, Math.PI * 2);
  ctx.stroke();
}

function cup(
  ctx: CanvasRenderingContext2D,
  topColor: string,
  bottomColor: string,
  strawColor: string,
  ice: boolean,
): void {
  ctx.fillStyle = '#F2F7F8';
  ctx.strokeStyle = '#3B2C26';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-9.5, -7);
  ctx.lineTo(9.5, -7);
  ctx.lineTo(7.5, 11.5);
  ctx.lineTo(-7.5, 11.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = topColor;
  ctx.fillRect(-7.8, -3, 15.6, 8.5);
  ctx.fillStyle = bottomColor;
  ctx.fillRect(-7.2, 5.2, 14.4, 5.3);
  if (ice) {
    ctx.fillStyle = 'rgba(255,255,255,0.68)';
    ctx.fillRect(-4.5, -2, 4, 4);
    ctx.fillRect(1.2, 0.5, 3.8, 3.8);
  }
  ctx.strokeStyle = strawColor;
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(2.5, -2);
  ctx.lineTo(8.5, -15);
  ctx.stroke();
}

export function drawDishIcon(
  ctx: CanvasRenderingContext2D,
  itemId: DishId | 'dirty' | 'ticket',
  cx: number,
  cy: number,
  scale = 1,
  showSigBadge = false,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  if (itemId === 'ticket') {
    ctx.fillStyle = '#FBF4EA';
    ctx.strokeStyle = '#875F0D';
    ctx.lineWidth = 1.8;
    drawRoundedRect(ctx, -10, -13, 20, 26, 3);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#C41E2A';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-6, -6);
    ctx.lineTo(6, -6);
    ctx.moveTo(-6, 0);
    ctx.lineTo(5, 0);
    ctx.moveTo(-6, 6);
    ctx.lineTo(3, 6);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (itemId === 'dirty') {
    for (let i = 0; i < 3; i++) {
      const oy = 6 - i * 4.8;
      ctx.fillStyle = i % 2 === 0 ? '#ECE6DA' : '#DED5C5';
      ctx.strokeStyle = '#5C4C3F';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, oy, 16 - i * 1.2, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = '#A36B43';
    ctx.beginPath();
    ctx.arc(-5, -3.5, 1.8, 0, Math.PI * 2);
    ctx.arc(4, -4.5, 1.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#7B7F86';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-3, -4);
    ctx.lineTo(13, -13);
    ctx.stroke();
    ctx.restore();
    return;
  }

  switch (itemId) {
    case 'omurice':
      plate(ctx, 19, 9);
      // Rich demi-glace pool beneath golden egg
      ctx.fillStyle = '#5E2E1F';
      ctx.beginPath();
      ctx.ellipse(0, 4.5, 15.5, 6.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#F8CB4C';
      ctx.strokeStyle = '#3B2C26';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, 0.5, 13.2, 7.6, -0.05, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.58)';
      ctx.beginPath();
      ctx.ellipse(-4, -2.5, 4.5, 2, -0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#8E1B22';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-7, 2);
      ctx.quadraticCurveTo(-2.5, -2.8, 1, 1.5);
      ctx.quadraticCurveTo(3.5, 3.8, 7, -0.5);
      ctx.stroke();
      break;

    case 'curry':
      plate(ctx, 19, 9);
      ctx.fillStyle = '#9C4E1C';
      ctx.strokeStyle = '#3B2618';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(-4, 2, 11.5, 6.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFFDF8';
      ctx.beginPath();
      ctx.ellipse(6, 0, 9.5, 6.8, 0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Golden cutlet slice
      ctx.fillStyle = '#CE8A38';
      ctx.strokeStyle = '#523012';
      ctx.lineWidth = 1.2;
      drawRoundedRect(ctx, -11, -3, 12, 6, 2);
      ctx.fill();
      ctx.stroke();
      break;

    case 'napolitan':
      plate(ctx, 19, 9);
      ctx.fillStyle = '#D94D2B';
      ctx.strokeStyle = '#4E2016';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, 1, 13.5, 7.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#F79D5C';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 1, 8, 0.2, 2.5);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-1, -1, 5, 3.2, 5.8);
      ctx.stroke();
      ctx.fillStyle = '#4F8A6E';
      ctx.beginPath();
      ctx.arc(6, -1, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#8E1B22';
      ctx.beginPath();
      ctx.arc(-5, -2, 2.4, 0, Math.PI * 2);
      ctx.fill();
      break;

    case 'burger':
      plate(ctx, 18.5, 8);
      // Bottom bun
      ctx.fillStyle = '#D89A4B';
      ctx.strokeStyle = '#3B2C26';
      ctx.lineWidth = 1.5;
      drawRoundedRect(ctx, -12, 1, 24, 5.5, 2.5);
      ctx.fill();
      ctx.stroke();
      // Beef patty
      ctx.fillStyle = '#5A2E1E';
      drawRoundedRect(ctx, -13, -3.5, 26, 5.2, 2.4);
      ctx.fill();
      ctx.stroke();
      // Melted cheddar
      ctx.fillStyle = '#F5B82E';
      ctx.beginPath();
      ctx.moveTo(-12, -3.5);
      ctx.lineTo(12, -3.5);
      ctx.lineTo(10, 0);
      ctx.lineTo(4, -2);
      ctx.lineTo(-2, 0.5);
      ctx.lineTo(-10, -2.5);
      ctx.closePath();
      ctx.fill();
      // Lettuce ruffle
      ctx.fillStyle = '#4F9A58';
      ctx.fillRect(-12, -5.8, 24, 2.6);
      // Sesame top bun
      ctx.fillStyle = '#E5AA58';
      ctx.beginPath();
      ctx.ellipse(0, -5.8, 12.2, 7.2, 0, Math.PI, 0, false);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFF5DC';
      for (const [sx, sy] of [[-5, -9], [0, -10.5], [5, -8.5]]) {
        ctx.beginPath();
        ctx.arc(sx, sy, 1, 0, Math.PI * 2);
        ctx.fill();
      }
      break;

    case 'fries':
      // Bistro parchment carton
      ctx.fillStyle = '#C41E2A';
      ctx.strokeStyle = '#1C1719';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-9, -2);
      ctx.lineTo(9, -2);
      ctx.lineTo(7, 11);
      ctx.lineTo(-7, 11);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Golden fries fanned out
      ctx.fillStyle = '#F5C44C';
      ctx.strokeStyle = '#8F6218';
      ctx.lineWidth = 1.1;
      for (const [fx, rot] of [[-6, -0.25], [-3, -0.1], [0, 0], [3, 0.12], [6, 0.25]]) {
        ctx.save();
        ctx.translate(fx, -3);
        ctx.rotate(rot);
        ctx.fillRect(-1.8, -10, 3.6, 11);
        ctx.strokeRect(-1.8, -10, 3.6, 11);
        ctx.restore();
      }
      ctx.fillStyle = '#FFF5DF';
      ctx.fillRect(-4, 2.5, 8, 4.5);
      break;

    case 'hamburg':
      // Cast-iron sizzling skillet
      ctx.fillStyle = '#2B2527';
      ctx.strokeStyle = '#141112';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(-1, 4, 17, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillRect(14, 1.5, 7, 4);
      // Thick hamburg patty
      ctx.fillStyle = '#6A3320';
      ctx.strokeStyle = '#361910';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(-2, 1.5, 11, 6.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Demi-glace shine
      ctx.fillStyle = '#3D1D14';
      ctx.beginPath();
      ctx.ellipse(-1, -1, 7, 3.2, -0.2, 0, Math.PI * 2);
      ctx.fill();
      // Garnish herbs
      ctx.fillStyle = '#66A36E';
      ctx.beginPath();
      ctx.arc(-5, -2.5, 1.6, 0, Math.PI * 2);
      ctx.arc(3, 4, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#E88533';
      ctx.beginPath();
      ctx.arc(8, 3, 2.2, 0, Math.PI * 2);
      ctx.fill();
      break;

    case 'steak':
      // Signature Ribeye Steak Frites on wooden board
      ctx.fillStyle = '#7E5438';
      ctx.strokeStyle = '#3B2316';
      ctx.lineWidth = 1.6;
      drawRoundedRect(ctx, -18, -3, 36, 15, 5);
      ctx.fill();
      ctx.stroke();
      // Side fries
      ctx.fillStyle = '#F5C44C';
      ctx.strokeStyle = '#8F6218';
      ctx.lineWidth = 1;
      for (let i = 0; i < 4; i++) {
        ctx.fillRect(5 + i * 2.6, -4 + (i % 2), 2.2, 11);
      }
      // Ribeye sear
      ctx.fillStyle = '#5D2618';
      ctx.strokeStyle = '#2B100A';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(-6, 3, 10.5, 6.6, -0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Grill marks
      ctx.strokeStyle = '#2C120B';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-12, 1);
      ctx.lineTo(-4, 6);
      ctx.moveTo(-7, -2);
      ctx.lineTo(1, 3);
      ctx.stroke();
      // Herb butter pat
      ctx.fillStyle = '#F6DC78';
      ctx.beginPath();
      ctx.arc(-6, 1.5, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#4F8A6E';
      ctx.beginPath();
      ctx.arc(-6, 1.5, 1, 0, Math.PI * 2);
      ctx.fill();
      break;

    case 'pancakes':
      plate(ctx, 18, 8);
      for (let i = 0; i < 2; i++) {
        const oy = 2.5 - i * 6.2;
        ctx.fillStyle = '#E8A458';
        ctx.strokeStyle = '#3B2C26';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(0, oy, 13, 5.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#F6C57A';
        ctx.beginPath();
        ctx.ellipse(0, oy - 1, 10.5, 4, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#FFF099';
      ctx.strokeStyle = '#B8861D';
      ctx.lineWidth = 1.1;
      drawRoundedRect(ctx, -4, -9.5, 8, 4.4, 1.4);
      ctx.fill();
      ctx.stroke();
      break;

    case 'sando':
      plate(ctx, 18, 7.5);
      for (const ox of [-5.5, 5.5]) {
        ctx.fillStyle = '#FFFAF0';
        ctx.strokeStyle = '#7A5C3C';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(ox - 8, 5);
        ctx.lineTo(ox, -9);
        ctx.lineTo(ox + 8, 5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#C41E2A';
        ctx.beginPath();
        ctx.arc(ox, -1, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#4F8A6E';
        ctx.beginPath();
        ctx.arc(ox - 3.5, 3, 2, 0, Math.PI * 2);
        ctx.fill();
      }
      break;

    case 'parfait':
      ctx.fillStyle = '#EAF6FB';
      ctx.strokeStyle = '#3B2C26';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-8.5, -5);
      ctx.lineTo(8.5, -5);
      ctx.lineTo(4.8, 10);
      ctx.lineTo(-4.8, 10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(0, 12, 7.5, 2.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#EA7484';
      ctx.beginPath();
      ctx.moveTo(-6.5, -1);
      ctx.lineTo(6.5, -1);
      ctx.lineTo(4.2, 8.5);
      ctx.lineTo(-4.2, 8.5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#FFFAF5';
      ctx.strokeStyle = '#3B2C26';
      ctx.beginPath();
      ctx.arc(0, -5.5, 8, Math.PI, 0, false);
      ctx.arc(0, -9.5, 5, Math.PI, 0, false);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#C41E2A';
      ctx.beginPath();
      ctx.ellipse(2.5, -12.5, 4, 4.6, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;

    case 'shortcake':
      plate(ctx, 18, 7.5);
      ctx.fillStyle = '#FFF5DC';
      ctx.strokeStyle = '#4E3927';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-12, 5);
      ctx.lineTo(12, 5);
      ctx.lineTo(12, -7);
      ctx.lineTo(-10, -4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#EA7484';
      ctx.fillRect(-10.5, -0.5, 21.5, 3);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(-10, -7, 22, 3.2);
      ctx.fillStyle = '#C41E2A';
      ctx.beginPath();
      ctx.arc(4, -10.5, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;

    case 'pudding':
      plate(ctx, 16, 7);
      ctx.fillStyle = '#F9D466';
      ctx.strokeStyle = '#4E3718';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-10, 5);
      ctx.lineTo(10, 5);
      ctx.lineTo(7, -6);
      ctx.lineTo(-7, -6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#7C431C';
      ctx.beginPath();
      ctx.ellipse(0, -6.5, 7.2, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#D49D4A';
      ctx.beginPath();
      ctx.arc(-5, -10.5, 2.3, 0, Math.PI * 2);
      ctx.arc(5, -10.5, 2.3, 0, Math.PI * 2);
      ctx.fill();
      break;

    case 'matcha':
      cup(ctx, '#4F8A6E', '#F8F5EC', '#C41E2A', true);
      break;

    case 'soda':
      cup(ctx, '#38B874', '#86E2AE', '#C41E2A', false);
      ctx.fillStyle = '#FFFDF2';
      ctx.strokeStyle = '#3B2C26';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, -8, 6.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#C41E2A';
      ctx.beginPath();
      ctx.arc(-2, -13, 3, 0, Math.PI * 2);
      ctx.fill();
      break;

    case 'bubbletea':
      cup(ctx, '#C69160', '#E7C9A8', '#241C1A', false);
      ctx.fillStyle = '#2B1D16';
      for (const [px, py] of [[-4, 8], [0, 9], [4, 8], [-2, 5.5], [3, 5.5]]) {
        ctx.beginPath();
        ctx.arc(px, py, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
      break;

    case 'latte':
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#3B2C26';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, 10, 14, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      drawRoundedRect(ctx, -10, -6, 20, 15, 5);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(10.5, 1, 4.2, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.stroke();
      ctx.fillStyle = '#7E4D2C';
      ctx.beginPath();
      ctx.ellipse(0, -5, 8.2, 3.6, 0, 0, Math.PI * 2);
      ctx.fill();
      // Rosetta tulip latte art heart
      ctx.fillStyle = '#FFF7EA';
      ctx.beginPath();
      ctx.arc(0, -5.2, 3.4, 0, Math.PI * 2);
      ctx.arc(-2.6, -6.4, 1.8, 0, Math.PI * 2);
      ctx.arc(2.6, -6.4, 1.8, 0, Math.PI * 2);
      ctx.fill();
      break;

    case 'lemon_tea':
      cup(ctx, '#C86B24', '#E59B3E', '#C41E2A', true);
      // Fresh lemon wheel
      ctx.fillStyle = '#F6D34C';
      ctx.strokeStyle = '#B88914';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(-6, -7, 4.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFF5B8';
      ctx.beginPath();
      ctx.arc(-6, -7, 2.2, 0, Math.PI * 2);
      ctx.fill();
      break;
  }

  if (showSigBadge && itemId in MENU && MENU[itemId as DishId].signature) {
    drawStarShape(ctx, 13, -12, 6, '#E3B04B');
    drawStarShape(ctx, 13, -12, 2.8, '#FFF9E0');
  }

  ctx.restore();
}

export function drawHeldTray(
  ctx: CanvasRenderingContext2D,
  hands: HandItem[],
  cx: number,
  cy: number,
  scale = 1,
  bob = 0,
  hideIndex = -1,
): void {
  if (!hands.length) return;
  ctx.save();
  ctx.translate(cx, cy + bob);
  ctx.scale(scale, scale);

  const trayW = hands.length >= 2 ? 34 : 25;
  ctx.fillStyle = 'rgba(28, 23, 25, 0.2)';
  ctx.beginPath();
  ctx.ellipse(0, 7, trayW * 0.9, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#4A342A';
  ctx.strokeStyle = '#1C1719';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.ellipse(0, 2, trayW, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#C9A875';
  ctx.beginPath();
  ctx.ellipse(0, 0.5, trayW - 3.5, 6.2, 0, 0, Math.PI * 2);
  ctx.fill();

  hands.forEach((h, idx) => {
    if (idx === hideIndex) return;
    const ox = hands.length === 2 ? (idx === 0 ? -13 : 13) : 0;
    const oy = idx === 1 ? -4 : -2;
    drawDishIcon(ctx, h.kind === 'dirty' ? 'dirty' : h.itemId, ox, oy, 0.68, h.kind === 'food');
    if (h.orphaned) {
      ctx.strokeStyle = '#C41E2A';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(ox - 8, oy - 8);
      ctx.lineTo(ox + 8, oy + 8);
      ctx.moveTo(ox + 8, oy - 8);
      ctx.lineTo(ox - 8, oy + 8);
      ctx.stroke();
    }
  });

  ctx.restore();
}

export function drawActionBubble(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  kind: 'order' | 'reorder' | 'check' | 'dirty' | 'dish' | 'cheki',
  opts: { dishId?: DishId | null; pulse?: number; highlight?: boolean } = {},
): void {
  const { dishId = null, pulse = 0, highlight = false } = opts;
  const bounce = Math.sin(pulse * 6) * 3;
  const scale = highlight ? 1.12 + Math.sin(pulse * 10) * 0.05 : 1.0;

  ctx.save();
  ctx.translate(x, y + bounce);
  ctx.scale(scale, scale);

  const r = 24;
  ctx.fillStyle = 'rgba(28, 23, 25, 0.2)';
  ctx.beginPath();
  ctx.arc(0, 4, r, 0, Math.PI * 2);
  ctx.fill();

  let fill = '#FBF4EA';
  let ring = '#1C1719';
  if (kind === 'order') {
    fill = '#FFF1F2';
    ring = '#C41E2A';
  } else if (kind === 'reorder') {
    fill = '#FDF5DF';
    ring = '#D49A24';
  } else if (kind === 'check') {
    fill = '#FDF3D1';
    ring = '#B87A14';
  } else if (kind === 'dirty') {
    fill = '#F2E7DC';
    ring = '#7D5438';
  } else if (kind === 'cheki') {
    fill = '#FFF0F6';
    ring = '#7A1F4B';
  } else if (kind === 'dish') {
    fill = highlight ? '#E6F5EE' : '#FBF4EA';
    ring = highlight ? '#4F8A6E' : '#4A342A';
  }

  ctx.fillStyle = fill;
  ctx.strokeStyle = ring;
  ctx.lineWidth = highlight ? 4 : 3;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(-6, r - 3);
  ctx.lineTo(6, r - 3);
  ctx.lineTo(0, r + 7);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = ring;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-6, r - 1);
  ctx.lineTo(0, r + 7);
  ctx.lineTo(6, r - 1);
  ctx.stroke();

  if (kind === 'order') {
    ctx.fillStyle = '#FFF9E8';
    ctx.strokeStyle = '#3B2C26';
    ctx.lineWidth = 1.8;
    drawRoundedRect(ctx, -11, -12, 18, 22, 3);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#C2A878';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-7, -5);
    ctx.lineTo(3, -5);
    ctx.moveTo(-7, 0);
    ctx.lineTo(3, 0);
    ctx.moveTo(-7, 5);
    ctx.lineTo(1, 5);
    ctx.stroke();
    ctx.fillStyle = '#C41E2A';
    ctx.beginPath();
    ctx.arc(10, -9, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 13px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('!', 10, -4.5);
  } else if (kind === 'reorder') {
    drawDishIcon(ctx, 'parfait', -2, 2, 0.72);
    ctx.fillStyle = '#D49A24';
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(11, -10, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 13px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('+', 11, -5.5);
  } else if (kind === 'check') {
    ctx.fillStyle = '#E3B04B';
    ctx.strokeStyle = '#875F0D';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFF0B8';
    ctx.beginPath();
    ctx.arc(-4, -5, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#5E3A00';
    ctx.font = '900 18px "Anton", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('$', 0, 6.5);
  } else if (kind === 'cheki') {
    // Retro instant camera icon with rainbow stripe, lens glint & warm flash bulb
    ctx.fillStyle = '#FFF8F2';
    ctx.strokeStyle = '#7A1F4B';
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, -14, -10, 28, 22, 6);
    ctx.fill();
    ctx.stroke();
    // Classic rainbow band
    ctx.fillStyle = '#EA7484';
    ctx.fillRect(-12, 4, 24, 2.2);
    ctx.fillStyle = '#F6C95B';
    ctx.fillRect(-12, 6.2, 24, 2.2);
    // Upper viewfinder & flash
    ctx.fillStyle = '#7A1F4B';
    drawRoundedRect(ctx, -10, -7, 6, 4.5, 1.5);
    ctx.fill();
    ctx.fillStyle = '#F6C95B';
    ctx.strokeStyle = '#7A1F4B';
    ctx.lineWidth = 1.4;
    drawRoundedRect(ctx, 5, -7.5, 6, 5, 1.5);
    ctx.fill();
    ctx.stroke();
    // Center lens
    ctx.fillStyle = '#2B1622';
    ctx.strokeStyle = '#7A1F4B';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 1.5, 6.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#6C4B68';
    ctx.beginPath();
    ctx.arc(0, 1.5, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(-2, -0.5, 1.8, 0, Math.PI * 2);
    ctx.fill();
    // Sparkle accent
    drawStarShape(ctx, 13, -11, 5.2, '#F6C95B');
  } else if (kind === 'dirty') {
    drawDishIcon(ctx, 'dirty', 0, 2, 0.85);
    drawStarShape(ctx, 13, -11, 5.5, '#4F8A6E');
  } else if (kind === 'dish' && dishId) {
    drawDishIcon(ctx, dishId, 0, 1, 0.88, true);
  }

  ctx.restore();
}
