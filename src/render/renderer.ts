import { RULES, TABLE_COLOR_META } from '../core/config.ts';
import type { ActionItem, GameState, SeenTips, TableState } from '../core/types.ts';
import { computeWalkPath } from '../sim/pathing.ts';
import { cosmeticRange, lerp } from '../sim/rng.ts';
import { computeCheckPayout } from '../sim/scoring.ts';
import { drawCharacterFrame, type CharacterDrawTransform } from './assets.ts';
import { drawActionBubble, drawDishIcon, drawHeldTray } from './dishes.ts';
import { drawCachedEnvironment } from './environment.ts';
import { drawGuestAvatar } from './guests.ts';
import {
  drawColorMotif,
  drawGuideArrow,
  drawHeartMeter,
  drawHeartShape,
  drawRoundedRect,
  drawSpeechBubble,
  drawStarShape,
} from './primitives.ts';

export interface HitTarget {
  type: 'kitchen_window' | 'dish_drop' | 'queue' | 'table' | 'waypoint' | 'table_accent';
  id: number | string;
  queueIndex?: number;
}

export interface WaypointBadge {
  action: ActionItem;
  x: number;
  y: number;
  stepNum: number;
  isCurrent: boolean;
  queueIndex: number | null;
}

export interface RenderContextState {
  hoverTarget: HitTarget | null;
  draggingQueueId: number | null;
  dragPos: { x: number; y: number };
  uiClock: number;
  dpr: number;
  reducedShake: boolean;
  seenTips: SeenTips;
  showTutorialGuides?: boolean;
}

/**
 * Single source of truth for commitment badge coordinates — used by BOTH
 * renderer (`drawActionWaypoints`) AND hit-testing (`hitTestScene`) so badges
 * never overlap heart meters and tap targets match drawn badges pixel-for-pixel.
 */
export function getWaypointBadges(state: GameState): WaypointBadge[] {
  const badges: WaypointBadge[] = [];
  const all: Array<{ action: ActionItem; isCurrent: boolean; queueIndex: number | null }> = [];
  if (state.waitress.currentAction) {
    all.push({ action: state.waitress.currentAction, isCurrent: true, queueIndex: null });
  }
  state.waitress.actionQueue.forEach((a, i) => {
    all.push({ action: a, isCurrent: false, queueIndex: i });
  });

  const stackCounts = new Map<string, number>();
  all.forEach(({ action, isCurrent, queueIndex }, idx) => {
    let bx = action.x;
    let by = action.y - 4;
    let key = `${action.type}:${action.targetId}`;

    if (action.type === 'pickup_food' && typeof action.targetId === 'number') {
      const lw = state.layout.kitchen.windows[action.targetId];
      if (lw) {
        bx = lw.x - lw.w / 2 + 20;
        by = lw.y + lw.h / 2 - 4;
        key = `win:${action.targetId}`;
      }
    } else if (action.type === 'drop_dishes') {
      const dd = state.layout.dishDrop;
      bx = dd.x + dd.w / 2;
      by = dd.y + dd.h - 4;
      key = 'drop';
    } else if (typeof action.targetId === 'number') {
      const tbl = state.tables.find((t) => t.id === action.targetId);
      if (tbl) {
        bx = tbl.x + tbl.w / 2 - 6;
        by = tbl.y + tbl.h / 2 + 8;
        key = `tbl:${tbl.id}`;
      }
    }

    const offsetIdx = stackCounts.get(key) ?? 0;
    stackCounts.set(key, offsetIdx + 1);
    bx -= offsetIdx * 34;

    badges.push({
      action,
      x: bx,
      y: by,
      stepNum: idx + 1,
      isCurrent,
      queueIndex,
    });
  });

  return badges;
}

export function hitTestScene(state: GameState, x: number, y: number): HitTarget | null {
  // 1. Check queued action commitment badges first (shared coords with renderer, generous 28px radius)
  const badges = getWaypointBadges(state);
  for (let i = badges.length - 1; i >= 0; i--) {
    const b = badges[i];
    if (b.queueIndex === null) continue;
    if (Math.hypot(x - b.x, y - b.y) <= 28) {
      return { type: 'waypoint', id: b.queueIndex, queueIndex: b.queueIndex };
    }
  }

  // 2. Check realistic 2-Window Kitchen Pass
  for (const win of state.layout.kitchen.windows) {
    if (
      x >= win.x - win.w / 2 - 10 &&
      x <= win.x + win.w / 2 + 10 &&
      y >= win.y - win.h / 2 - 14 &&
      y <= win.y + win.h / 2 + 18
    ) {
      return { type: 'kitchen_window', id: win.idx };
    }
  }

  // 3. Dish Return Station
  const dd = state.layout.dishDrop;
  if (x >= dd.x - 10 && x <= dd.x + dd.w + 10 && y >= dd.y - 10 && y <= dd.y + dd.h + 14) {
    return { type: 'dish_drop', id: 'dish_drop' };
  }

  // 4. Queue cards
  for (const g of state.queue) {
    if (x >= g.x - 68 && x <= g.x + 68 && y >= g.y - 48 && y <= g.y + 48) {
      return { type: 'queue', id: g.id };
    }
  }

  // 5. Optional on-table Chef's Touch accent ring (never blocks seating or service!)
  if (state.tableAccent && state.selectedQueueId === null) {
    const primaryTbl = state.tables.find((t) => t.id === state.tableAccent!.tableId);
    if (primaryTbl?.state === 'eating' && Math.hypot(x - state.tableAccent.x, y - state.tableAccent.y) <= 44) {
      return { type: 'table_accent', id: state.tableAccent.id };
    }
  }

  // 6. Dining tables (generous hitboxes including chairs & action bubbles)
  for (const tbl of state.tables) {
    const hw = tbl.w / 2 + (tbl.seats === 2 ? 56 : 26);
    const hh = tbl.h / 2 + 24;
    if (x >= tbl.x - hw && x <= tbl.x + hw && y >= tbl.y - hh - 82 && y <= tbl.y + hh + 34) {
      return { type: 'table', id: tbl.id };
    }
  }

  return null;
}

export function renderGameScene(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  rc: RenderContextState,
): void {
  const { stageW, stageH } = state.layout;
  ctx.save();
  ctx.clearRect(0, 0, stageW, stageH);

  // Subtle arcade screen shake (cosmetic RNG stream + reduced-motion guard)
  if (state.shakeTimer > 0 && !rc.reducedShake) {
    const mag = state.shakeMag * Math.min(1, state.shakeTimer / 0.25);
    ctx.translate(cosmeticRange(-mag, mag), cosmeticRange(-mag, mag));
  }

  // 1. Offscreen-cached bistro shell
  drawCachedEnvironment(ctx, state.layout, rc.dpr);

  // 2. Fever Time / Peak Hour ambient border
  if (state.feverTimer > 0) {
    drawFeverOverlay(ctx, stageW, stageH, rc.uiClock);
  } else if (state.peakHourTimer > 0) {
    const a = 0.06 + Math.sin(rc.uiClock * 7) * 0.03;
    ctx.strokeStyle = `rgba(196, 30, 42, ${a * 4})`;
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, stageW - 10, stageH - 10);
  }

  // 3. Kitchen Pass & Dish Return stations
  drawKitchenPass(ctx, state, rc);
  drawDishDrop(ctx, state, rc);

  // 4. Immediate tap selection ripples underneath actors
  drawTapRipples(ctx, state);

  // 5. Depth-sorted physical floor (tables WITHOUT bubbles/hearts + waitress + walking guests)
  const drawables: Array<{ y: number; draw: () => void }> = [];
  for (const t of state.tables) {
    drawables.push({ y: t.y, draw: () => drawTable(ctx, state, t, rc) });
  }
  drawables.push({ y: state.waitress.y, draw: () => drawWaitress(ctx, state, rc) });
  drawables.sort((a, b) => a.y - b.y);
  drawables.forEach((d) => d.draw());

  // Smooth dish transfer arc & automatic on-table signature garnishes over tabletops
  drawActiveHandoff(ctx, state);
  drawTableFlourishes(ctx, state, rc);

  drawWalkingGuests(ctx, state, rc);

  // 6. Queue cards on left carpet
  drawQueue(ctx, state, rc);

  // 7. Honest route path & numbered commitment badges ABOVE tables so they are never hidden
  drawActionWaypoints(ctx, state, rc);

  // 8. Flying tickets, coins, decorative particles, confetti, floating scores & skipped markers
  drawFlyingEffects(ctx, state);
  drawParticlesAndText(ctx, state);
  drawSkippedMarkers(ctx, state);

  // 9. Priority gameplay signals (bubbles + hearts sorted so lowest-patience urgent tables stay on top!)
  drawTableSignals(ctx, state, rc);
  drawTableAccent(ctx, state, rc);

  // 10. Level 1 visual coaching arrows (including double pickup & double dirty return)
  drawFirstTimeGuide(ctx, state, rc);

  // 11. Walkout hit-flash vignette
  if (state.hitFlashTimer > 0) {
    ctx.strokeStyle = `rgba(196, 30, 42, ${Math.min(0.65, state.hitFlashTimer * 1.7)})`;
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, stageW - 14, stageH - 14);
  }

  ctx.restore();
}

function drawFeverOverlay(c: CanvasRenderingContext2D, w: number, h: number, clock: number): void {
  c.save();
  const pulse = 0.08 + Math.sin(clock * 12) * 0.04;
  c.fillStyle = `rgba(196, 30, 42, ${pulse})`;
  c.fillRect(0, 0, w, h);

  // Diagonal Persona-style speed lines along borders
  c.strokeStyle = 'rgba(227, 176, 75, 0.25)';
  c.lineWidth = 3;
  const offset = (clock * 180) % 60;
  for (let i = -2; i < 30; i++) {
    const x = i * 60 + offset;
    c.beginPath();
    c.moveTo(x, 0);
    c.lineTo(x - 160, h);
    c.stroke();
  }
  c.strokeStyle = '#E3B04B';
  c.lineWidth = 8;
  c.strokeRect(4, 4, w - 8, h - 8);
  c.restore();
}

function drawKitchenPass(c: CanvasRenderingContext2D, state: GameState, rc: RenderContextState): void {
  const kp = state.layout.kitchen;
  c.save();

  // Top label + live Cooking Rail showing sizzling pan progress dots
  c.fillStyle = '#F4E7D6';
  c.font = '800 10px "Plus Jakarta Sans", system-ui, sans-serif';
  c.textAlign = 'left';
  c.fillText('KITCHEN PASS', kp.x + 16, kp.y + 18);

  // Compact burner rail on top right of pass header
  const maxCooks = state.level.cooks;
  const railStartX = kp.x + kp.w - 18 - maxCooks * 44;
  for (let i = 0; i < maxCooks; i++) {
    const rx = railStartX + i * 44;
    const ry = kp.y + 14;
    const order = state.cookingOrders[i];

    c.fillStyle = order ? '#1C1719' : 'rgba(251, 244, 234, 0.16)';
    c.strokeStyle = order ? '#E3B04B' : 'rgba(251, 244, 234, 0.35)';
    c.lineWidth = 1.6;
    drawRoundedRect(c, rx, ry - 9, 38, 18, 9);
    c.fill();
    c.stroke();

    if (order) {
      const ratio = 1 - Math.max(0, order.cookTimer) / Math.max(0.1, order.cookDuration);
      c.fillStyle = '#E3B04B';
      drawRoundedRect(c, rx + 3, ry + 3, 32 * ratio, 4, 2);
      c.fill();
      c.fillStyle = '#FBF4EA';
      c.font = '900 9px "Plus Jakarta Sans", system-ui, sans-serif';
      c.textAlign = 'center';
      c.fillText(`T${order.tableId}`, rx + 19, ry + 0.5);
    }
  }

  // Two realistic Service Windows
  for (const lw of kp.windows) {
    const win = state.passWindows[lw.idx];
    const isHover = rc.hoverTarget?.type === 'kitchen_window' && rc.hoverTarget.id === lw.idx;
    const isReady = win.state === 'ready' && win.dish !== null;
    const pulse = isReady ? Math.sin(win.pulse) * 3.0 : 0;
    const slideOffset = win.slideIn * 14;

    c.save();
    // Warm brushed-brass recessed window well
    c.fillStyle = isReady ? '#E9F6EE' : '#F4ECE0';
    c.strokeStyle = isReady ? (isHover ? '#2D5844' : '#4F8A6E') : '#C9A875';
    c.lineWidth = isReady ? (isHover ? 4.2 : 3.2) : 2.2;
    drawRoundedRect(c, lw.x - lw.w / 2, lw.y - lw.h / 2 - pulse * 0.25, lw.w, lw.h, 13);
    c.fill();
    c.stroke();

    if (!isReady) {
      // Heat lamp plate outline
      c.strokeStyle = 'rgba(130, 102, 82, 0.22)';
      c.lineWidth = 2;
      c.setLineDash([5, 5]);
      c.beginPath();
      c.arc(lw.x, lw.y + 1, 20, 0, Math.PI * 2);
      c.stroke();
      c.setLineDash([]);
      c.fillStyle = 'rgba(130, 102, 82, 0.42)';
      c.font = '700 10px "Plus Jakarta Sans", system-ui, sans-serif';
      c.textAlign = 'center';
      c.fillText(`WINDOW ${lw.idx + 1}`, lw.x, lw.y + 4);
    } else if (win.dish) {
      drawDishIcon(c, win.dish.itemId, lw.x - 10, lw.y + 2 - pulse * 0.4 - slideOffset, 1.25, true);

      // Bold table destination badge
      c.fillStyle = '#4F8A6E';
      c.strokeStyle = '#1C1719';
      c.lineWidth = 2.2;
      c.beginPath();
      c.arc(lw.x + 42, lw.y - 12, 16, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.fillStyle = '#FFFFFF';
      c.font = '900 14px "Anton", system-ui, sans-serif';
      c.textAlign = 'center';
      c.fillText(`${win.dish.tableId}`, lw.x + 42, lw.y - 7);

      // Ready indicator chip
      c.fillStyle = '#1C1719';
      drawRoundedRect(c, lw.x + 18, lw.y + 10, 48, 17, 6);
      c.fill();
      c.fillStyle = '#E3B04B';
      c.font = '800 9px "Plus Jakarta Sans", system-ui, sans-serif';
      c.fillText('READY', lw.x + 42, lw.y + 21.5);
    }
    c.restore();
  }

  // Hot-holding overflow badge when 3+ dishes are ready simultaneously!
  if (state.readyOverflow.length > 0) {
    const bx = kp.x + kp.w / 2;
    const by = kp.y + kp.h - 4;
    c.fillStyle = '#C41E2A';
    c.strokeStyle = '#1C1719';
    c.lineWidth = 2.4;
    drawRoundedRect(c, bx - 48, by - 12, 96, 22, 11);
    c.fill();
    c.stroke();
    c.fillStyle = '#FBF4EA';
    c.font = '800 11px "Plus Jakarta Sans", system-ui, sans-serif';
    c.textAlign = 'center';
    c.fillText(`+${state.readyOverflow.length} HOT READY`, bx, by + 3);
  }

  c.restore();
}

function drawDishDrop(c: CanvasRenderingContext2D, state: GameState, rc: RenderContextState): void {
  const dd = state.layout.dishDrop;
  const isHover = rc.hoverTarget?.type === 'dish_drop';
  const clearableCount = state.waitress.hands.filter((h) => h.kind === 'dirty' || h.orphaned).length;
  const dirtyHeld = state.waitress.hands.filter((h) => h.kind === 'dirty').length;

  c.save();
  c.fillStyle = '#F4E7D6';
  c.font = '800 10px "Plus Jakarta Sans", system-ui, sans-serif';
  c.textAlign = 'center';
  c.fillText('DISH RETURN', dd.x + dd.w / 2, dd.y + 18);

  c.fillStyle = clearableCount > 0 ? '#FFF3E6' : '#EDE4D7';
  c.strokeStyle = clearableCount > 0 ? (isHover ? '#C41E2A' : '#E3B04B') : '#C9A875';
  c.lineWidth = clearableCount > 0 ? 3.5 : 2;
  drawRoundedRect(c, dd.x + 16, dd.y + 27, dd.w - 32, dd.h - 42, 12);
  c.fill();
  c.stroke();

  drawDishIcon(c, 'dirty', dd.x + dd.w / 2, dd.y + dd.h / 2 + 8, 1.18);

  if (dirtyHeld >= 2) {
    c.fillStyle = '#E3B04B';
    c.strokeStyle = '#1C1719';
    c.lineWidth = 2.5;
    drawRoundedRect(c, dd.x + dd.w - 66, dd.y - 10, 72, 26, 12);
    c.fill();
    c.stroke();
    c.fillStyle = '#1C1719';
    c.font = '900 13px "Plus Jakarta Sans", system-ui, sans-serif';
    c.textAlign = 'center';
    c.fillText('×2 BONUS', dd.x + dd.w - 30, dd.y + 7);
  } else if (clearableCount > 0 && dirtyHeld === 0) {
    c.fillStyle = '#C41E2A';
    c.strokeStyle = '#1C1719';
    c.lineWidth = 2;
    drawRoundedRect(c, dd.x + dd.w - 62, dd.y - 10, 66, 24, 10);
    c.fill();
    c.stroke();
    c.fillStyle = '#FFFFFF';
    c.font = '800 10px "Plus Jakarta Sans", system-ui, sans-serif';
    c.textAlign = 'center';
    c.fillText('DISCARD', dd.x + dd.w - 29, dd.y + 6);
  }

  c.restore();
}

function getTableMood(tbl: TableState): 'happy' | 'neutral' | 'angry' {
  if (tbl.state === 'eating' || tbl.reactionTimer > 0) return 'happy';
  if (tbl.hearts <= 1.5) return 'angry';
  if (tbl.hearts <= 3) return 'neutral';
  return 'happy';
}

function drawTable(c: CanvasRenderingContext2D, state: GameState, tbl: TableState, rc: RenderContextState): void {
  const isHover = rc.hoverTarget?.type === 'table' && rc.hoverTarget.id === tbl.id;
  const selGroup =
    state.selectedQueueId !== null
      ? state.queue.find((g) => g.id === state.selectedQueueId)
      : rc.draggingQueueId !== null
        ? state.queue.find((g) => g.id === rc.draggingQueueId)
        : null;
  const canSeat = Boolean(selGroup && tbl.state === 'empty' && tbl.seats >= selGroup.size);
  const colorMatchHighlight = Boolean(canSeat && selGroup && selGroup.colorTag === tbl.color);
  const squash = tbl.squashTimer > 0 ? Math.sin(tbl.squashTimer * 24) * 0.06 : 0;
  const reactBounce = tbl.reactionTimer > 0 ? Math.sin((tbl.reactionTimer / 0.55) * Math.PI) * -5.5 : 0;
  const hasMatchingFood =
    tbl.state === 'waiting_food' &&
    state.waitress.hands.some((h) => h.kind === 'food' && h.itemId === tbl.orderItemId);
  const colorMeta = TABLE_COLOR_META[tbl.color];

  c.save();

  // Valid table glow while seating a guest group
  if (canSeat) {
    const rp = 1 + Math.sin(rc.uiClock * 9) * 0.05;
    c.strokeStyle = colorMatchHighlight ? '#E3B04B' : '#4F8A6E';
    c.lineWidth = colorMatchHighlight ? 5 : 4;
    c.fillStyle = colorMatchHighlight ? 'rgba(227, 176, 75, 0.22)' : 'rgba(79, 138, 110, 0.16)';
    drawRoundedRect(
      c,
      tbl.x - (tbl.w / 2 + 20) * rp,
      tbl.y - (tbl.h / 2 + 20) * rp,
      (tbl.w + 40) * rp,
      (tbl.h + 40) * rp,
      20,
    );
    c.fill();
    c.stroke();

    if (colorMatchHighlight) {
      c.fillStyle = '#E3B04B';
      c.strokeStyle = '#1C1719';
      c.lineWidth = 2;
      drawRoundedRect(c, tbl.x - 42, tbl.y - tbl.h / 2 - 42, 84, 21, 10);
      c.fill();
      c.stroke();
      c.fillStyle = '#1C1719';
      c.font = '900 10px "Plus Jakarta Sans", system-ui, sans-serif';
      c.textAlign = 'center';
      c.fillText('MATCH +50!', tbl.x, tbl.y - tbl.h / 2 - 28);
    }
  }

  // Tufted booth backing (for 6-seat Grand Booth in Stages 8–10)
  if (tbl.isBooth) {
    c.fillStyle = colorMeta.border;
    c.strokeStyle = '#1C1719';
    c.lineWidth = 2.6;
    drawRoundedRect(c, tbl.x - tbl.w / 2 - 14, tbl.y - 78, tbl.w + 28, 30, 14);
    c.fill();
    c.stroke();
    drawRoundedRect(c, tbl.x - tbl.w / 2 - 14, tbl.y + 46, tbl.w + 28, 30, 14);
    c.fill();
    c.stroke();
    c.fillStyle = '#E3B04B';
    for (const tx of [-54, 0, 54]) {
      c.beginPath();
      c.arc(tbl.x + tx, tbl.y - 68, 2.2, 0, Math.PI * 2);
      c.arc(tbl.x + tx, tbl.y + 68, 2.2, 0, Math.PI * 2);
      c.fill();
    }
  } else {
    tbl.chairs.forEach((ch) => {
      c.fillStyle = colorMeta.light;
      c.strokeStyle = colorMeta.border;
      c.lineWidth = 2.2;
      c.beginPath();
      c.arc(ch.x, ch.y + 8, 18.5, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.strokeStyle = 'rgba(28,23,25,0.2)';
      c.lineWidth = 1.2;
      c.beginPath();
      c.arc(ch.x, ch.y + 8, 12.5, 0, Math.PI * 2);
      c.stroke();
    });
  }

  // Seated guests behind / beside table
  const isSeated = tbl.group !== null && tbl.state !== 'walking_in';
  if (isSeated && tbl.group) {
    for (let i = 0; i < tbl.group.size; i++) {
      const ch = tbl.chairs[i];
      if (!ch || ch.facing === 'back') continue;
      const bob = (tbl.state === 'eating' ? Math.sin(rc.uiClock * 10 + i) * 2.2 : 0) + reactBounce;
      drawGuestAvatar(c, tbl.group.members[i], ch.x, ch.y, {
        mood: getTableMood(tbl),
        facing: ch.facing,
        guestType: tbl.group.typeKey,
        scale: tbl.isBooth ? 0.94 : 1.04,
        bob,
        clock: rc.uiClock,
        readingMenu: tbl.state === 'browsing',
        isVip: Boolean(tbl.group.spec.vip && i === 0),
        isRegular: Boolean(tbl.group.spec.hasFavorite && !tbl.group.spec.impatient && i === 0),
        isImpatient: Boolean(tbl.group.spec.impatient && i === 0),
      });
    }
  }

  // Rich Walnut Table Top with squash-and-stretch pop
  c.save();
  c.translate(tbl.x, tbl.y);
  c.scale(1 + squash, 1 - squash * 0.65);

  const hw = tbl.w / 2;
  const hh = tbl.h / 2;

  c.fillStyle = 'rgba(28, 23, 25, 0.2)';
  drawRoundedRect(c, -hw + 3, -hh + 7, tbl.w, tbl.h, 14);
  c.fill();

  const wood = c.createLinearGradient(0, -hh, 0, hh);
  wood.addColorStop(0, '#725140');
  wood.addColorStop(1, '#4A3328');
  c.fillStyle = wood;
  c.strokeStyle = isHover ? '#E3B04B' : hasMatchingFood ? '#4F8A6E' : tbl.state === 'ready_order' ? '#C41E2A' : '#1C1719';
  c.lineWidth = isHover || hasMatchingFood || tbl.state === 'ready_order' ? 3.5 : 2.6;
  drawRoundedRect(c, -hw, -hh, tbl.w, tbl.h, 14);
  c.fill();
  c.stroke();

  c.fillStyle = colorMeta.fill;
  drawRoundedRect(c, -hw + 14, -hh + 4, tbl.w - 28, tbl.h - 8, 8);
  c.fill();
  c.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  c.lineWidth = 1.2;
  c.stroke();

  c.fillStyle = 'rgba(251, 244, 234, 0.92)';
  drawRoundedRect(c, -hw + 22, -hh + 11, tbl.w - 44, tbl.h - 22, 6);
  c.fill();

  c.fillStyle = colorMeta.fill;
  c.beginPath();
  c.arc(-hw + 15, -hh + 15, 11, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = '#1C1719';
  c.lineWidth = 1.6;
  c.stroke();
  c.fillStyle = colorMeta.ink;
  c.font = '900 11px "Plus Jakarta Sans", system-ui, sans-serif';
  c.textAlign = 'center';
  c.fillText(`${tbl.id}`, -hw + 15, -hh + 19);

  drawColorMotif(c, tbl.color, hw - 16, hh - 16, 6.5, colorMeta.fill);

  if (tbl.state === 'eating' && tbl.orderItemId) {
    drawDishIcon(c, tbl.orderItemId, 0, -3, 1.0, false);
    const ratio = 1 - Math.max(0, tbl.eatTimer) / Math.max(0.1, tbl.eatDuration);
    c.fillStyle = '#DDD2C2';
    drawRoundedRect(c, -28, 17, 56, 6, 3);
    c.fill();
    c.fillStyle = tbl.flairQuality === 'perfect' ? '#E3B04B' : '#4F8A6E';
    drawRoundedRect(c, -28, 17, 56 * Math.min(1, ratio), 6, 3);
    c.fill();
  } else if (tbl.state === 'dirty') {
    drawDishIcon(c, 'dirty', 0, -2, 1.08);
  }
  c.restore();

  // Front-row guests (4-seat tables & 6-seat booth)
  if (isSeated && tbl.group) {
    for (let i = 0; i < tbl.group.size; i++) {
      const ch = tbl.chairs[i];
      if (!ch || ch.facing !== 'back') continue;
      const bob = (tbl.state === 'eating' ? Math.sin(rc.uiClock * 10 + i) * 2.2 : 0) + reactBounce;
      drawGuestAvatar(c, tbl.group.members[i], ch.x, ch.y, {
        mood: getTableMood(tbl),
        facing: 'back',
        guestType: tbl.group.typeKey,
        scale: tbl.isBooth ? 0.94 : 1.04,
        bob,
        clock: rc.uiClock,
      });
    }
  }

  c.restore();
}

/**
 * Priority gameplay signals layer drawn ABOVE confetti and floating scores.
 * Urgent low-patience tables sort last so critical requests are never occluded.
 */
function drawTableSignals(c: CanvasRenderingContext2D, state: GameState, rc: RenderContextState): void {
  const heartsFrozen = (state.character.special.id === 'hospitality' && state.specialTimer > 0) || state.feverTimer > 0;
  const active = state.tables
    .filter(
      (t) =>
        t.state === 'ready_order' ||
        t.state === 'ready_reorder' ||
        t.state === 'waiting_food' ||
        t.state === 'ready_check' ||
        t.state === 'dirty',
    )
    .sort((a, b) => {
      const aUrg = a.state !== 'dirty' && a.hearts <= 2.0 ? 1 : 0;
      const bUrg = b.state !== 'dirty' && b.hearts <= 2.0 ? 1 : 0;
      if (aUrg !== bUrg) return aUrg - bUrg;
      return b.hearts - a.hearts;
    });

  for (const tbl of active) {
    const bubbleY = tbl.y - (tbl.seats >= 4 ? 82 : 62);
    const hasMatchingFood =
      tbl.state === 'waiting_food' &&
      state.waitress.hands.some((h) => h.kind === 'food' && h.itemId === tbl.orderItemId);

    if (tbl.state === 'ready_order') {
      drawActionBubble(c, tbl.x, bubbleY, 'order', { pulse: rc.uiClock });
      drawHeartMeter(c, tbl.x, bubbleY - 36, tbl.hearts, tbl.maxHearts, heartsFrozen, rc.uiClock);
    } else if (tbl.state === 'ready_reorder') {
      drawActionBubble(c, tbl.x, bubbleY, 'reorder', { pulse: rc.uiClock });
      drawHeartMeter(c, tbl.x, bubbleY - 36, tbl.hearts, tbl.maxHearts, heartsFrozen, rc.uiClock);
    } else if (tbl.state === 'waiting_food' && tbl.orderItemId) {
      drawActionBubble(c, tbl.x, bubbleY, 'dish', {
        dishId: tbl.orderItemId,
        pulse: rc.uiClock,
        highlight: hasMatchingFood,
      });
      drawHeartMeter(c, tbl.x, bubbleY - 36, tbl.hearts, tbl.maxHearts, heartsFrozen, rc.uiClock);
    } else if (tbl.state === 'ready_check') {
      // Iris Starlight Charm halo behind check bubble when active
      const irisActive = state.character.special.id === 'sparkle' && state.specialTimer > 0;
      const irisReady = state.character.special.id === 'sparkle' && state.specialCharge >= 100 && !irisActive;
      if (irisActive) {
        c.save();
        const hp = 1 + Math.sin(rc.uiClock * 10) * 0.1;
        c.fillStyle = 'rgba(246, 201, 91, 0.34)';
        c.strokeStyle = '#E3B04B';
        c.lineWidth = 2.6;
        c.beginPath();
        c.arc(tbl.x, bubbleY, 31 * hp, 0, Math.PI * 2);
        c.fill();
        c.stroke();
        c.restore();
      }
      drawActionBubble(c, tbl.x, bubbleY, 'check', { pulse: rc.uiClock, highlight: irisActive });
      drawHeartMeter(c, tbl.x, bubbleY - 36, tbl.hearts, tbl.maxHearts, heartsFrozen, rc.uiClock);

      // Character-specific check tip value callouts
      if (state.character.id === 'iris') {
        const preview = computeCheckPayout(state, tbl, { assumeCharm: true });
        if (preview.charmExtraTip > 0 && (irisActive || irisReady)) {
          const pulseScale = irisReady ? 1 + Math.sin(rc.uiClock * 9) * 0.06 : 1;
          c.save();
          c.translate(tbl.x + 38, bubbleY - 12);
          c.scale(pulseScale, pulseScale);
          c.fillStyle = irisActive ? '#F6C95B' : '#1C1719';
          c.strokeStyle = irisActive ? '#1C1719' : '#F6C95B';
          c.lineWidth = 2;
          const lbl = `✦ +${preview.charmExtraTip}`;
          c.font = '900 10px "Plus Jakarta Sans", system-ui, sans-serif';
          const pw = Math.max(46, c.measureText(lbl).width + 12);
          drawRoundedRect(c, -pw / 2, -10, pw, 20, 10);
          c.fill();
          c.stroke();
          c.fillStyle = irisActive ? '#1C1719' : '#F6C95B';
          c.textAlign = 'center';
          c.fillText(lbl, 0, 3.5);
          c.restore();
        }
      } else if (state.character.id === 'wai' && tbl.hearts >= RULES.waiCareHeartThreshold) {
        const preview = computeCheckPayout(state, tbl);
        if (preview.waiCareBonus > 0) {
          c.save();
          c.translate(tbl.x + 38, bubbleY - 12);
          c.fillStyle = '#E9F6EE';
          c.strokeStyle = '#4F8A6E';
          c.lineWidth = 2;
          const lbl = `♥ +${preview.waiCareBonus}`;
          c.font = '900 10px "Plus Jakarta Sans", system-ui, sans-serif';
          const pw = Math.max(46, c.measureText(lbl).width + 12);
          drawRoundedRect(c, -pw / 2, -10, pw, 20, 10);
          c.fill();
          c.stroke();
          c.fillStyle = '#2D5844';
          c.textAlign = 'center';
          c.fillText(lbl, 0, 3.5);
          c.restore();
        }
      }
    } else if (tbl.state === 'dirty') {
      drawActionBubble(c, tbl.x, tbl.y - 44, 'dirty', { pulse: rc.uiClock });
    }
  }
}

function drawActiveHandoff(c: CanvasRenderingContext2D, state: GameState): void {
  const w = state.waitress;
  if (
    !w.currentAction ||
    w.currentAction.type !== 'serve_food' ||
    w.taskTimer <= 0 ||
    w.taskDuration <= 0 ||
    !w.handoffDishId
  ) {
    return;
  }
  const p = 1 - w.taskTimer / Math.max(0.01, w.taskDuration);
  if (p < 0.35) return;
  const u = Math.max(0, Math.min(1, (p - 0.35) / 0.65));
  const ease = 1 - Math.pow(1 - u, 2);
  const dir = w.taskTargetX < w.x ? -1 : 1;
  const sx = w.x + dir * 24;
  const sy = w.y - 54;
  const tx = w.taskTargetX;
  const ty = w.taskTargetY - 3;
  const x = lerp(sx, tx, ease);
  const y = lerp(sy, ty, ease) - Math.sin(u * Math.PI) * 14;
  drawDishIcon(c, w.handoffDishId, x, y, lerp(0.84, 1.0, ease), true);
}

function drawTableFlourishes(c: CanvasRenderingContext2D, state: GameState, rc: RenderContextState): void {
  for (const fl of state.tableFlourishes) {
    const u = Math.max(0, Math.min(1, fl.elapsed / Math.max(0.01, fl.duration)));
    const alpha = u < 0.2 ? u / 0.2 : Math.max(0, 1 - (u - 0.2) / 0.8);
    c.save();
    c.translate(fl.x, fl.y);
    c.globalAlpha = alpha * (fl.accented ? 1 : 0.88);
    if (fl.flairType === 'glaze') {
      // Crimson-gold demi-glace swirl arc over plate
      c.strokeStyle = fl.accented ? '#F6C95B' : '#8E1B22';
      c.lineWidth = fl.accented ? 4.2 : 3.2;
      c.lineCap = 'round';
      c.beginPath();
      c.arc(0, -2, 20 + u * 8, -Math.PI * 0.9, -Math.PI * 0.9 + Math.min(1, u * 1.45) * Math.PI * 1.65);
      c.stroke();
      c.strokeStyle = '#E3B04B';
      c.lineWidth = 2;
      c.beginPath();
      c.arc(0, -2, 13 + u * 5, Math.PI * 0.1, Math.PI * 0.1 + Math.min(1, u * 1.4) * Math.PI * 1.3);
      c.stroke();
    } else if (fl.flairType === 'pepper') {
      // Fresh cracked pepper shimmer burst
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2 + u * 1.6;
        const dist = 10 + u * 18;
        c.fillStyle = i % 2 === 0 ? '#3A2E28' : '#E3B04B';
        c.beginPath();
        c.arc(Math.cos(ang) * dist, Math.sin(ang) * dist * 0.65 - 6, fl.accented ? 3.4 : 2.5, 0, Math.PI * 2);
        c.fill();
      }
    } else {
      // Artisan garnish golden star-ribbon spiral
      const a = u * Math.PI * 2.4;
      c.strokeStyle = '#E3B04B';
      c.lineWidth = 2.6;
      c.beginPath();
      c.ellipse(0, -4, 22 + u * 6, 12 + u * 3, 0, a, a + Math.PI * 1.1);
      c.stroke();
      drawStarShape(c, Math.cos(a) * 20, -4 + Math.sin(a) * 10, fl.accented ? 7.5 : 5.5, '#F6C95B');
      if (rc.uiClock >= 0) {
        drawStarShape(c, -Math.cos(a) * 14, -10 - Math.sin(a) * 7, 4, '#EA7484');
      }
    }
    c.restore();
  }
}

function drawTableAccent(c: CanvasRenderingContext2D, state: GameState, rc: RenderContextState): void {
  const accent = state.tableAccent;
  if (!accent) return;
  const u = Math.max(0, Math.min(1, accent.elapsed / Math.max(0.01, accent.duration)));
  const inSweet = u >= accent.sweetStart && u <= accent.sweetEnd;
  const isHover = rc.hoverTarget?.type === 'table_accent';
  const targetR = 22;
  const outerR = lerp(44, 16, u);
  const isPair = accent.linkedTableIds.length > 0;

  // Faint link line for paired rapid signature serves
  if (isPair) {
    c.save();
    c.strokeStyle = 'rgba(246, 201, 91, 0.72)';
    c.lineWidth = 3;
    c.setLineDash([6, 5]);
    for (const id of accent.linkedTableIds) {
      const lt = state.tables.find((t) => t.id === id);
      if (!lt) continue;
      c.beginPath();
      c.moveTo(accent.x, accent.y);
      c.lineTo(lt.x, lt.y - 6);
      c.stroke();
      c.fillStyle = 'rgba(246, 201, 91, 0.25)';
      c.beginPath();
      c.arc(lt.x, lt.y - 6, 18, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }

  c.save();
  c.translate(accent.x, accent.y);

  // Sweet-spot radial wash
  if (inSweet) {
    c.fillStyle = 'rgba(246, 201, 91, 0.24)';
    c.beginPath();
    c.arc(0, 0, targetR + 9, 0, Math.PI * 2);
    c.fill();
  }

  // Fixed target ring
  c.strokeStyle = inSweet ? '#C41E2A' : 'rgba(28, 23, 25, 0.75)';
  c.lineWidth = isHover ? 4.8 : inSweet ? 4.2 : 3;
  c.beginPath();
  c.arc(0, 0, targetR, 0, Math.PI * 2);
  c.stroke();

  // Inner bright sweet-band highlight
  if (inSweet) {
    c.strokeStyle = '#F6C95B';
    c.lineWidth = 2.6;
    c.beginPath();
    c.arc(0, 0, targetR - 4, 0, Math.PI * 2);
    c.stroke();
  }

  // Shrinking timing ring (fully readable muted!)
  c.strokeStyle = inSweet ? '#F6C95B' : '#FFFFFF';
  c.lineWidth = inSweet ? 4.5 : 3.2;
  c.beginPath();
  c.arc(0, 0, outerR, 0, Math.PI * 2);
  c.stroke();

  c.strokeStyle = '#1C1719';
  c.lineWidth = 1.4;
  c.beginPath();
  c.arc(0, 0, outerR + 2.2, 0, Math.PI * 2);
  c.stroke();

  // Crisp pill caption below ring
  const label = isPair ? 'PAIR ★' : 'TAP ★';
  c.fillStyle = inSweet ? '#C41E2A' : '#1C1719';
  c.strokeStyle = inSweet ? '#F6C95B' : '#FBF4EA';
  c.lineWidth = 2;
  drawRoundedRect(c, -28, targetR + 6, 56, 19, 9);
  c.fill();
  c.stroke();
  c.fillStyle = '#FFFFFF';
  c.font = '900 10px "Plus Jakarta Sans", system-ui, sans-serif';
  c.textAlign = 'center';
  c.fillText(label, 0, targetR + 19);

  c.restore();
}

function drawQueue(c: CanvasRenderingContext2D, state: GameState, rc: RenderContextState): void {
  for (const g of state.queue) {
    if (rc.draggingQueueId === g.id) continue;
    drawQueueCard(c, state, g, g.x, g.y, g.id === state.selectedQueueId, rc);
  }
  if (rc.draggingQueueId !== null) {
    const g = state.queue.find((q) => q.id === rc.draggingQueueId);
    if (g) drawQueueCard(c, state, g, rc.dragPos.x, rc.dragPos.y, true, rc);
  }
}

function drawQueueCard(
  c: CanvasRenderingContext2D,
  state: GameState,
  g: GameState['queue'][number],
  x: number,
  y: number,
  selected: boolean,
  rc: RenderContextState,
): void {
  const isHover = rc.hoverTarget?.type === 'queue' && rc.hoverTarget.id === g.id;
  const heartsFrozen = (state.character.special.id === 'hospitality' && state.specialTimer > 0) || state.feverTimer > 0;
  const meta = TABLE_COLOR_META[g.colorTag];
  c.save();

  // Subtle card shadow
  c.fillStyle = 'rgba(28, 23, 25, 0.25)';
  drawRoundedRect(c, x - 62, y - 38, 128, 86, 14);
  c.fill();

  c.fillStyle = selected ? '#FFF5E1' : '#FBF4EA';
  c.strokeStyle = selected ? '#E3B04B' : isHover ? '#1C1719' : meta.fill;
  c.lineWidth = selected ? 4 : 2.8;
  drawRoundedRect(c, x - 64, y - 42, 128, 86, 14);
  c.fill();
  c.stroke();

  // Color-match ribbon header strip + shape motif on top right!
  c.fillStyle = meta.fill;
  drawRoundedRect(c, x - 64, y - 42, 128, 18, 12);
  c.fill();
  c.fillRect(x - 64, y - 32, 128, 8);
  drawColorMotif(c, g.colorTag, x + 50, y - 33, 5.5, meta.ink);

  // Party size badge
  c.fillStyle = meta.ink;
  c.font = '900 11px "Plus Jakarta Sans", system-ui, sans-serif';
  c.textAlign = 'left';
  const tagText = g.spec.vip ? `VIP ×${g.size}` : g.size >= 5 ? `PARTY ×${g.size}` : `×${g.size}`;
  c.fillText(tagText, x - 56, y - 29);

  // Customer avatars inside queue card
  const spacing = g.size >= 5 ? 16 : g.size === 4 ? 22 : g.size === 3 ? 28 : 34;
  const startX = x - ((g.size - 1) * spacing) / 2;
  const mood = g.hearts <= 1.5 ? 'angry' : g.hearts <= 3 ? 'neutral' : 'happy';
  for (let i = 0; i < g.size; i++) {
    drawGuestAvatar(c, g.members[i], startX + i * spacing, y + 6, {
      mood,
      facing: 'front',
      guestType: g.typeKey,
      scale: g.size >= 5 ? 0.54 : g.size >= 4 ? 0.65 : 0.78,
      bob: Math.sin(rc.uiClock * 4.5 + g.bobSeed + i) * 1.4,
      clock: rc.uiClock,
      isVip: Boolean(g.spec.vip && i === 0),
      isRegular: Boolean(g.spec.hasFavorite && !g.spec.impatient && i === 0),
      isImpatient: Boolean(g.spec.impatient && i === 0),
    });
  }

  drawHeartMeter(c, x, y + 35, g.hearts, g.maxHearts, heartsFrozen, rc.uiClock);
  c.restore();
}

function drawWalkingGuests(c: CanvasRenderingContext2D, state: GameState, rc: RenderContextState): void {
  for (const wg of state.walkingGuests) {
    const bob = Math.abs(Math.sin(wg.phase)) * -4;
    const count = wg.group.size;
    const spacing = count >= 5 ? 18 : 24;
    const startX = wg.x - ((count - 1) * spacing) / 2;
    const dx = wg.targetX - wg.x;
    const facing = dx < -4 ? 'left' : dx > 4 ? 'right' : 'front';
    for (let i = 0; i < count; i++) {
      drawGuestAvatar(c, wg.group.members[i], startX + i * spacing, wg.y, {
        mood: wg.kind === 'to_exit' ? 'happy' : 'neutral',
        facing,
        guestType: wg.group.typeKey,
        scale: count >= 5 ? 0.72 : 0.86,
        bob,
        clock: rc.uiClock,
        isVip: Boolean(wg.group.spec.vip && i === 0),
      });
    }
  }
}

function drawTapRipples(c: CanvasRenderingContext2D, state: GameState): void {
  for (const rp of state.tapRipples) {
    const progress = 1 - Math.max(0, rp.life / rp.maxLife);
    const r = 10 + rp.radius * progress;
    c.save();
    c.globalAlpha = Math.max(0, (1 - progress) * 0.72);
    c.strokeStyle = rp.color;
    c.lineWidth = 4 - progress * 2.5;
    c.beginPath();
    c.arc(rp.x, rp.y, r, 0, Math.PI * 2);
    c.stroke();
    c.restore();
  }
}

function drawSkippedMarkers(c: CanvasRenderingContext2D, state: GameState): void {
  for (const sm of state.skippedMarkers) {
    const alpha = Math.max(0, Math.min(1, sm.life / (sm.maxLife * 0.6)));
    c.save();
    c.globalAlpha = alpha;
    c.font = '800 11px "Plus Jakarta Sans", system-ui, sans-serif';
    const tw = c.measureText(sm.label).width;
    const pw = Math.max(58, tw + 14);
    c.fillStyle = '#1C1719';
    c.strokeStyle = '#E3B04B';
    c.lineWidth = 1.8;
    drawRoundedRect(c, sm.x - pw / 2, sm.y - 12, pw, 22, 11);
    c.fill();
    c.stroke();
    c.fillStyle = '#FBF4EA';
    c.textAlign = 'center';
    c.fillText(sm.label, sm.x, sm.y + 3);
    c.restore();
  }
}

function drawActionWaypoints(c: CanvasRenderingContext2D, state: GameState, rc: RenderContextState): void {
  const w = state.waitress;
  const badges = getWaypointBadges(state);
  if (!badges.length) return;

  const hannaExpress = state.character.special.id === 'rush' && state.specialTimer > 0;
  c.save();
  // Honest route line computed with the exact same aisle-corner pathfinder as simulation movement
  c.strokeStyle = hannaExpress ? 'rgba(227, 176, 75, 0.85)' : 'rgba(28, 23, 25, 0.34)';
  c.lineWidth = hannaExpress ? 4.4 : 3.2;
  c.setLineDash([8, 6]);
  c.beginPath();
  let cur = { x: w.x, y: w.y };
  c.moveTo(cur.x, cur.y - 4);
  for (let i = 0; i < badges.length; i++) {
    const a = badges[i].action;
    const to = { x: a.x, y: a.y };
    const pts =
      i === 0 && w.activePath.length > 0 && w.taskTimer <= 0
        ? w.activePath
        : computeWalkPath(
            state.layout,
            state.tables,
            cur,
            to,
            typeof a.targetId === 'number' && a.type !== 'pickup_food' ? new Set([a.targetId]) : undefined,
          );
    for (const p of pts) {
      c.lineTo(p.x, p.y - 4);
      cur = p;
    }
  }
  c.stroke();
  c.setLineDash([]);

  // Clear commitment badges drawn on top of tables (never occluded by heart meters!)
  const firstServeBadgeIdx = badges.findIndex((b) => b.action.type === 'serve_food');
  const hannaStreakRem =
    state.character.id === 'hanna' && state.serveStreak >= 1
      ? RULES.doubleServeWindow - (state.serviceElapsed - state.lastServeTime)
      : 0;

  for (let i = 0; i < badges.length; i++) {
    const b = badges[i];
    const isHovered = rc.hoverTarget?.type === 'waypoint' && rc.hoverTarget.queueIndex === b.queueIndex;
    const radius = isHovered ? 17 : 14.5;

    // Hanna streak-window countdown arc around next queued serve badge
    if (i === firstServeBadgeIdx && hannaStreakRem > 0) {
      const frac = Math.max(0, Math.min(1, hannaStreakRem / RULES.doubleServeWindow));
      c.strokeStyle = '#F6C95B';
      c.lineWidth = 4;
      c.beginPath();
      c.arc(b.x, b.y, radius + 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
      c.stroke();
      if (hannaStreakRem <= 3.5 && state.specialCharge >= 100 && state.specialTimer <= 0) {
        c.fillStyle = '#C41E2A';
        c.strokeStyle = '#F6C95B';
        c.lineWidth = 1.6;
        c.beginPath();
        c.arc(b.x - radius * 0.9, b.y - radius * 0.9, 8.5, 0, Math.PI * 2);
        c.fill();
        c.stroke();
        c.fillStyle = '#F6C95B';
        c.font = '900 10px "Plus Jakarta Sans", system-ui, sans-serif';
        c.textAlign = 'center';
        c.fillText('⚡', b.x - radius * 0.9, b.y - radius * 0.9 + 3.5);
      }
    }

    c.fillStyle = b.isCurrent ? '#C41E2A' : isHovered ? '#7A1F4B' : '#1C1719';
    c.strokeStyle = isHovered ? '#F6C95B' : '#FBF4EA';
    c.lineWidth = isHovered ? 3.2 : 2.5;
    c.beginPath();
    c.arc(b.x, b.y, radius, 0, Math.PI * 2);
    c.fill();
    c.stroke();

    c.fillStyle = '#FFFFFF';
    c.font = '900 13px "Plus Jakarta Sans", system-ui, sans-serif';
    c.textAlign = 'center';
    c.fillText(`${b.stepNum}`, b.x, b.y + 4.5);

    if (b.queueIndex !== null) {
      // Subtle small cancel dot on queued badges indicating tappable cancellation
      c.fillStyle = '#E3B04B';
      c.strokeStyle = '#1C1719';
      c.lineWidth = 1.4;
      c.beginPath();
      c.arc(b.x + radius * 0.72, b.y - radius * 0.72, 6, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.fillStyle = '#1C1719';
      c.font = '900 8px "Plus Jakarta Sans", system-ui, sans-serif';
      c.fillText('×', b.x + radius * 0.72, b.y - radius * 0.72 + 2.8);
    }
  }
  c.restore();
}

function getPoseFlipX(animName: string, waitressX: number, targetX: number): boolean {
  // Natural sprite orientations in base atlas:
  // reach / order_think / order_write face RIGHT; wipe / serve / present face LEFT.
  if (animName === 'reach' || animName === 'order_think' || animName === 'order_write') {
    return targetX < waitressX - 4;
  }
  if (animName === 'wipe' || animName === 'serve' || animName === 'present') {
    return targetX > waitressX + 4;
  }
  return false;
}

function drawWaitress(c: CanvasRenderingContext2D, state: GameState, rc: RenderContextState): void {
  const w = state.waitress;
  const ch = state.character;
  const drawH = 122;
  const specialActive = state.specialTimer > 0;
  const feverActive = state.feverTimer > 0;

  let animName = 'idle_front';
  let frameIdx = 0;
  let flipX = false;
  let bob = Math.sin(w.walkPhase) * -1.4;
  let transform: CharacterDrawTransform | undefined;
  let hideHandIndex = -1;

  // Walking ALWAYS takes priority over lingering poses so server never slides across the floor!
  if (w.moving) {
    animName = w.anim;
    frameIdx = Math.floor(w.walkPhase) % 3;
    flipX = w.flipX;
    bob = Math.abs(Math.sin(w.walkPhase * Math.PI)) * -2.4;
  } else if (w.taskTimer > 0 && w.taskDuration > 0 && w.currentAction) {
    const p = Math.max(0, Math.min(1, 1 - w.taskTimer / Math.max(0.01, w.taskDuration)));
    const dir = w.taskTargetX < w.x ? -1 : 1;
    bob = 0;

    switch (w.currentAction.type) {
      case 'serve_food':
        if (p < 0.35) {
          animName = 'serve';
          transform = { scaleX: 1.03, scaleY: 0.96 };
        } else {
          animName = 'reach';
          const leanAmt = rc.reducedShake ? 0 : dir * 0.065 * ((p - 0.35) / 0.65);
          transform = { leanRad: leanAmt };
          hideHandIndex = w.handoffHandIndex;
        }
        break;
      case 'take_order':
        if (p < 0.45) {
          animName = 'order_think';
        } else {
          animName = 'order_write';
          transform = { offsetY: rc.reducedShake ? 0 : Math.sin(p * Math.PI * 4) * -1.8 };
        }
        break;
      case 'collect_check':
        if (p < 0.45) {
          animName = 'present';
        } else {
          animName = 'bow';
          transform = { scaleY: 0.96 };
        }
        break;
      case 'bus_table':
        animName = 'wipe';
        transform = { leanRad: rc.reducedShake ? 0 : Math.sin(p * Math.PI * 3) * 0.075 };
        break;
      case 'pickup_food':
      case 'drop_dishes':
        animName = 'reach';
        transform = { scaleX: 1.02, scaleY: 0.97 };
        break;
    }
    flipX = getPoseFlipX(animName, w.x, w.taskTargetX);
  } else if (w.poseAnim && w.poseTimer > 0) {
    animName = w.poseAnim;
    flipX = getPoseFlipX(animName, w.x, w.taskTargetX);
    bob = Math.sin(w.walkPhase * 1.4) * -1.5;
  }

  c.save();
  c.translate(w.x, w.y);

  if (specialActive || feverActive) {
    const p = 1 + Math.sin(rc.uiClock * 15) * 0.12;
    c.fillStyle = feverActive ? 'rgba(196, 30, 42, 0.25)' : 'rgba(227, 176, 75, 0.28)';
    c.strokeStyle = feverActive ? '#C41E2A' : '#E3B04B';
    c.lineWidth = 3;
    c.beginPath();
    c.ellipse(0, -3, 35 * p, 12.5 * p, 0, 0, Math.PI * 2);
    c.fill();
    c.stroke();
  }

  c.fillStyle = 'rgba(28, 23, 25, 0.2)';
  c.beginPath();
  c.ellipse(0, -2, 24, 8, 0, 0, Math.PI * 2);
  c.fill();

  drawCharacterFrame(c, ch.id, animName, frameIdx, 0, bob, drawH, flipX, transform);

  if (w.hands.length > 0 && animName !== 'walk_n') {
    const ox = animName === 'serve' ? 0 : w.dir.includes('E') ? 26 : w.dir.includes('W') ? -26 : 22;
    const oy = animName === 'serve' ? -56 : -62;
    drawHeldTray(c, w.hands, ox, oy, 0.96, bob, hideHandIndex);
  }

  if (w.taskTimer > 0 && w.taskDuration > 0) {
    const ratio = 1 - w.taskTimer / w.taskDuration;
    c.fillStyle = '#FBF4EA';
    c.strokeStyle = '#1C1719';
    c.lineWidth = 2;
    drawRoundedRect(c, -32, -drawH - 18, 64, 12, 6);
    c.fill();
    c.stroke();
    c.fillStyle = '#C41E2A';
    drawRoundedRect(c, -29, -drawH - 15, 58 * Math.min(1, Math.max(0, ratio)), 6, 3);
    c.fill();
  }

  if (w.speech) {
    drawSpeechBubble(c, 0, -drawH - (w.taskTimer > 0 ? 24 : 10), w.speech.text, ch.accent);
  }

  c.restore();
}

function drawFlyingEffects(c: CanvasRenderingContext2D, state: GameState): void {
  for (const tk of state.flyingTickets) {
    const u = Math.max(0, Math.min(1, tk.t / tk.dur));
    const x = lerp(tk.sx, tk.tx, u);
    const y = lerp(tk.sy, tk.ty, u) - Math.sin(u * Math.PI) * 90;
    c.save();
    c.translate(x, y);
    c.rotate(u * Math.PI * 2);
    drawDishIcon(c, 'ticket', 0, 0, 0.92);
    c.restore();
  }

  for (const fc of state.flyingCoins) {
    if (fc.t < 0) continue;
    const u = Math.max(0, Math.min(1, fc.t / fc.dur));
    const ease = 1 - Math.pow(1 - u, 3);
    const x = lerp(fc.sx, fc.tx, ease);
    const y = lerp(fc.sy, fc.ty, ease) - Math.sin(u * Math.PI) * 65;
    c.save();
    c.fillStyle = '#E3B04B';
    c.strokeStyle = '#7D5808';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(x, y, 10 * (1 - u * 0.25), 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = '#FFF5C4';
    c.beginPath();
    c.arc(x - 2.5, y - 2.5, 3, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }
}

function drawFirstTimeGuide(c: CanvasRenderingContext2D, state: GameState, rc: RenderContextState): void {
  if (
    state.level.id !== 1 ||
    state.phase !== 'playing' ||
    state.tablesidePrompt ||
    rc.showTutorialGuides === false ||
    rc.seenTips.skipped
  ) {
    return;
  }
  const { seenTips } = rc;

  if (!seenTips.seat && state.queue.length > 0) {
    if (state.selectedQueueId === null) {
      const g = state.queue[0];
      drawGuideArrow(c, g.x, g.y - 68, rc.uiClock);
    } else {
      const g = state.queue.find((q) => q.id === state.selectedQueueId);
      const tMatch = g && state.tables.find((tb) => tb.state === 'empty' && tb.seats >= g.size && tb.color === g.colorTag);
      const tAny = g && state.tables.find((tb) => tb.state === 'empty' && tb.seats >= g.size);
      const target = tMatch ?? tAny;
      if (target) drawGuideArrow(c, target.x, target.y - 62, rc.uiClock);
    }
    return;
  }

  if (!seenTips.order) {
    const t = state.tables.find((tb) => tb.state === 'ready_order');
    if (t) {
      drawGuideArrow(c, t.x, t.y - 124, rc.uiClock);
      return;
    }
  }

  if (!seenTips.pickup) {
    const win = state.passWindows.find((w) => w.state === 'ready');
    if (win && state.waitress.hands.length < 2) {
      const lw = state.layout.kitchen.windows[win.idx];
      drawGuideArrow(c, lw.x, lw.y - 54, rc.uiClock);
      return;
    }
  }

  if (!seenTips.serve && state.waitress.hands.some((h) => h.kind === 'food')) {
    const t = state.tables.find(
      (tb) => tb.state === 'waiting_food' && state.waitress.hands.some((h) => h.kind === 'food' && h.itemId === tb.orderItemId),
    );
    if (t) {
      drawGuideArrow(c, t.x, t.y - 124, rc.uiClock);
      return;
    }
  }

  // Level 1 distinctive skill: twin pickup arrows when both pass windows are ready!
  if (seenTips.serve && !seenTips.doublePickup) {
    const bothReady = state.passWindows.every((w) => w.state === 'ready' && w.dish !== null);
    if (bothReady && state.waitress.hands.length === 0) {
      for (const lw of state.layout.kitchen.windows) {
        drawGuideArrow(c, lw.x, lw.y - 54, rc.uiClock);
      }
      return;
    }
  }

  if (!seenTips.check) {
    const t = state.tables.find((tb) => tb.state === 'ready_check');
    if (t) {
      drawGuideArrow(c, t.x, t.y - 122, rc.uiClock);
      return;
    }
  }

  // Twin dirty arrows when double pickup succeeded and 2+ tables need clearing!
  if (seenTips.doublePickup && !seenTips.doubleReturn) {
    const dirtyTables = state.tables.filter((tb) => tb.state === 'dirty');
    if (dirtyTables.length >= 2 && state.waitress.hands.length === 0) {
      dirtyTables.slice(0, 2).forEach((tb) => drawGuideArrow(c, tb.x, tb.y - 84, rc.uiClock));
      return;
    }
    if (state.waitress.hands.filter((h) => h.kind === 'dirty').length >= 2) {
      drawGuideArrow(c, state.layout.dishDrop.x + state.layout.dishDrop.w / 2, state.layout.dishDrop.y - 12, rc.uiClock);
      return;
    }
  }

  if (!seenTips.clear) {
    const t = state.tables.find((tb) => tb.state === 'dirty');
    if (t) {
      drawGuideArrow(c, t.x, t.y - 84, rc.uiClock);
      return;
    }
  }

  if (!seenTips.drop && state.waitress.hands.some((h) => h.kind === 'dirty')) {
    drawGuideArrow(c, state.layout.dishDrop.x + state.layout.dishDrop.w / 2, state.layout.dishDrop.y - 12, rc.uiClock);
  }
}

function drawParticlesAndText(c: CanvasRenderingContext2D, state: GameState): void {
  for (const p of state.particles) {
    c.save();
    c.globalAlpha = Math.max(0, p.life / p.maxLife);
    if (p.kind === 'heart') drawHeartShape(c, p.x, p.y, p.size, p.color);
    else if (p.kind === 'star') drawStarShape(c, p.x, p.y, p.size, p.color);
    else if (p.kind === 'steam') {
      c.fillStyle = p.color;
      c.beginPath();
      c.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      c.fill();
    } else if (p.kind === 'pepper') {
      c.fillStyle = p.color;
      c.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
    } else {
      c.fillStyle = p.color;
      c.beginPath();
      c.arc(p.x, p.y, p.size * 0.65, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }

  for (const cf of state.confetti) {
    c.save();
    c.globalAlpha = Math.max(0, Math.min(1, cf.life * 1.4));
    c.translate(cf.x, cf.y);
    c.rotate(cf.rot);
    c.fillStyle = cf.color;
    c.fillRect(-cf.w / 2, -cf.h / 2, cf.w, cf.h);
    c.restore();
  }

  for (const ft of state.floatingTexts) {
    c.save();
    c.globalAlpha = Math.max(0, Math.min(1, ft.life / (ft.maxLife * 0.65)));
    c.font = ft.isStamp
      ? `900 italic ${ft.size}px "Anton", system-ui, sans-serif`
      : `900 ${ft.size}px "Plus Jakarta Sans", system-ui, sans-serif`;
    c.textAlign = 'center';
    c.lineWidth = ft.isStamp ? 6 : 5;
    c.strokeStyle = '#FBF4EA';
    c.strokeText(ft.text, ft.x, ft.y);
    c.fillStyle = ft.color;
    c.fillText(ft.text, ft.x, ft.y);
    c.restore();
  }
}
