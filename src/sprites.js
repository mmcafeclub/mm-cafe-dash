/**
 * MM Cafe Dash — Stage 3 Sprite & Arcade Icon Renderer
 * - Loads per-character animation atlases + Hero Key Art + Bust Avatars
 * - 8-direction walk picker & foot-anchored frame renderer
 * - 12 crisp vector menu items, 6 guest types with 4-way seating
 * - Zero-text diegetic icons (Order notepad, Reorder sparkle, Gold coin check, Sponge clean, Bouncing guide arrow)
 * - Flying tickets, coin arcs, hearts, stars, and confetti particles
 */

import { ATLAS_MANIFEST } from './atlas_manifest.js';
import { CHARACTERS } from './config.js';

const atlases = new Map();
const heroes = new Map();
const busts = new Map();

function loadImageWithFallback(primarySrc, fallbackSrc) {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => {
      if (fallbackSrc && fallbackSrc !== primarySrc) {
        const alt = new Image();
        alt.decoding = 'async';
        alt.onload = () => resolve(alt);
        alt.onerror = () => resolve(null);
        alt.src = fallbackSrc;
      } else {
        resolve(null);
      }
    };
    img.src = primarySrc;
  });
}

export async function preloadAllAssets() {
  const tasks = [];
  for (const ch of CHARACTERS) {
    const entry = ATLAS_MANIFEST.characters[ch.id];
    if (entry) {
      tasks.push(
        loadImageWithFallback(entry.image, entry.imagePng).then((img) => {
          if (img) atlases.set(ch.id, img);
          return { key: `atlas_${ch.id}`, ok: Boolean(img) };
        })
      );
    }
    tasks.push(
      loadImageWithFallback(ch.heroArt, ch.heroArtPng).then((img) => {
        if (img) heroes.set(ch.id, img);
        return { key: `hero_${ch.id}`, ok: Boolean(img) };
      })
    );
    tasks.push(
      loadImageWithFallback(ch.bustArt, ch.bustArtPng).then((img) => {
        if (img) busts.set(ch.id, img);
        return { key: `bust_${ch.id}`, ok: Boolean(img) };
      })
    );
  }
  return Promise.all(tasks);
}

export function getHeroImage(charId) {
  return heroes.get(charId) || null;
}

export function getBustImage(charId) {
  return busts.get(charId) || null;
}

export function pickWalkDirection(vx, vy) {
  const angle = Math.atan2(vy, vx);
  const octant = Math.round(angle / (Math.PI / 4));
  const key = ((octant % 8) + 8) % 8;
  switch (key) {
    case 0: return { dir: 'E', anim: 'walk_e', flipX: false };
    case 1: return { dir: 'SE', anim: 'walk_se', flipX: false };
    case 2: return { dir: 'S', anim: 'walk_s', flipX: false };
    case 3: return { dir: 'SW', anim: 'walk_se', flipX: true };
    case 4: return { dir: 'W', anim: 'walk_e', flipX: true };
    case 5: return { dir: 'NW', anim: 'walk_ne', flipX: true };
    case 6: return { dir: 'N', anim: 'walk_n', flipX: false };
    case 7: return { dir: 'NE', anim: 'walk_ne', flipX: false };
    default: return { dir: 'S', anim: 'walk_s', flipX: false };
  }
}

export function drawCharacterFrame(ctx, charId, animName, frameOffset, x, y, drawH, flipX = false) {
  const img = atlases.get(charId);
  const meta = ATLAS_MANIFEST.characters[charId];
  const cell = ATLAS_MANIFEST.cell;
  if (!img || !meta) return false;

  const frames = meta.anims[animName] || meta.anims.idle_front || meta.anims.walk_s || [0];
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

export function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function drawHeldTray(ctx, hands, cx, cy, scale = 1, bob = 0) {
  if (!hands || hands.length === 0) return;
  ctx.save();
  ctx.translate(cx, cy + bob);
  ctx.scale(scale, scale);

  const trayW = hands.length >= 2 ? 34 : 25;
  ctx.fillStyle = 'rgba(24, 26, 32, 0.16)';
  ctx.beginPath();
  ctx.ellipse(0, 7, trayW * 0.9, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#c8ced6';
  ctx.strokeStyle = '#383f47';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.ellipse(0, 2, trayW, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#f2f4f7';
  ctx.beginPath();
  ctx.ellipse(0, 0.5, trayW - 4, 6.2, 0, 0, Math.PI * 2);
  ctx.fill();

  hands.forEach((h, idx) => {
    const ox = hands.length === 2 ? (idx === 0 ? -13 : 13) : 0;
    const oy = idx === 1 ? -4 : -2;
    drawDishIcon(ctx, h.kind === 'dirty' ? 'dirty' : h.itemId, ox, oy, 0.68);
  });

  ctx.restore();
}

/**
 * Pure icon-driven arcade action bubbles (zero reading required for kids!).
 * kind: 'order' | 'reorder' | 'check' | 'dirty' | 'dish'
 */
export function drawActionBubble(ctx, x, y, kind, opts = {}) {
  const { dishId = null, pulse = 0, highlight = false } = opts;
  const bounce = Math.sin(pulse * 6) * 3;
  const scale = highlight ? 1.12 + Math.sin(pulse * 10) * 0.05 : 1.0;

  ctx.save();
  ctx.translate(x, y + bounce);
  ctx.scale(scale, scale);

  const r = 24;
  // Drop shadow
  ctx.fillStyle = 'rgba(24, 26, 32, 0.18)';
  ctx.beginPath();
  ctx.arc(0, 4, r, 0, Math.PI * 2);
  ctx.fill();

  // Bubble fill & bold arcade border
  let fill = '#ffffff';
  let ring = '#1e1b24';
  if (kind === 'order') {
    fill = '#fff5f6';
    ring = '#e63950';
  } else if (kind === 'reorder') {
    fill = '#fff9e6';
    ring = '#f59e0b';
  } else if (kind === 'check') {
    fill = '#fff8db';
    ring = '#d98a00';
  } else if (kind === 'dirty') {
    fill = '#f3ece4';
    ring = '#8b5e3c';
  } else if (kind === 'dish') {
    fill = highlight ? '#ebfff4' : '#ffffff';
    ring = highlight ? '#1ea968' : '#2f3a47';
  }

  ctx.fillStyle = fill;
  ctx.strokeStyle = ring;
  ctx.lineWidth = highlight ? 4 : 3;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Small speech tail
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

  // Icon content
  if (kind === 'order') {
    // Crisp notepad + red exclamation mark
    ctx.fillStyle = '#fff9e6';
    ctx.strokeStyle = '#3b332b';
    ctx.lineWidth = 1.8;
    drawRoundedRect(ctx, -11, -12, 18, 22, 3);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#c2a878';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-7, -5);
    ctx.lineTo(3, -5);
    ctx.moveTo(-7, 0);
    ctx.lineTo(3, 0);
    ctx.moveTo(-7, 5);
    ctx.lineTo(1, 5);
    ctx.stroke();
    // Red `!` badge
    ctx.fillStyle = '#e63950';
    ctx.beginPath();
    ctx.arc(10, -9, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('!', 10, -4.5);
  } else if (kind === 'reorder') {
    // Cute parfait silhouette + golden `+`
    drawDishIcon(ctx, 'parfait', -2, 2, 0.72);
    ctx.fillStyle = '#f59e0b';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(11, -10, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('+', 11, -5.5);
  } else if (kind === 'check') {
    // Shiny gold coin with `$`
    ctx.fillStyle = '#ffc837';
    ctx.strokeStyle = '#996000';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffe58f';
    ctx.beginPath();
    ctx.arc(-4, -5, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7c4800';
    ctx.font = '900 18px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('$', 0, 6.5);
  } else if (kind === 'dirty') {
    drawDishIcon(ctx, 'dirty', 0, 2, 0.85);
    drawStarShape(ctx, 13, -11, 5.5, '#38bdf8');
  } else if (kind === 'dish' && dishId) {
    drawDishIcon(ctx, dishId, 0, 1, 0.88);
  }

  ctx.restore();
}

/**
 * Bouncing golden pointer arrow for zero-text Stage 1 first-time visual guidance.
 */
export function drawGuideArrow(ctx, x, y, phase) {
  const bob = Math.sin(phase * 7) * 7;
  ctx.save();
  ctx.translate(x, y + bob);

  // Soft outer glow
  ctx.fillStyle = 'rgba(255, 196, 36, 0.32)';
  ctx.beginPath();
  ctx.arc(0, -10, 20, 0, Math.PI * 2);
  ctx.fill();

  // Chunky downward arcade arrow
  ctx.fillStyle = '#ffc837';
  ctx.strokeStyle = '#1e1b24';
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 10);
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

export function drawDishIcon(ctx, itemId, cx, cy, scale = 1) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  if (itemId === 'ticket') {
    ctx.fillStyle = '#fff9e6';
    ctx.strokeStyle = '#8b6214';
    ctx.lineWidth = 1.8;
    drawRoundedRect(ctx, -10, -13, 20, 26, 3);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#e63950';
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
      ctx.fillStyle = i % 2 === 0 ? '#eae6de' : '#ddd7cc';
      ctx.strokeStyle = '#5c5247';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, oy, 16 - i * 1.2, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = '#a36b43';
    ctx.beginPath();
    ctx.arc(-5, -3.5, 1.8, 0, Math.PI * 2);
    ctx.arc(4, -4.5, 1.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#7b7f86';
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
      ctx.fillStyle = '#f8cb4c';
      ctx.strokeStyle = '#3b2e26';
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.ellipse(0, 1, 13.5, 8.2, -0.05, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath();
      ctx.ellipse(-4, -2.5, 4.6, 2, -0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#e63950';
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-6, 2);
      ctx.quadraticCurveTo(-2.5, -3, 0, 2);
      ctx.quadraticCurveTo(2.5, 5, 6, 0);
      ctx.stroke();
      break;

    case 'curry':
      plate(ctx, 19, 9);
      ctx.fillStyle = '#ad5c22';
      ctx.strokeStyle = '#3b2618';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(-4, 2, 11.5, 6.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fffdf8';
      ctx.beginPath();
      ctx.ellipse(6, 0, 9.5, 6.8, 0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f28522';
      ctx.beginPath();
      ctx.arc(-8, 1.5, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f4d378';
      ctx.beginPath();
      ctx.arc(-3, 4.2, 2.0, 0, Math.PI * 2);
      ctx.fill();
      break;

    case 'napolitan':
      plate(ctx, 19, 9);
      ctx.fillStyle = '#e05634';
      ctx.strokeStyle = '#4e2016';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, 1, 13.5, 7.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#f79554';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 1, 8, 0.2, 2.5);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-1, -1, 5, 3.2, 5.8);
      ctx.stroke();
      ctx.fillStyle = '#4c9a4c';
      ctx.beginPath();
      ctx.arc(6, -1, 2.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#b93131';
      ctx.beginPath();
      ctx.arc(-5, -2, 2.5, 0, Math.PI * 2);
      ctx.fill();
      break;

    case 'pancakes':
      plate(ctx, 18, 8);
      for (let i = 0; i < 2; i++) {
        const oy = 2.5 - i * 6.2;
        ctx.fillStyle = '#e8a458';
        ctx.strokeStyle = '#3b2e26';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(0, oy, 13, 5.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#f6c57a';
        ctx.beginPath();
        ctx.ellipse(0, oy - 1, 10.5, 4, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#fff099';
      ctx.strokeStyle = '#b8861d';
      ctx.lineWidth = 1.1;
      drawRoundedRect(ctx, -4, -9.5, 8, 4.4, 1.4);
      ctx.fill();
      ctx.stroke();
      break;

    case 'sando':
      plate(ctx, 18, 7.5);
      for (const ox of [-5.5, 5.5]) {
        ctx.fillStyle = '#fffaf0';
        ctx.strokeStyle = '#7a5c3c';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(ox - 8, 5);
        ctx.lineTo(ox, -9);
        ctx.lineTo(ox + 8, 5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#e63950';
        ctx.beginPath();
        ctx.arc(ox, -1, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#6db357';
        ctx.beginPath();
        ctx.arc(ox - 3.5, 3, 2, 0, Math.PI * 2);
        ctx.fill();
      }
      break;

    case 'parfait':
      ctx.fillStyle = '#eaf6fb';
      ctx.strokeStyle = '#3b2e26';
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
      ctx.fillStyle = '#ff8fab';
      ctx.beginPath();
      ctx.moveTo(-6.5, -1);
      ctx.lineTo(6.5, -1);
      ctx.lineTo(4.2, 8.5);
      ctx.lineTo(-4.2, 8.5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fffaf5';
      ctx.strokeStyle = '#3b2e26';
      ctx.beginPath();
      ctx.arc(0, -5.5, 8, Math.PI, 0, false);
      ctx.arc(0, -9.5, 5, Math.PI, 0, false);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e63950';
      ctx.beginPath();
      ctx.ellipse(2.5, -12.5, 4, 4.6, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;

    case 'shortcake':
      plate(ctx, 18, 7.5);
      ctx.fillStyle = '#fff5dc';
      ctx.strokeStyle = '#4e3927';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-12, 5);
      ctx.lineTo(12, 5);
      ctx.lineTo(12, -7);
      ctx.lineTo(-10, -4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f5829a';
      ctx.fillRect(-10.5, -0.5, 21.5, 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-10, -7, 22, 3.2);
      ctx.fillStyle = '#e63950';
      ctx.beginPath();
      ctx.arc(4, -10.5, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;

    case 'pudding':
      plate(ctx, 16, 7);
      ctx.fillStyle = '#f9d466';
      ctx.strokeStyle = '#4e3718';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-10, 5);
      ctx.lineTo(10, 5);
      ctx.lineTo(7, -6);
      ctx.lineTo(-7, -6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#7c431c';
      ctx.beginPath();
      ctx.ellipse(0, -6.5, 7.2, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#d49d4a';
      ctx.beginPath();
      ctx.arc(-5, -10.5, 2.3, 0, Math.PI * 2);
      ctx.arc(5, -10.5, 2.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#4a3020';
      ctx.beginPath();
      ctx.arc(-2.5, -1, 1.1, 0, Math.PI * 2);
      ctx.arc(2.5, -1, 1.1, 0, Math.PI * 2);
      ctx.fill();
      break;

    case 'matcha':
      cup(ctx, '#58a85e', '#f8f5ec', '#e63950', true);
      break;

    case 'soda':
      cup(ctx, '#38c778', '#7be0a5', '#e63950', false);
      ctx.fillStyle = '#fffdf2';
      ctx.strokeStyle = '#3b2e26';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, -8, 6.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e63950';
      ctx.beginPath();
      ctx.arc(-2, -13, 3, 0, Math.PI * 2);
      ctx.fill();
      break;

    case 'bubbletea':
      cup(ctx, '#d7a97e', '#e7c9a8', '#2d2622', false);
      ctx.fillStyle = '#33241c';
      for (const [px, py] of [[-4, 8], [0, 9], [4, 8], [-2, 5.5], [3, 5.5]]) {
        ctx.beginPath();
        ctx.arc(px, py, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
      break;

    case 'latte':
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#3b2e26';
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
      ctx.fillStyle = '#8b5a34';
      ctx.beginPath();
      ctx.ellipse(0, -5, 8.2, 3.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fffaf0';
      ctx.beginPath();
      ctx.arc(0, -5.2, 3.4, 0, Math.PI * 2);
      ctx.arc(-3, -7.2, 1.6, 0, Math.PI * 2);
      ctx.arc(3, -7.2, 1.6, 0, Math.PI * 2);
      ctx.fill();
      break;

    default:
      plate(ctx, 16, 8);
      break;
  }

  ctx.restore();
}

function plate(ctx, rx, ry) {
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#3b2e26';
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.ellipse(0, 5, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

function cup(ctx, topColor, bottomColor, strawColor, ice) {
  ctx.fillStyle = '#eef5f7';
  ctx.strokeStyle = '#3b2e26';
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
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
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

export function drawGuestAvatar(ctx, member, x, y, opts = {}) {
  const {
    mood = 'happy',
    facing = 'front',
    guestType = 'casual',
    scale = 1,
    bob = 0,
    readingMenu = false,
    isVip = false,
    isRegular = false,
  } = opts;

  ctx.save();
  ctx.translate(x, y + bob);
  ctx.scale(scale, scale);
  const flip = facing === 'left' ? -1 : 1;
  ctx.scale(flip, 1);

  ctx.fillStyle = 'rgba(24, 26, 32, 0.14)';
  ctx.beginPath();
  ctx.ellipse(0, 18, 14, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = member.shirtColor;
  ctx.strokeStyle = '#241e1b';
  ctx.lineWidth = 1.8;
  drawRoundedRect(ctx, -11, 0, 22, 18, 7);
  ctx.fill();
  ctx.stroke();

  if (guestType === 'office' && facing !== 'back') {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(-4, 0);
    ctx.lineTo(4, 0);
    ctx.lineTo(0, 6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#8b2936';
    ctx.beginPath();
    ctx.moveTo(-1.5, 2);
    ctx.lineTo(1.5, 2);
    ctx.lineTo(2, 11);
    ctx.lineTo(0, 13.5);
    ctx.lineTo(-2, 11);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = member.skinColor;
  ctx.strokeStyle = '#241e1b';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, -11, 12.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = member.hairColor;
  if (facing === 'back') {
    ctx.beginPath();
    ctx.arc(0, -12, 12.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(facing === 'right' ? -1.5 : 0, -13.5, 12.8, Math.PI * 0.94, Math.PI * 2.06);
    if (member.hairStyle === 'bun') {
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-2, -26.5, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (member.hairStyle === 'bob') {
      ctx.lineTo(13, -4);
      ctx.lineTo(8, -8);
      ctx.lineTo(-8, -8);
      ctx.lineTo(-13, -4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  if (facing !== 'back') {
    const faceShift = facing === 'right' ? 3.5 : 0;
    ctx.fillStyle = '#241e1b';
    if (mood === 'angry') {
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.moveTo(faceShift - 5.5, -12);
      ctx.lineTo(faceShift - 2, -10);
      ctx.moveTo(faceShift + 5.5, -12);
      ctx.lineTo(faceShift + 2, -10);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(faceShift - 3.6, -9, 1.3, 0, Math.PI * 2);
      ctx.arc(faceShift + 3.6, -9, 1.3, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(faceShift - 3.8, -10, 1.6, 0, Math.PI * 2);
      ctx.arc(faceShift + 3.8, -10, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }

    if (mood === 'happy') {
      ctx.fillStyle = 'rgba(230, 88, 112, 0.36)';
      ctx.beginPath();
      ctx.ellipse(faceShift - 6.8, -7, 2.3, 1.4, 0, 0, Math.PI * 2);
      ctx.ellipse(faceShift + 6.8, -7, 2.3, 1.4, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = '#4a302b';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (mood === 'happy') ctx.arc(faceShift, -6.5, 2.7, 0.1, Math.PI - 0.1);
    else if (mood === 'angry') ctx.arc(faceShift, -2.5, 2.7, Math.PI + 0.2, -0.2);
    else {
      ctx.moveTo(faceShift - 2.3, -5.2);
      ctx.lineTo(faceShift + 2.3, -5.2);
    }
    ctx.stroke();
  }

  if (isVip) {
    ctx.fillStyle = '#ffc837';
    ctx.strokeStyle = '#8b6208';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(0, -23.5, 11.5, 4.8, -0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -28.5, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (isRegular) {
    drawHeartShape(ctx, 10, -26, 6.2, '#e63950');
  }

  if (readingMenu) {
    ctx.fillStyle = '#fff9ec';
    ctx.strokeStyle = '#7e6540';
    ctx.lineWidth = 1.4;
    drawRoundedRect(ctx, -9, 2, 18, 12, 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, 2);
    ctx.lineTo(0, 14);
    ctx.stroke();
  }

  ctx.restore();
}

export function drawHeartMeter(ctx, cx, cy, hearts, maxHearts = 5, frozen = false, pulsePhase = 0) {
  const size = 6.2;
  const gap = 11.4;
  const startX = cx - ((maxHearts - 1) * gap) / 2;
  const lowPulse = hearts <= 1.5 ? 1 + Math.sin(pulsePhase * 12) * 0.18 : 1;

  ctx.save();
  const pillW = maxHearts * gap + 10;
  ctx.fillStyle = frozen ? 'rgba(229, 245, 255, 0.96)' : 'rgba(255, 255, 255, 0.95)';
  ctx.strokeStyle = frozen ? '#38bdf8' : (hearts <= 1.5 ? '#e63950' : '#c9cbc2');
  ctx.lineWidth = hearts <= 1.5 ? 1.8 : 1.3;
  drawRoundedRect(ctx, cx - pillW / 2, cy - 8, pillW, 16, 8);
  ctx.fill();
  ctx.stroke();

  for (let i = 0; i < maxHearts; i++) {
    const hx = startX + i * gap;
    const fillAmt = Math.max(0, Math.min(1, hearts - i));
    const color = frozen ? '#38bdf8' : (fillAmt > 0 ? '#e63950' : '#dcded7');
    drawHeartShape(ctx, hx, cy - 3.2, size * (i === Math.floor(hearts) && fillAmt > 0 ? lowPulse : 1), color);
  }
  ctx.restore();
}

export function drawHeartShape(ctx, x, y, size, color) {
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

export function drawStarShape(ctx, x, y, radius, color) {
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

export function drawSpeechBubble(ctx, x, y, text, accent = '#1e1b24') {
  ctx.save();
  ctx.font = '800 12px system-ui, -apple-system, sans-serif';
  const tw = ctx.measureText(text).width;
  const bw = Math.max(54, tw + 18);
  const bh = 24;
  const bx = x - bw / 2;
  const by = y - bh;

  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.2;
  drawRoundedRect(ctx, bx, by, bw, bh, 10);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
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

  ctx.fillStyle = '#1e1b24';
  ctx.textAlign = 'center';
  ctx.fillText(text, x, by + 16);
  ctx.restore();
}
