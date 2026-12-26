import { MENU, RULES } from '../core/config.ts';
import type { DishId, GameState, ReadyDish } from '../core/types.ts';

let kitchenUid = 1;
export function nextKitchenId(): number {
  return kitchenUid++;
}

export function enqueueKitchenTicket(
  state: GameState,
  ticket: { tableId: number; itemId: DishId; isReorder: boolean },
): void {
  state.kitchenQueue.push(ticket);
  pumpKitchen(state);
}

/**
 * Fill free cook burners from waiting kitchenQueue.
 * Cooking runs up to `level.cooks` pans in parallel; pickup uses the realistic 2-Window Pass.
 */
export function pumpKitchen(state: GameState): void {
  const maxCooks = state.level.cooks;
  while (state.cookingOrders.length < maxCooks && state.kitchenQueue.length > 0) {
    const tk = state.kitchenQueue.shift()!;
    const dish = MENU[tk.itemId];
    const cookDuration = dish.cook * RULES.cookTimeScale;
    state.cookingOrders.push({
      id: nextKitchenId(),
      itemId: tk.itemId,
      tableId: tk.tableId,
      isReorder: tk.isReorder,
      cookDuration,
      cookTimer: cookDuration,
    });
  }
  fillPassWindows(state, false);
}

/**
 * Move any dishes sitting in `readyOverflow` into empty pass windows immediately.
 */
export function fillPassWindows(state: GameState, emitBell = true): void {
  for (const win of state.passWindows) {
    if (win.state === 'empty' && state.readyOverflow.length > 0) {
      const next = state.readyOverflow.shift()!;
      win.state = 'ready';
      win.dish = next;
      win.pulse = 0;
      win.slideIn = 1.0;
      if (emitBell) {
        state.events.push({ type: 'ready', x: state.layout.kitchen.windows[win.idx].x, y: state.layout.kitchen.windows[win.idx].y });
      }
    }
  }
}

export function placeFinishedDish(state: GameState, dish: ReadyDish): void {
  const emptyWin = state.passWindows.find((w) => w.state === 'empty');
  if (emptyWin) {
    emptyWin.state = 'ready';
    emptyWin.dish = dish;
    emptyWin.pulse = 0;
    emptyWin.slideIn = 1.0;
    const layoutWin = state.layout.kitchen.windows[emptyWin.idx];
    state.events.push({ type: 'ready', x: layoutWin.x, y: layoutWin.y });
    spawnPassBurst(state, layoutWin.x, layoutWin.y);
  } else {
    state.readyOverflow.push(dish);
    state.events.push({ type: 'ready', x: state.layout.kitchen.x + state.layout.kitchen.w / 2, y: state.layout.kitchen.y + 40 });
  }
}

function spawnPassBurst(state: GameState, x: number, y: number): void {
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    state.particles.push({
      x,
      y,
      vx: Math.cos(a) * 65,
      vy: Math.sin(a) * 45 - 18,
      size: 6,
      color: '#4F8A6E',
      kind: 'star',
      life: 0.55,
      maxLife: 0.55,
    });
  }
}

export function updateKitchen(state: GameState, dt: number): void {
  for (let i = state.cookingOrders.length - 1; i >= 0; i--) {
    const order = state.cookingOrders[i];
    order.cookTimer -= dt;
    if (order.cookTimer <= 0) {
      state.cookingOrders.splice(i, 1);
      placeFinishedDish(state, {
        id: order.id,
        itemId: order.itemId,
        tableId: order.tableId,
        isReorder: order.isReorder,
      });
    }
  }

  for (const win of state.passWindows) {
    if (win.state === 'ready') {
      win.pulse += dt * 5.2;
    }
    if (win.slideIn > 0) {
      win.slideIn = Math.max(0, win.slideIn - dt * 5.0);
    }
  }

  pumpKitchen(state);
}

/**
 * Remove all tickets/cooking/ready dishes belonging to a walked-out table and refill pass windows.
 */
export function purgeTableFromKitchen(state: GameState, tableId: number): void {
  state.kitchenQueue = state.kitchenQueue.filter((q) => q.tableId !== tableId);
  state.flyingTickets = state.flyingTickets.filter((ft) => ft.payload.tableId !== tableId);
  state.cookingOrders = state.cookingOrders.filter((co) => co.tableId !== tableId);
  state.readyOverflow = state.readyOverflow.filter((rd) => rd.tableId !== tableId);
  for (const win of state.passWindows) {
    if (win.dish && win.dish.tableId === tableId) {
      win.state = 'empty';
      win.dish = null;
      win.pulse = 0;
    }
  }
  fillPassWindows(state, false);
}
