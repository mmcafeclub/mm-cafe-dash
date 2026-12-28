import { RULES, TABLE_COLOR_META } from '../core/config.ts';
import type { GameState, SeenTips, TableState } from '../core/types.ts';
import { isSignatureBonusActive } from '../sim/combo.ts';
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
  type: 'kitchen_window' | 'dish_drop' | 'stage_spot' | 'queue' | 'floor_spill' | 'table' | 'table_accent';
  id: number | string;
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

export function hitTestScene(state: GameState, x: number, y: number): HitTarget | null {
  // 1. Check realistic 2-Window Kitchen Pass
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

  // 2. Dish Return Station
  const dd = state.layout.dishDrop;
  if (x >= dd.x - 10 && x <= dd.x + dd.w + 10 && y >= dd.y - 10 && y <= dd.y + dd.h + 14) {
    return { type: 'dish_drop', id: 'dish_drop' };
  }

  // 2b. Live Performance Stage Spot
  const st = state.layout.stageSpot;
  if (x >= st.x - 10 && x <= st.x + st.w + 10 && y >= st.y - 10 && y <= st.y + st.h + 14) {
    return { type: 'stage_spot', id: 'stage_spot' };
  }

  // 3. Queue cards
  for (const g of state.queue) {
    if (x >= g.x - 68 && x <= g.x + 68 && y >= g.y - 48 && y <= g.y + 48) {
      return { type: 'queue', id: g.id };
    }
  }

  // 4. Floor spills (generous radius so thumbs can press & hold easily)
  for (const sp of state.floorSpills) {
    if (Math.hypot(x - sp.x, y - sp.y) <= 36) {
      return { type: 'floor_spill', id: sp.id };
    }
  }

  // 5. Optional on-table Chef's Touch accent ring (never blocks seating or service!)
  if (state.tableAccent && state.selectedQueueId === null) {
    const primaryTbl = state.tables.find((t) => t.id === state.tableAccent!.tableId);
    if (primaryTbl?.state === 'eating' && !primaryTbl.spill && Math.hypot(x - state.tableAccent.x, y - state.tableAccent.y) <= 44) {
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
  const performing = Boolean(state.stagePerf);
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

  // 3. Kitchen Pass, Dish Return & Live Stage Spot stations
  drawKitchenPass(ctx, state, rc);
  drawDishDrop(ctx, state, rc);
  if (!performing) {
    drawStageSpot(ctx, state, rc);
  }

  // 4. Immediate tap selection ripples & floor spill puddles underneath actors
  drawTapRipples(ctx, state);
  drawFloorSpills(ctx, state, rc);

  // 5. Depth-sorted physical floor (tables + waitress + walking guests)
  const drawables: Array<{ y: number; draw: () => void }> = [];
  for (const t of state.tables) {
    drawables.push({ y: t.y, draw: () => drawTable(ctx, state, t, rc) });
  }
  if (!performing) {
    drawables.push({ y: state.waitress.y, draw: () => drawWaitress(ctx, state, rc) });
  }
  drawables.sort((a, b) => a.y - b.y);
  drawables.forEach((d) => d.draw());

  // Smooth dish transfer arc & automatic on-table signature garnishes over tabletops
  drawActiveHandoff(ctx, state);
  drawTableFlourishes(ctx, state, rc);

  drawWalkingGuests(ctx, state, rc);

  // 6. Queue cards on left carpet
  drawQueue(ctx, state, rc);

  // 7. Single active destination route line & crisp target marker (no action queue badges)
  drawActiveDestination(ctx, state, rc);

  // 8. Priority gameplay signals when not performing
  if (!performing) {
    drawFlyingEffects(ctx, state);
    drawParticlesAndText(ctx, state);
    drawSkippedMarkers(ctx, state);
    drawTableSignals(ctx, state, rc);
    drawTableAccent(ctx, state, rc);
    drawChekiFlashAndPrints(ctx, state, rc);
    drawFirstTimeGuide(ctx, state, rc);
  } else {
    // Dim the paused floor softly and spotlight the live performer at top-right Stage
    drawStagePerformanceBackdrop(ctx, state, rc);
    drawStageSpot(ctx, state, rc);
    drawWaitress(ctx, state, rc);
    drawParticlesAndText(ctx, state);
  }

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

function drawStageSpot(c: CanvasRenderingContext2D, state: GameState, rc: RenderContextState): void {
  const st = state.layout.stageSpot;
  const cx = st.center.x;
  const cy = st.center.y;
  const offer = state.stageOffer;
  const perf = state.stagePerf;
  const isHover = rc.hoverTarget?.type === 'stage_spot';
  const handsFull = state.waitress.hands.length > 0;
  const enabledOnShift = state.stageEnabled && state.level.stageOffersMax > 0;

  c.save();

  // Header label
  c.fillStyle = offer || perf ? '#F6C95B' : enabledOnShift ? '#F4E7D6' : 'rgba(244, 231, 214, 0.58)';
  c.font = '800 10px "Plus Jakarta Sans", system-ui, sans-serif';
  c.textAlign = 'center';
  c.fillText('STAGE', cx, st.y + 18);

  // Dark-plum velvet deck recessed inside wood housing
  c.fillStyle = perf ? '#4E1838' : offer ? '#441631' : '#2D1523';
  c.strokeStyle =
    perf || offer
      ? (handsFull && offer ? '#C41E2A' : '#F6C95B')
      : isHover
        ? '#E3B04B'
        : 'rgba(201, 168, 117, 0.45)';
  c.lineWidth = perf ? 4.2 : offer ? 3.5 : 2;
  drawRoundedRect(c, st.x + 12, st.y + 27, st.w - 24, st.h - 40, 14);
  c.fill();
  c.stroke();

  // Warm floor spotlight ellipse
  if (offer || perf) {
    const pulse = perf ? 1 + perf.visualPulse * 0.14 : 1 + Math.sin(rc.uiClock * 7) * 0.06;
    const grad = c.createRadialGradient(cx, cy + 16, 4, cx, cy + 16, 56 * pulse);
    grad.addColorStop(0, perf ? 'rgba(246, 201, 91, 0.58)' : 'rgba(246, 201, 91, 0.40)');
    grad.addColorStop(1, 'rgba(246, 201, 91, 0)');
    c.fillStyle = grad;
    c.beginPath();
    c.ellipse(cx, cy + 16, 56 * pulse, 24 * pulse, 0, 0, Math.PI * 2);
    c.fill();
  }

  // Vintage chrome microphone stand silhouette (hidden behind performer during singing act to avoid clutter)
  if (!perf) {
    c.strokeStyle = offer ? '#FBF4EA' : 'rgba(251, 244, 234, 0.42)';
    c.lineWidth = 2.6;
    c.beginPath();
    c.moveTo(cx, cy + 30);
    c.lineTo(cx, cy - 10);
    c.stroke();
    c.fillStyle = offer ? '#F6C95B' : 'rgba(251, 244, 234, 0.48)';
    c.beginPath();
    c.ellipse(cx, cy - 12, 6, 8.5, 0, 0, Math.PI * 2);
    c.fill();
    c.beginPath();
    c.ellipse(cx, cy + 31, 13, 4.2, 0, 0, Math.PI * 2);
    c.fill();
  }

  // Footlight marquee bulbs along bottom edge
  const bulbCount = 5;
  for (let i = 0; i < bulbCount; i++) {
    const bx = st.x + 28 + ((st.w - 56) / (bulbCount - 1)) * i;
    const by = st.y + st.h - 14;
    const lit = Boolean(perf || (offer && (Math.floor(rc.uiClock * 5) + i) % 2 === 0));
    c.fillStyle = lit ? '#FFF3B0' : 'rgba(201, 168, 117, 0.35)';
    c.beginPath();
    c.arc(bx, by, lit ? 4.2 : 3, 0, Math.PI * 2);
    c.fill();
  }

  // Active offer countdown ring + LIVE / EMPTY HANDS callout chip
  if (offer) {
    const ratio = Math.max(0, Math.min(1, offer.timeLeft / Math.max(0.1, offer.duration)));
    const ringX = st.x + st.w - 28;
    const ringY = st.y + 42;
    c.fillStyle = '#1C1719';
    c.beginPath();
    c.arc(ringX, ringY, 15, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = 'rgba(251, 244, 234, 0.25)';
    c.lineWidth = 3.2;
    c.beginPath();
    c.arc(ringX, ringY, 11.5, 0, Math.PI * 2);
    c.stroke();
    c.strokeStyle = ratio < 0.3 ? '#EA7484' : '#F6C95B';
    c.beginPath();
    c.arc(ringX, ringY, 11.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
    c.stroke();
    c.fillStyle = '#FBF4EA';
    c.font = '900 10px "Plus Jakarta Sans", system-ui, sans-serif';
    c.fillText('♪', ringX, ringY + 3.5);

    // Chip badge floating above stage lip
    const warn = handsFull;
    c.fillStyle = warn ? '#C41E2A' : '#F6C95B';
    c.strokeStyle = '#1C1719';
    c.lineWidth = 2.4;
    const chipW = warn ? 106 : 82;
    const bounce = Math.sin(rc.uiClock * 7) * 2.5;
    drawRoundedRect(c, cx - chipW / 2, st.y - 16 + bounce, chipW, 24, 11);
    c.fill();
    c.stroke();
    c.fillStyle = warn ? '#FFFFFF' : '#1C1719';
    c.font = '900 11px "Plus Jakarta Sans", system-ui, sans-serif';
    c.fillText(warn ? 'EMPTY HANDS' : '♪ LIVE SHOW!', cx, st.y + bounce);
  }

  c.restore();
}

function drawStagePerformanceBackdrop(c: CanvasRenderingContext2D, state: GameState, rc: RenderContextState): void {
  const { stageW, stageH, stageSpot } = state.layout;
  const cx = stageSpot.center.x;
  const cy = stageSpot.center.y + 8;
  const pulse = state.stagePerf?.visualPulse ?? 0;

  c.save();
  // Soft room dim keeping the whole floor readable while spotlighting the Stage
  c.fillStyle = 'rgba(20, 12, 24, 0.42)';
  c.fillRect(0, 0, stageW, stageH);

  // Diagonal warm theatre beam from ceiling to Stage spot
  const grad = c.createLinearGradient(cx - 24, 0, cx, cy + 70);
  grad.addColorStop(0, `rgba(255, 240, 190, ${0.42 + pulse * 0.16})`);
  grad.addColorStop(0.75, `rgba(246, 201, 91, ${0.24 + pulse * 0.14})`);
  grad.addColorStop(1, 'rgba(246, 201, 91, 0)');
  c.fillStyle = grad;
  c.beginPath();
  c.moveTo(cx - 56, 0);
  c.lineTo(cx + 56, 0);
  c.lineTo(cx + 128, cy + 88);
  c.lineTo(cx - 128, cy + 88);
  c.closePath();
  c.fill();

  // Floating decorative musical sparkles around the stage corner
  const notes = ['♪', '♫', '✦'];
  c.font = '900 18px "Plus Jakarta Sans", system-ui, sans-serif';
  c.textAlign = 'center';
  for (let i = 0; i < 4; i++) {
    const t = rc.uiClock * 2.2 + i * 1.55;
    const nx = cx + Math.cos(t) * (76 + (i % 2) * 18);
    const ny = cy - 18 + Math.sin(t * 1.4) * 26 - (pulse * 8);
    c.fillStyle = i % 2 === 0 ? '#F6C95B' : '#EA7484';
    c.fillText(notes[i % notes.length], nx, ny);
  }
  c.restore();
}

function getTableMood(tbl: TableState): 'happy' | 'neutral' | 'angry' {
  if (tbl.spill) return 'neutral';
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
  const isPosingCheki = Boolean(
    isSeated && (state.waitress.cheki?.tableId === tbl.id || tbl.chekiFlashTimer > 0),
  );
  const chekiBounce = tbl.chekiFlashTimer > 0 ? -4 * Math.sin((tbl.chekiFlashTimer / 0.42) * Math.PI) : 0;
  if (isSeated && tbl.group) {
    for (let i = 0; i < tbl.group.size; i++) {
      const ch = tbl.chairs[i];
      if (!ch || ch.facing === 'back') continue;
      const bob = (tbl.state === 'eating' ? Math.sin(rc.uiClock * 10 + i) * 2.2 : 0) + reactBounce + chekiBounce;
      drawGuestAvatar(c, tbl.group.members[i], ch.x, ch.y, {
        mood: isPosingCheki ? 'happy' : getTableMood(tbl),
        facing: isPosingCheki ? 'front' : ch.facing,
        guestType: tbl.group.typeKey,
        scale: tbl.isBooth ? 0.94 : 1.04,
        bob,
        clock: rc.uiClock,
        readingMenu: isPosingCheki ? false : tbl.state === 'browsing',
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
    if (tbl.spill) {
      // Visible spill blotch on tabletop
      const spColor =
        tbl.spill.kind === 'coffee'
          ? 'rgba(92, 56, 30, 0.85)'
          : tbl.spill.kind === 'sauce'
            ? 'rgba(196, 30, 42, 0.72)'
            : 'rgba(212, 154, 36, 0.82)';
      c.fillStyle = spColor;
      c.beginPath();
      c.ellipse(18, 2, 14, 9, -0.3, 0, Math.PI * 2);
      c.fill();
      c.beginPath();
      c.ellipse(27, -5, 7, 5, 0.25, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = 'rgba(255, 250, 235, 0.52)';
      c.beginPath();
      c.ellipse(14, 0, 5, 2.5, -0.3, 0, Math.PI * 2);
      c.fill();
    }
    const ratio = 1 - Math.max(0, tbl.eatTimer) / Math.max(0.1, tbl.eatDuration);
    c.fillStyle = '#DDD2C2';
    drawRoundedRect(c, -28, 17, 56, 6, 3);
    c.fill();
    c.fillStyle = tbl.spill ? '#D49A24' : tbl.flairQuality === 'perfect' ? '#E3B04B' : '#4F8A6E';
    drawRoundedRect(c, -28, 17, 56 * Math.min(1, ratio), 6, 3);
    c.fill();
  } else if (tbl.state === 'dirty') {
    drawDishIcon(c, 'dirty', 0, -2, 1.08);
  }
  c.restore();

  // Visually park held tray on the table while staff poses with both hands free
  if (state.waitress.cheki?.tableId === tbl.id && state.waitress.hands.length > 0) {
    drawHeldTray(c, state.waitress.hands, tbl.x + tbl.w / 2 - 14, tbl.y - 6, 0.72, 0);
  }

  // Front-row guests (4-seat tables & 6-seat booth)
  if (isSeated && tbl.group) {
    for (let i = 0; i < tbl.group.size; i++) {
      const ch = tbl.chairs[i];
      if (!ch || ch.facing !== 'back') continue;
      const bob = (tbl.state === 'eating' ? Math.sin(rc.uiClock * 10 + i) * 2.2 : 0) + reactBounce + chekiBounce;
      drawGuestAvatar(c, tbl.group.members[i], ch.x, ch.y, {
        mood: isPosingCheki ? 'happy' : getTableMood(tbl),
        facing: isPosingCheki ? 'front' : 'back',
        guestType: tbl.group.typeKey,
        scale: tbl.isBooth ? 0.94 : 1.04,
        bob,
        clock: rc.uiClock,
        isVip: isPosingCheki ? Boolean(tbl.group.spec.vip && i === 0) : false,
        isRegular: isPosingCheki ? Boolean(tbl.group.spec.hasFavorite && !tbl.group.spec.impatient && i === 0) : false,
        isImpatient: isPosingCheki ? Boolean(tbl.group.spec.impatient && i === 0) : false,
      });
    }
  }

  c.restore();
}

function drawCleanProgressBar(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  progress: number,
  active: boolean,
  waitingForHold: boolean,
  clock: number,
  accent = '#4F8A6E',
): void {
  const pct = Math.max(0, Math.min(1, progress));
  c.save();
  // High-contrast floating bar above finger occlusion zone
  const w = 78;
  const h = 15;
  c.fillStyle = 'rgba(28, 23, 25, 0.9)';
  c.strokeStyle = active ? '#F6C95B' : waitingForHold ? '#E3B04B' : '#FBF4EA';
  c.lineWidth = active ? 2.8 : 2.1;
  drawRoundedRect(c, x - w / 2, y - h / 2, w, h, 8);
  c.fill();
  c.stroke();

  if (pct > 0) {
    c.fillStyle = active ? '#F6C95B' : accent;
    drawRoundedRect(c, x - w / 2 + 3, y - h / 2 + 3, (w - 6) * pct, h - 6, 5);
    c.fill();
  }

  // Status caption pill right above progress bar when paused / waiting for hold
  if (waitingForHold && !active) {
    const bounce = Math.sin(clock * 8) * -2;
    c.fillStyle = '#C41E2A';
    c.strokeStyle = '#F6C95B';
    c.lineWidth = 2;
    drawRoundedRect(c, x - 34, y - 28 + bounce, 68, 17, 8);
    c.fill();
    c.stroke();
    c.fillStyle = '#FFFFFF';
    c.font = '900 9.5px "Plus Jakarta Sans", system-ui, sans-serif';
    c.textAlign = 'center';
    c.fillText(pct > 0.01 ? 'HOLD ▸' : 'HOLD!', x, y - 16.5 + bounce);
  } else if (active) {
    c.fillStyle = '#FFFFFF';
    c.font = '900 9px "Plus Jakarta Sans", system-ui, sans-serif';
    c.textAlign = 'center';
    c.fillText(`${Math.round(pct * 100)}%`, x, y + 3.2);
  }
  c.restore();
}

/**
 * Priority gameplay signals layer drawn ABOVE confetti and floating scores.
 * Urgent low-patience tables sort last so critical requests are never occluded.
 */
function drawTableSignals(c: CanvasRenderingContext2D, state: GameState, rc: RenderContextState): void {
  const heartsFrozen =
    state.feverTimer > 0 || (state.character.feverBonus.id === 'hospitality' && state.peakHourTimer > 0);
  const wClean = state.waitress.cleaning;
  const active = state.tables
    .filter(
      (t) =>
        t.state === 'ready_order' ||
        t.state === 'ready_reorder' ||
        t.state === 'ready_cheki' ||
        t.state === 'waiting_food' ||
        t.state === 'ready_check' ||
        t.state === 'dirty' ||
        t.spill !== null,
    )
    .sort((a, b) => {
      const aUrg = (a.state !== 'dirty' && a.hearts <= 2.0) || a.spill !== null ? 1 : 0;
      const bUrg = (b.state !== 'dirty' && b.hearts <= 2.0) || b.spill !== null ? 1 : 0;
      if (aUrg !== bUrg) return aUrg - bUrg;
      return b.hearts - a.hearts;
    });

  for (const tbl of active) {
    const bubbleY = tbl.y - (tbl.seats >= 4 ? 82 : 62);
    const hasMatchingFood =
      tbl.state === 'waiting_food' &&
      state.waitress.hands.some((h) => h.kind === 'food' && h.itemId === tbl.orderItemId);

    if (tbl.spill) {
      const isCleaningThis = wClean?.kind === 'table_spill' && wClean.targetId === tbl.id;
      const bounce = Math.sin(rc.uiClock * 9) * -2.5;
      c.save();
      c.fillStyle = '#D49A24';
      c.strokeStyle = '#1C1719';
      c.lineWidth = 2.4;
      drawRoundedRect(c, tbl.x - 36, bubbleY - 12 + bounce, 72, 22, 10);
      c.fill();
      c.stroke();
      c.fillStyle = '#1C1719';
      c.font = '900 11px "Plus Jakarta Sans", system-ui, sans-serif';
      c.textAlign = 'center';
      c.fillText('SPILL!', tbl.x, bubbleY + 3 + bounce);
      c.restore();

      if (isCleaningThis || tbl.spill.progress > 0.001) {
        drawCleanProgressBar(
          c,
          tbl.x,
          bubbleY - 28,
          tbl.spill.progress,
          Boolean(isCleaningThis && wClean?.active),
          Boolean(isCleaningThis && !wClean?.active),
          rc.uiClock,
          '#D49A24',
        );
      }
      continue;
    }

    if (tbl.state === 'ready_order') {
      drawActionBubble(c, tbl.x, bubbleY, 'order', { pulse: rc.uiClock });
      drawHeartMeter(c, tbl.x, bubbleY - 36, tbl.hearts, tbl.maxHearts, heartsFrozen, rc.uiClock);
    } else if (tbl.state === 'ready_reorder') {
      drawActionBubble(c, tbl.x, bubbleY, 'reorder', { pulse: rc.uiClock });
      drawHeartMeter(c, tbl.x, bubbleY - 36, tbl.hearts, tbl.maxHearts, heartsFrozen, rc.uiClock);
    } else if (tbl.state === 'ready_cheki') {
      const activeCheki = state.waitress.cheki?.tableId === tbl.id ? state.waitress.cheki : null;
      const meterFrozen = heartsFrozen || Boolean(activeCheki?.holding);
      if (activeCheki) {
        const cx = tbl.x;
        const cy = bubbleY - 4;
        const p = Math.max(0, Math.min(1, activeCheki.focusProgress));
        const wobbling = activeCheki.wobbleTimer > 0;
        const jitX = wobbling && !rc.reducedShake ? Math.sin(rc.uiClock * 70) * 3.5 : 0;
        const jitY = wobbling && !rc.reducedShake ? Math.cos(rc.uiClock * 55) * 2.0 : 0;
        const frameHalf = lerp(42, 26, p);
        const corner = 12;

        c.save();
        c.translate(cx + jitX, cy + jitY);

        // Soft circular dark-plum backing so progress ring pops against any floor
        c.fillStyle = 'rgba(28, 23, 25, 0.72)';
        c.beginPath();
        c.arc(0, 0, 26, 0, Math.PI * 2);
        c.fill();

        // Corner L-brackets tightening inward as focus locks
        c.strokeStyle = wobbling ? '#C41E2A' : p >= 0.72 ? '#4F8A6E' : '#F6C95B';
        c.lineWidth = 3.2;
        c.lineCap = 'round';
        for (const sx of [-1, 1]) {
          for (const sy of [-1, 1]) {
            c.beginPath();
            c.moveTo(sx * frameHalf, sy * (frameHalf - corner));
            c.lineTo(sx * frameHalf, sy * frameHalf);
            c.lineTo(sx * (frameHalf - corner), sy * frameHalf);
            c.stroke();
          }
        }

        // Track & live focus-lock arc
        c.strokeStyle = 'rgba(255, 248, 242, 0.28)';
        c.lineWidth = 5;
        c.beginPath();
        c.arc(0, 0, 21, 0, Math.PI * 2);
        c.stroke();

        if (p > 0.005) {
          c.strokeStyle = wobbling ? '#C41E2A' : p >= 0.72 ? '#4F8A6E' : '#F6C95B';
          c.lineWidth = 5;
          c.beginPath();
          c.arc(0, 0, 21, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p);
          c.stroke();
        }

        // Center shutter reticle dot
        c.fillStyle = wobbling ? '#C41E2A' : '#FFF0F6';
        c.beginPath();
        c.arc(0, 0, p >= 0.85 ? 5.5 : 3.5, 0, Math.PI * 2);
        c.fill();

        // Crisp pill caption below viewfinder
        const label = wobbling ? 'WOBBLE!' : activeCheki.holding ? 'STEADY…' : 'HOLD STILL';
        c.fillStyle = wobbling ? '#C41E2A' : activeCheki.holding ? '#4F8A6E' : '#7A1F4B';
        c.strokeStyle = '#FFFBF5';
        c.lineWidth = 2;
        drawRoundedRect(c, -40, 29, 80, 18, 9);
        c.fill();
        c.stroke();
        c.fillStyle = '#FFFFFF';
        c.font = '900 9.5px "Plus Jakarta Sans", system-ui, sans-serif';
        c.textAlign = 'center';
        c.fillText(label, 0, 41.5);
        c.restore();

        drawHeartMeter(c, tbl.x, bubbleY - 46, tbl.hearts, tbl.maxHearts, meterFrozen, rc.uiClock);
      } else {
        const offerRatio = Math.max(0, Math.min(1, tbl.chekiOfferTimer / Math.max(0.1, tbl.chekiOfferDuration)));
        drawActionBubble(c, tbl.x, bubbleY, 'cheki', { pulse: rc.uiClock });
        // Shrinking offer countdown ring around camera bubble
        c.save();
        c.translate(tbl.x, bubbleY + Math.sin(rc.uiClock * 6) * 3);
        c.strokeStyle = offerRatio <= 0.3 ? '#C41E2A' : '#EA7484';
        c.lineWidth = 3.5;
        c.lineCap = 'round';
        c.beginPath();
        c.arc(0, 0, 29, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * offerRatio);
        c.stroke();
        c.restore();
        drawHeartMeter(c, tbl.x, bubbleY - 38, tbl.hearts, tbl.maxHearts, meterFrozen, rc.uiClock);
      }
    } else if (tbl.state === 'waiting_food' && tbl.orderItemId) {
      drawActionBubble(c, tbl.x, bubbleY, 'dish', {
        dishId: tbl.orderItemId,
        pulse: rc.uiClock,
        highlight: hasMatchingFood,
      });
      drawHeartMeter(c, tbl.x, bubbleY - 36, tbl.hearts, tbl.maxHearts, heartsFrozen, rc.uiClock);
    } else if (tbl.state === 'ready_check') {
      // Iris Starlight Charm halo behind check bubble when Fever or Peak Hour is active
      const irisActive = state.character.feverBonus.id === 'sparkle' && isSignatureBonusActive(state);
      const irisReady = state.character.feverBonus.id === 'sparkle' && !irisActive && state.feverCharge >= 75;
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
      const isCleaningThis = wClean?.kind === 'table_dirty' && wClean.targetId === tbl.id;
      drawActionBubble(c, tbl.x, tbl.y - 44, 'dirty', { pulse: rc.uiClock });
      if (isCleaningThis || tbl.cleanProgress > 0.001) {
        drawCleanProgressBar(
          c,
          tbl.x,
          tbl.y - 80,
          tbl.cleanProgress,
          Boolean(isCleaningThis && wClean?.active),
          Boolean(isCleaningThis && !wClean?.active),
          rc.uiClock,
          '#4F8A6E',
        );
      }
    }
  }

  // Floor spill overhead badges & clean progress bars (never occluded by waitress)
  for (const sp of state.floorSpills) {
    const isCleaningThis = wClean?.kind === 'floor_spill' && wClean.targetId === sp.id;
    if (isCleaningThis || sp.cleanProgress > 0.001) {
      drawCleanProgressBar(
        c,
        sp.x,
        sp.y - 40,
        sp.cleanProgress,
        Boolean(isCleaningThis && wClean?.active),
        Boolean(isCleaningThis && !wClean?.active),
        rc.uiClock,
        '#D49A24',
      );
    } else {
      const bounce = Math.sin(rc.uiClock * 7) * -2;
      c.save();
      c.fillStyle = sp.lifeLeft <= 6 ? '#C41E2A' : '#1C1719';
      c.strokeStyle = '#F6C95B';
      c.lineWidth = 2;
      drawRoundedRect(c, sp.x - 32, sp.y - 36 + bounce, 64, 18, 9);
      c.fill();
      c.stroke();
      c.fillStyle = '#F6C95B';
      c.font = '900 9px "Plus Jakarta Sans", system-ui, sans-serif';
      c.textAlign = 'center';
      c.fillText(`⚠ ${Math.ceil(sp.lifeLeft)}s`, sp.x, sp.y - 24 + bounce);
      c.restore();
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
  const heartsFrozen =
    state.feverTimer > 0 || (state.character.feverBonus.id === 'hospitality' && state.peakHourTimer > 0);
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

function drawFloorSpills(c: CanvasRenderingContext2D, state: GameState, rc: RenderContextState): void {
  for (const sp of state.floorSpills) {
    const isHover = rc.hoverTarget?.type === 'floor_spill' && rc.hoverTarget.id === sp.id;
    const baseColor =
      sp.kind === 'coffee'
        ? 'rgba(92, 56, 30, 0.82)'
        : sp.kind === 'syrup'
          ? 'rgba(130, 74, 24, 0.80)'
          : 'rgba(202, 138, 30, 0.78)';
    c.save();
    c.translate(sp.x, sp.y);
    const pulse = 1 + Math.sin(rc.uiClock * 5 + sp.id) * 0.04;
    if (isHover) {
      c.strokeStyle = '#E3B04B';
      c.lineWidth = 3;
      c.beginPath();
      c.ellipse(0, 0, 34 * pulse, 21 * pulse, 0, 0, Math.PI * 2);
      c.stroke();
    }
    // Puddle shadow + organic wet silhouette
    c.fillStyle = baseColor;
    c.beginPath();
    c.ellipse(0, 0, 26, 15, -0.1, 0, Math.PI * 2);
    c.fill();
    c.beginPath();
    c.ellipse(18, 6, 11, 7, 0.3, 0, Math.PI * 2);
    c.fill();
    c.beginPath();
    c.ellipse(-19, -5, 9, 5.5, -0.4, 0, Math.PI * 2);
    c.fill();
    // Glossy caution highlight
    c.fillStyle = 'rgba(255, 250, 232, 0.56)';
    c.beginPath();
    c.ellipse(-8, -3, 9, 3.2, -0.22, 0, Math.PI * 2);
    c.fill();
    c.beginPath();
    c.ellipse(10, 4, 4, 1.8, 0.2, 0, Math.PI * 2);
    c.fill();
    // Miniature wet-floor caution triangle so players read it as a blocking detour obstacle
    c.fillStyle = '#F6C95B';
    c.strokeStyle = '#1C1719';
    c.lineWidth = 1.8;
    c.beginPath();
    c.moveTo(20, -18);
    c.lineTo(31, 0);
    c.lineTo(9, 0);
    c.closePath();
    c.fill();
    c.stroke();
    c.fillStyle = '#1C1719';
    c.font = '900 10px "Plus Jakarta Sans", system-ui, sans-serif';
    c.textAlign = 'center';
    c.fillText('!', 20, -3);
    c.restore();
  }
}

function drawActiveDestination(c: CanvasRenderingContext2D, state: GameState, rc: RenderContextState): void {
  const w = state.waitress;
  const act = w.currentAction;
  if (!act) return;

  const rushActive = state.specialTimer > 0;
  c.save();

  if (w.taskTimer <= 0 && !w.cleaning && !w.cheki) {
    // Honest route line computed with the exact same visibility-graph pathfinder as simulation movement
    c.strokeStyle = rushActive ? 'rgba(227, 176, 75, 0.85)' : 'rgba(28, 23, 25, 0.32)';
    c.lineWidth = rushActive ? 4.4 : 3.2;
    c.setLineDash([8, 6]);
    c.beginPath();
    c.moveTo(w.x, w.y - 4);
    const pts =
      w.activePath.length > 0
        ? w.activePath
        : computeWalkPath(
            state.layout,
            state.tables,
            { x: w.x, y: w.y },
            { x: act.x, y: act.y },
            typeof act.targetId === 'number' && act.type !== 'pickup_food' && act.type !== 'clean_floor_spill'
              ? new Set([act.targetId])
              : undefined,
            state.floorSpills,
            act.type === 'clean_floor_spill' && typeof act.targetId === 'number'
              ? new Set([act.targetId])
              : undefined,
          );
    for (const p of pts) {
      c.lineTo(p.x, p.y - 4);
    }
    c.stroke();
    c.setLineDash([]);
  }

  // Single crisp pulsing target ring (zero numbered queue badges!)
  const ringScale = 1 + Math.sin(rc.uiClock * 9) * 0.08;
  c.strokeStyle =
    act.type === 'perform_stage'
      ? '#F6C95B'
      : act.type === 'take_cheki'
        ? '#EA7484'
        : act.type === 'clean_table_spill' || act.type === 'clean_floor_spill'
          ? '#D49A24'
          : act.type === 'bus_table'
            ? '#4F8A6E'
            : '#C41E2A';
  c.lineWidth = 3.2;
  c.beginPath();
  c.ellipse(act.x, act.y - 2, 19 * ringScale, 8 * ringScale, 0, 0, Math.PI * 2);
  c.stroke();

  c.fillStyle = '#FBF4EA';
  c.strokeStyle = '#1C1719';
  c.lineWidth = 1.8;
  c.beginPath();
  c.arc(act.x, act.y - 2, 5.5, 0, Math.PI * 2);
  c.fill();
  c.stroke();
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

function drawCleaningFx(
  c: CanvasRenderingContext2D,
  charId: GameState['character']['id'],
  phase: number,
  active: boolean,
  dir: number,
): void {
  const cx = dir * 24;
  const cy = -44;
  c.save();
  if (!active) c.globalAlpha = 0.45;
  if (charId === 'hanna') {
    // Hanna: brisk figure-8 cloth scrub with golden gleam loop
    const t = phase * 9.5;
    const ox = Math.sin(t) * 14;
    const oy = Math.sin(t * 2) * 5;
    c.strokeStyle = 'rgba(246, 201, 91, 0.72)';
    c.lineWidth = 2.6;
    c.beginPath();
    c.moveTo(cx - 12, cy);
    c.quadraticCurveTo(cx, cy - 8, cx + 12, cy);
    c.quadraticCurveTo(cx, cy + 8, cx - 12, cy);
    c.stroke();
    c.fillStyle = '#FFFFFF';
    c.strokeStyle = '#8E1B22';
    c.lineWidth = 1.8;
    drawRoundedRect(c, cx + ox - 8, cy + oy - 5, 16, 10, 4);
    c.fill();
    c.stroke();
    drawStarShape(c, cx + ox + 7, cy + oy - 6, 4.5, '#F6C95B');
  } else if (charId === 'iris') {
    // Iris: cheerful circular swirl polish with orbiting pink-gold stars
    const t = phase * 8.2;
    const ox = Math.cos(t) * 13;
    const oy = Math.sin(t) * 8;
    c.strokeStyle = 'rgba(234, 116, 132, 0.68)';
    c.lineWidth = 2.4;
    c.beginPath();
    c.ellipse(cx, cy, 13, 8, 0, t, t + Math.PI * 1.35);
    c.stroke();
    c.fillStyle = '#FFF5F6';
    c.strokeStyle = '#C41E2A';
    c.lineWidth = 1.8;
    drawRoundedRect(c, cx + ox - 7, cy + oy - 5, 14, 10, 5);
    c.fill();
    c.stroke();
    drawStarShape(c, cx - ox, cy - oy, 5, '#F6C95B');
    drawStarShape(c, cx + ox * 0.6, cy + oy - 12, 4, '#EA7484');
  } else {
    // Wai: graceful sweeping polish with emerald ribbon & mini-heart shimmer
    const t = phase * 6.8;
    const ox = Math.sin(t) * 15;
    const oy = Math.cos(t * 2) * 3;
    c.strokeStyle = 'rgba(79, 138, 110, 0.72)';
    c.lineWidth = 2.8;
    c.beginPath();
    c.arc(cx, cy + 4, 16, Math.PI * 1.15, Math.PI * 1.85);
    c.stroke();
    c.fillStyle = '#F6FBF8';
    c.strokeStyle = '#4F8A6E';
    c.lineWidth = 1.8;
    drawRoundedRect(c, cx + ox - 8, cy + oy - 5, 16, 10, 4);
    c.fill();
    c.stroke();
    drawHeartShape(c, cx + Math.cos(t) * 10, cy - 12 + Math.sin(t * 2) * 3, 5, '#EA7484');
  }
  c.restore();
}

function drawStageProps(
  c: CanvasRenderingContext2D,
  act: NonNullable<GameState['stagePerf']>['act'],
  phaseElapsed: number,
  visualPulse: number,
  isHolding: boolean,
): void {
  c.save();
  if (act === 'sing') {
    // Spotlight vocal mic stand slightly right in front of performer
    c.strokeStyle = '#FBF4EA';
    c.lineWidth = 2.8;
    c.beginPath();
    c.moveTo(22, 0);
    c.lineTo(18, -50);
    c.stroke();
    c.fillStyle = '#F6C95B';
    c.strokeStyle = '#1C1719';
    c.lineWidth = 1.6;
    c.beginPath();
    c.ellipse(18, -52, 5.5, 7.5, -0.15, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = '#1C1719';
    c.beginPath();
    c.ellipse(22, 1, 11, 3.6, 0, 0, Math.PI * 2);
    c.fill();
    if (isHolding) {
      const r = 12 + (phaseElapsed * 42) % 24;
      c.strokeStyle = 'rgba(246, 201, 91, 0.72)';
      c.lineWidth = 2.4;
      c.beginPath();
      c.arc(18, -54, r, 0, Math.PI * 2);
      c.stroke();
    }
  } else if (act === 'guitar') {
    // Warm honey-burst acoustic guitar + chord burst ring
    c.save();
    c.translate(0, -34);
    c.rotate(-0.42 + visualPulse * 0.14);
    c.strokeStyle = '#3D2212';
    c.lineWidth = 4.5;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(34, -2);
    c.stroke();
    c.fillStyle = '#C97B2E';
    c.strokeStyle = '#1C1719';
    c.lineWidth = 2;
    c.beginPath();
    c.ellipse(-9, 2, 14, 10.5, 0, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.beginPath();
    c.ellipse(5, 1, 9.5, 8.5, 0, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = '#2B160C';
    c.beginPath();
    c.arc(1, 2, 4, 0, Math.PI * 2);
    c.fill();
    c.restore();
    if (visualPulse > 0.08) {
      c.strokeStyle = `rgba(246, 201, 91, ${visualPulse * 0.85})`;
      c.lineWidth = 3;
      c.beginPath();
      c.arc(0, -38, 30 + (1 - visualPulse) * 28, 0, Math.PI * 2);
      c.stroke();
    }
  } else if (visualPulse > 0.08) {
    c.strokeStyle = act === 'dance_a' ? `rgba(234, 116, 132, ${visualPulse * 0.8})` : `rgba(246, 201, 91, ${visualPulse * 0.8})`;
    c.lineWidth = 3;
    c.beginPath();
    c.ellipse(0, -4, 34 + (1 - visualPulse) * 28, 13 + (1 - visualPulse) * 10, 0, 0, Math.PI * 2);
    c.stroke();
  }
  c.restore();
}

function drawWaitress(c: CanvasRenderingContext2D, state: GameState, rc: RenderContextState): void {
  const w = state.waitress;
  const ch = state.character;
  const perf = state.stagePerf;
  const drawH = perf ? 108 : 122;
  const specialActive = state.specialTimer > 0;
  const feverActive = state.feverTimer > 0;

  let animName = 'idle_front';
  let frameIdx = 0;
  let flipX = false;
  let bob = Math.sin(w.walkPhase) * -1.4;
  let transform: CharacterDrawTransform | undefined;
  let hideHandIndex = -1;

  // Live Stage Performance choreography takes top priority
  if (perf) {
    if (perf.phase === 'resolve') {
      animName = perf.grade === 'miss' ? 'stage_oops' : 'cheer';
      bob = perf.grade === 'miss' ? 0 : Math.abs(Math.sin(rc.uiClock * 10)) * -7;
      transform = perf.grade === 'miss' ? { leanRad: 0.08 } : { scaleX: 1.05, scaleY: 1.05 };
    } else if (perf.act === 'sing') {
      animName = perf.isHolding ? 'cheer' : 'idle_front';
      const sway = Math.sin(rc.uiClock * (perf.isHolding ? 6.5 : 3.2));
      bob = perf.isHolding ? Math.abs(sway) * -4.5 : sway * -1.5;
      transform = rc.reducedShake ? undefined : { leanRad: sway * 0.06, scaleY: perf.isHolding ? 1.04 : 1.0 };
    } else if (perf.act === 'guitar') {
      animName = 'stage_guitar';
      const rock = Math.sin(rc.uiClock * 8.5);
      bob = Math.abs(rock) * -3.5 - perf.visualPulse * 5;
      flipX = false;
      transform = rc.reducedShake ? undefined : { leanRad: -0.06 + rock * 0.06 + perf.visualPulse * 0.08 };
    } else if (perf.act === 'dance_a') {
      const step = perf.poseStep % 4;
      animName = step === 0 ? 'stage_dance_a' : step === 1 ? 'stage_dance_b' : step === 2 ? 'stage_dance_a' : 'cheer';
      flipX = step === 2;
      bob = Math.abs(Math.sin(rc.uiClock * 10)) * -3 - perf.visualPulse * 12;
      transform = rc.reducedShake
        ? undefined
        : { leanRad: (step % 2 === 0 ? -1 : 1) * 0.09, scaleX: 1 + perf.visualPulse * 0.07, scaleY: 1 - perf.visualPulse * 0.05 };
    } else {
      animName = w.poseAnim === 'stage_oops' ? 'stage_oops' : 'stage_dance_b';
      flipX = perf.poseStep % 2 === 1;
      bob = -perf.visualPulse * 9;
      transform = rc.reducedShake ? undefined : { leanRad: Math.sin(rc.uiClock * 6) * 0.05 + (flipX ? 0.06 : -0.06) };
    }
  } else if (w.slipTimer > 0 && w.moving) {
    // Slip stumble takes highest visual priority while moving across a puddle
    animName = 'worried';
    flipX = w.flipX;
    const wob = Math.sin(rc.uiClock * 28);
    bob = Math.abs(wob) * -4.5;
    transform = { leanRad: rc.reducedShake ? 0 : wob * 0.14, scaleX: 1.05, scaleY: 0.94 };
  } else if (w.cheki) {
    // Bespoke tray-free instant-photo pose per staff member
    animName = w.cheki.holding ? 'cheki_pose' : 'cheki_anticipate';
    flipX = false;
    const p = w.cheki.focusProgress;
    if (w.cheki.wobbleTimer > 0) {
      bob = 0;
      transform = rc.reducedShake ? undefined : { leanRad: Math.sin(rc.uiClock * 48) * 0.08 };
    } else if (w.cheki.holding) {
      if (ch.id === 'hanna') {
        bob = -2 - Math.sin(p * Math.PI) * 2.5;
        transform = rc.reducedShake ? undefined : { leanRad: -0.04 + p * 0.04, scaleX: 1.02, scaleY: 1.02 };
      } else if (ch.id === 'iris') {
        const hop = Math.sin(w.cheki.animElapsed * 6.5);
        bob = -Math.abs(hop) * 2.5 - 1.5;
        transform = rc.reducedShake ? undefined : { leanRad: hop * 0.035, scaleY: 1.02 + p * 0.02 };
      } else {
        const sway = Math.sin(w.cheki.animElapsed * 4.2);
        bob = -1.2 - p * 1.5;
        transform = rc.reducedShake ? undefined : { leanRad: sway * 0.03, scaleX: 1.015, scaleY: 1.015 };
      }
    } else {
      bob = Math.sin(rc.uiClock * 4) * -1.4;
      transform = undefined;
    }
  } else if (w.cleaning) {
    // Unique cute cleaning choreography per staff — FREEZES cleanly when finger released!
    const p = w.cleaning.animPhase;
    animName = 'wipe';
    flipX = getPoseFlipX('wipe', w.x, w.taskTargetX);
    if (ch.id === 'hanna') {
      const t = p * 9.5;
      bob = Math.abs(Math.sin(t)) * -3.2;
      transform = rc.reducedShake
        ? undefined
        : { leanRad: Math.sin(t) * 0.1, offsetY: -Math.abs(Math.sin(t)) * 1.5 };
    } else if (ch.id === 'iris') {
      const t = p * 8.2;
      bob = Math.sin(t) * -3.8;
      const bounce = 1 + Math.sin(t) * 0.035;
      transform = rc.reducedShake ? undefined : { scaleX: bounce, scaleY: 2 - bounce, leanRad: Math.cos(t) * 0.07 };
    } else {
      const t = p * 6.8;
      bob = Math.sin(t * 2) * -1.8;
      transform = rc.reducedShake ? undefined : { leanRad: Math.sin(t) * 0.085, scaleY: 0.98 + Math.cos(t * 2) * 0.02 };
    }
  } else if (w.moving) {
    // Walking ALWAYS takes priority over lingering poses so server never slides across the floor!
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
      case 'pickup_food':
      case 'drop_dishes':
        animName = 'reach';
        transform = { scaleX: 1.02, scaleY: 0.97 };
        break;
      case 'perform_stage':
        animName = 'worried';
        transform = { leanRad: Math.sin(p * Math.PI * 5) * 0.1 };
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
  c.ellipse(0, -2, perf ? 28 : 24, perf ? 9 : 8, 0, 0, Math.PI * 2);
  c.fill();

  drawCharacterFrame(c, ch.id, animName, frameIdx, 0, bob, drawH, flipX, transform);

  if (perf) {
    drawStageProps(c, perf.act, perf.phaseElapsed, perf.visualPulse, perf.isHolding);
  } else if (w.cleaning) {
    const dir = w.taskTargetX < w.x - 4 ? -1 : 1;
    drawCleaningFx(c, ch.id, w.cleaning.animPhase, w.cleaning.active, dir);
  }

  if (!perf && !w.cheki && w.hands.length > 0 && animName !== 'walk_n') {
    const ox = animName === 'serve' ? 0 : w.dir.includes('E') ? 26 : w.dir.includes('W') ? -26 : 22;
    const oy = animName === 'serve' ? -56 : -62;
    drawHeldTray(c, w.hands, ox, oy, 0.96, bob, hideHandIndex);
  }

  if (!perf && w.taskTimer > 0 && w.taskDuration > 0) {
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

function drawChekiFlashAndPrints(c: CanvasRenderingContext2D, state: GameState, rc: RenderContextState): void {
  // 1. Localized radial shutter flash over tables that just snapped
  for (const tbl of state.tables) {
    if (tbl.chekiFlashTimer <= 0) continue;
    const t = Math.max(0, Math.min(1, tbl.chekiFlashTimer / 0.42));
    const maxAlpha = rc.reducedShake ? 0.30 : 0.65;
    const alpha = Math.pow(t, 1.4) * maxAlpha;
    const fx = tbl.x;
    const fy = tbl.y - 26;
    c.save();
    const grad = c.createRadialGradient(fx, fy, 8, fx, fy, 145);
    grad.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
    grad.addColorStop(0.55, `rgba(255, 244, 214, ${alpha * 0.65})`);
    grad.addColorStop(1, 'rgba(255, 244, 214, 0)');
    c.fillStyle = grad;
    c.beginPath();
    c.arc(fx, fy, 145, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }

  if (state.chekiPrints.length === 0) return;

  // 2. Developing instant Polaroid prints gliding to bottom-left dining dock (purely visual)
  const dockBaseX = state.layout.queueZone.x + state.layout.queueZone.w + 74;
  const dockBaseY = state.layout.floor.y + state.layout.floor.h - 84;

  state.chekiPrints.forEach((print, idx) => {
    const age = Math.max(0, print.maxLife - print.life);
    const glideU = Math.min(1, age / 0.45);
    const ease = 1 - Math.pow(1 - glideU, 3);
    const targetX = dockBaseX + idx * 14;
    const targetY = dockBaseY - idx * 8;
    const x = lerp(print.startX, targetX, ease);
    const y = lerp(print.startY, targetY, ease) - Math.sin(glideU * Math.PI) * 28;
    const scale = lerp(0.72, 1.0, ease);
    const alpha = print.life < 0.55 ? Math.max(0, print.life / 0.55) : 1;
    const developVeil = age < 0.95 ? (1 - age / 0.95) * 0.88 : 0;
    const meta = TABLE_COLOR_META[print.tableColor];

    c.save();
    c.globalAlpha = alpha;
    c.translate(x, y);
    c.rotate(print.tiltRad);
    c.scale(scale, scale);

    // Drop shadow
    c.fillStyle = 'rgba(28, 23, 25, 0.34)';
    drawRoundedRect(c, -55, -63, 116, 138, 8);
    c.fill();

    // Cream Polaroid stock
    c.fillStyle = '#FFFBF5';
    c.strokeStyle = '#1C1719';
    c.lineWidth = 2.8;
    drawRoundedRect(c, -58, -69, 116, 138, 8);
    c.fill();
    c.stroke();

    // Clipped 98x94 photo window
    c.save();
    c.beginPath();
    c.rect(-49, -59, 98, 94);
    c.clip();

    const bg = c.createLinearGradient(0, -59, 0, 35);
    bg.addColorStop(0, meta.light);
    bg.addColorStop(1, '#F3E1EC');
    c.fillStyle = bg;
    c.fillRect(-49, -59, 98, 94);

    // Subtle bokeh sparkles behind portrait
    drawStarShape(c, -34, -44, 5, 'rgba(246, 201, 91, 0.72)');
    drawStarShape(c, 36, -42, 4.5, 'rgba(234, 116, 132, 0.7)');
    drawHeartShape(c, 4, -47, 4.2, 'rgba(255, 255, 255, 0.75)');

    // Staff snapshot + exact party members for sizes 1..6
    const count = print.members.length;
    if (count === 1) {
      drawCharacterFrame(c, print.charId, 'cheki_snap', 0, -18, 36, 84, false);
      drawGuestAvatar(c, print.members[0], 22, 16, {
        mood: 'happy',
        facing: 'front',
        guestType: print.guestType,
        scale: 0.94,
        clock: rc.uiClock,
        isVip: print.isVip,
      });
    } else if (count === 2) {
      drawCharacterFrame(c, print.charId, 'cheki_snap', 0, -24, 36, 78, false);
      print.members.forEach((m, i) => {
        drawGuestAvatar(c, m, 11 + i * 24, 18, {
          mood: 'happy',
          facing: 'front',
          guestType: print.guestType,
          scale: 0.76,
          clock: rc.uiClock,
          isVip: Boolean(print.isVip && i === 0),
        });
      });
    } else if (count <= 4) {
      drawCharacterFrame(c, print.charId, 'cheki_snap', 0, -27, 36, 72, false);
      const positions =
        count === 3
          ? [
              { gx: 16, gy: -3 },
              { gx: 4, gy: 24 },
              { gx: 29, gy: 24 },
            ]
          : [
              { gx: 6, gy: -3 },
              { gx: 29, gy: -3 },
              { gx: 6, gy: 24 },
              { gx: 29, gy: 24 },
            ];
      print.members.forEach((m, i) => {
        const pos = positions[i] ?? positions[positions.length - 1];
        drawGuestAvatar(c, m, pos.gx, pos.gy, {
          mood: 'happy',
          facing: 'front',
          guestType: print.guestType,
          scale: 0.58,
          clock: rc.uiClock,
          isVip: Boolean(print.isVip && i === 0),
        });
      });
    } else {
      drawCharacterFrame(c, print.charId, 'cheki_snap', 0, -29, 36, 66, false);
      const backCount = Math.min(3, count);
      const frontCount = count - backCount;
      for (let i = 0; i < backCount; i++) {
        const gx = backCount === 1 ? 20 : 1 + (i * 36) / (backCount - 1);
        drawGuestAvatar(c, print.members[i], gx, -4, {
          mood: 'happy',
          facing: 'front',
          guestType: print.guestType,
          scale: 0.48,
          clock: rc.uiClock,
          isVip: Boolean(print.isVip && i === 0),
        });
      }
      for (let i = 0; i < frontCount; i++) {
        const gx = frontCount === 1 ? 20 : frontCount === 2 ? 7 + i * 24 : 0 + (i * 36) / (frontCount - 1);
        drawGuestAvatar(c, print.members[backCount + i], gx, 24, {
          mood: 'happy',
          facing: 'front',
          guestType: print.guestType,
          scale: 0.48,
          clock: rc.uiClock,
        });
      }
    }

    // Chemical instant-film developing veil fading clear over 0.95s
    if (developVeil > 0.01) {
      c.fillStyle = `rgba(218, 226, 212, ${developVeil})`;
      c.fillRect(-49, -59, 98, 94);
    }

    c.restore();

    // Inner hairline photo window frame
    c.strokeStyle = 'rgba(28, 23, 25, 0.25)';
    c.lineWidth = 1.4;
    c.strokeRect(-49, -59, 98, 94);

    // Handwritten caption on bottom Polaroid chin
    c.fillStyle = '#7A1F4B';
    c.font = '400 17px "Great Vibes", cursive';
    c.textAlign = 'center';
    c.fillText('M.M. café ♥', 0, 56);

    c.restore();
  });
}

function drawFirstTimeGuide(c: CanvasRenderingContext2D, state: GameState, rc: RenderContextState): void {
  if (
    state.level.id !== 1 ||
    state.phase !== 'playing' ||
    state.tablesidePrompt ||
    state.orderDialog ||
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

  if (!seenTips.check) {
    const t = state.tables.find((tb) => tb.state === 'ready_check');
    if (t) {
      drawGuideArrow(c, t.x, t.y - 122, rc.uiClock);
      return;
    }
  }

  if (!seenTips.holdClean) {
    const t = state.tables.find((tb) => tb.state === 'dirty');
    if (t) {
      const hasBar =
        t.cleanProgress > 0.001 ||
        (state.waitress.cleaning?.kind === 'table_dirty' && state.waitress.cleaning.targetId === t.id);
      drawGuideArrow(c, t.x, hasBar ? t.y - 138 : t.y - 102, rc.uiClock);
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
