import type { CharacterId, LeaderboardEntry } from '../core/types.ts';

const LB_KEY = 'mm_cafe_dash_arcade_top10_v4';
const PLAYER_NAME_KEY = 'mm_cafe_dash_player_name_v1';

export const SUPABASE_CONFIG = {
  url: '',
  anonKey: '',
  table: 'leaderboard',
};

export const LB_MESSAGE_TYPES = {
  GET: 'mm-dash:lb-get',
  SUBMIT: 'mm-dash:lb-submit',
  RESULT: 'mm-dash:lb-result',
} as const;

const SEEDED_ENTRIES: LeaderboardEntry[] = [
  { id: 's1', name: 'CLAIRE', levelId: 5, characterId: 'iris', score: 7820, stars: 4, served: 31, maxCombo: 22, createdAt: '2026-12-20T10:00:00Z' },
  { id: 's2', name: 'MARCO', levelId: 4, characterId: 'hanna', score: 5640, stars: 4, served: 26, maxCombo: 18, createdAt: '2026-12-20T11:30:00Z' },
  { id: 's3', name: 'ELENA', levelId: 3, characterId: 'wai', score: 4250, stars: 4, served: 21, maxCombo: 15, createdAt: '2026-12-20T13:15:00Z' },
  { id: 's4', name: 'DAVID', levelId: 2, characterId: 'wai', score: 2980, stars: 3, served: 16, maxCombo: 12, createdAt: '2026-12-20T14:20:00Z' },
  { id: 's5', name: 'CHLOE', levelId: 1, characterId: 'iris', score: 1790, stars: 3, served: 12, maxCombo: 9, createdAt: '2026-12-20T15:00:00Z' },
  { id: 's6', name: 'LEO', levelId: 1, characterId: 'hanna', score: 1180, stars: 2, served: 9, maxCombo: 6, createdAt: '2026-12-20T16:45:00Z' },
];

export function isOnlineEnabled(): boolean {
  return Boolean(SUPABASE_CONFIG.url && SUPABASE_CONFIG.anonKey);
}

export function isParentBridgeEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  const p = new URLSearchParams(window.location.search);
  return p.get('embed') === '1' && window.parent !== window;
}

export function getLeaderboardMode(): 'global' | 'local' {
  return isParentBridgeEnabled() || isOnlineEnabled() ? 'global' : 'local';
}

export function loadSavedPlayerName(): string {
  try {
    return String(localStorage.getItem(PLAYER_NAME_KEY) || '').trim().slice(0, 12);
  } catch {
    return '';
  }
}

export function savePlayerName(name: string): void {
  try {
    const clean = sanitizeName(name);
    if (clean && clean !== 'GUEST') {
      localStorage.setItem(PLAYER_NAME_KEY, clean);
    }
  } catch {
    // Ignore storage access errors
  }
}

export function computeChecksum(entry: Pick<LeaderboardEntry, 'name' | 'levelId' | 'characterId' | 'score' | 'stars' | 'served' | 'maxCombo'>): string {
  const raw = `${entry.name}|${entry.levelId}|${entry.characterId}|${entry.score}|${entry.stars}|${entry.served}|${entry.maxCombo}`;
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function sanitizeName(name: string): string {
  const cleaned = String(name || '').replace(/[^\p{L}\p{N}\s._-]/gu, '').trim();
  return (cleaned || 'GUEST').slice(0, 12).toUpperCase();
}

interface PendingBridgeCall {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

const pendingCalls = new Map<string, PendingBridgeCall>();
let bridgeListenerInstalled = false;
let bridgeSeq = 1;

function ensureBridgeListener(): void {
  if (bridgeListenerInstalled || typeof window === 'undefined') return;
  bridgeListenerInstalled = true;
  window.addEventListener('message', (ev: MessageEvent) => {
    if (ev.source !== window.parent) return;
    const msg = ev.data as {
      type?: string;
      requestId?: string;
      ok?: boolean;
      data?: unknown;
      error?: string;
    } | null;
    if (!msg || typeof msg !== 'object' || msg.type !== LB_MESSAGE_TYPES.RESULT || !msg.requestId) return;
    const entry = pendingCalls.get(msg.requestId);
    if (!entry) return;
    clearTimeout(entry.timer);
    pendingCalls.delete(msg.requestId);
    if (msg.ok) {
      entry.resolve(msg.data);
    } else {
      entry.reject(new Error(String(msg.error || 'Leaderboard request failed')));
    }
  });
}

function requestParentLeaderboard<T>(
  type: typeof LB_MESSAGE_TYPES.GET | typeof LB_MESSAGE_TYPES.SUBMIT,
  payload: Record<string, unknown>,
  timeoutMs = 9000,
): Promise<T> {
  ensureBridgeListener();
  const requestId = `lb-${Date.now()}-${bridgeSeq++}`;
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      pendingCalls.delete(requestId);
      reject(new Error('Leaderboard timed out'));
    }, timeoutMs);
    pendingCalls.set(requestId, {
      resolve: (val) => resolve(val as T),
      reject,
      timer,
    });
    try {
      window.parent.postMessage({ type, requestId, payload }, '*');
    } catch (err) {
      clearTimeout(timer);
      pendingCalls.delete(requestId);
      reject(err instanceof Error ? err : new Error('Bridge postMessage failed'));
    }
  });
}

function mapServerEntry(r: Record<string, unknown>): LeaderboardEntry {
  return {
    id: String(r.id ?? ''),
    name: String(r.name ?? 'GUEST'),
    levelId: Number(r.levelId ?? r.level_id ?? 1),
    characterId: String(r.characterId ?? r.character_id ?? 'hanna') as CharacterId,
    score: Number(r.score ?? 0),
    stars: Number(r.stars ?? 0),
    served: Number(r.served ?? 0),
    maxCombo: Number(r.maxCombo ?? r.max_combo ?? r.max_chain ?? 0),
    createdAt: String(r.createdAt ?? r.submitted_at ?? r.created_at ?? ''),
  };
}

function loadLocalEntries(): LeaderboardEntry[] {
  try {
    const raw = localStorage.getItem(LB_KEY);
    if (!raw) {
      localStorage.setItem(LB_KEY, JSON.stringify(SEEDED_ENTRIES));
      return [...SEEDED_ENTRIES];
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LeaderboardEntry[]) : [...SEEDED_ENTRIES];
  } catch {
    return [...SEEDED_ENTRIES];
  }
}

function saveLocalEntries(entries: LeaderboardEntry[]): void {
  try {
    localStorage.setItem(LB_KEY, JSON.stringify(entries));
  } catch {
    // Ignore
  }
}

function sortAndLimit(entries: LeaderboardEntry[], levelFilter: string): LeaderboardEntry[] {
  const filtered = levelFilter !== 'all' ? entries.filter((e) => String(e.levelId) === String(levelFilter)) : entries;
  return [...filtered]
    .sort((a, b) => b.score - a.score || b.stars - a.stars || String(a.createdAt).localeCompare(String(b.createdAt)))
    .slice(0, 10);
}

export async function fetchTop10(levelFilter = 'all'): Promise<LeaderboardEntry[]> {
  if (isParentBridgeEnabled()) {
    const res = await requestParentLeaderboard<{ entries?: Array<Record<string, unknown>> } | Array<Record<string, unknown>>>(
      LB_MESSAGE_TYPES.GET,
      { levelFilter },
    );
    const rows = Array.isArray(res) ? res : Array.isArray(res?.entries) ? res.entries : [];
    return rows.map(mapServerEntry);
  }
  if (isOnlineEnabled()) {
    const base = SUPABASE_CONFIG.url.replace(/\/$/, '');
    const lvlParam = levelFilter !== 'all' ? `&level_id=eq.${encodeURIComponent(levelFilter)}` : '';
    const url = `${base}/rest/v1/${SUPABASE_CONFIG.table}?select=id,name,level_id,character_id,score,stars,served,max_chain,created_at${lvlParam}&order=score.desc,stars.desc&limit=10`;
    const res = await fetch(url, {
      headers: {
        apikey: SUPABASE_CONFIG.anonKey,
        Authorization: `Bearer ${SUPABASE_CONFIG.anonKey}`,
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const rows = (await res.json()) as Array<Record<string, unknown>>;
    return rows.map(mapServerEntry);
  }
  return sortAndLimit(loadLocalEntries(), levelFilter);
}

export async function submitScore(input: {
  name: string;
  levelId: number;
  characterId: CharacterId;
  score: number;
  stars: number;
  served: number;
  maxCombo: number;
}): Promise<{ entry: LeaderboardEntry; rank: number | null; entries: LeaderboardEntry[] }> {
  const cleanName = sanitizeName(input.name);
  savePlayerName(cleanName);
  const record: LeaderboardEntry = {
    id: `run-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    levelId: Math.max(1, Math.min(10, Number(input.levelId) || 1)),
    characterId: input.characterId,
    score: Math.max(0, Math.round(Number(input.score) || 0)),
    stars: Math.max(0, Math.min(5, Math.round(Number(input.stars) || 0))),
    served: Math.max(0, Math.round(Number(input.served) || 0)),
    maxCombo: Math.max(0, Math.round(Number(input.maxCombo) || 0)),
    createdAt: new Date().toISOString(),
  };
  record.checksum = computeChecksum(record);

  if (isParentBridgeEnabled()) {
    const res = await requestParentLeaderboard<{
      entry?: Record<string, unknown>;
      rank?: number | null;
      entries?: Array<Record<string, unknown>>;
    }>(LB_MESSAGE_TYPES.SUBMIT, {
      name: record.name,
      levelId: record.levelId,
      characterId: record.characterId,
      score: record.score,
      stars: record.stars,
      served: record.served,
      maxCombo: record.maxCombo,
      checksum: record.checksum,
    });
    const mappedEntries = Array.isArray(res?.entries) ? res.entries.map(mapServerEntry) : [];
    const mappedEntry = res?.entry ? mapServerEntry(res.entry) : record;
    const rank = typeof res?.rank === 'number' ? res.rank : null;
    return { entry: mappedEntry, rank, entries: mappedEntries };
  }

  if (isOnlineEnabled()) {
    const base = SUPABASE_CONFIG.url.replace(/\/$/, '');
    const res = await fetch(`${base}/rest/v1/${SUPABASE_CONFIG.table}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: SUPABASE_CONFIG.anonKey,
        Authorization: `Bearer ${SUPABASE_CONFIG.anonKey}`,
        Prefer: 'return=representation',
      },
      body: JSON.stringify({
        name: record.name,
        level_id: record.levelId,
        character_id: record.characterId,
        score: record.score,
        stars: record.stars,
        served: record.served,
        max_chain: record.maxCombo,
        checksum: record.checksum,
      }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const inserted = (await res.json()) as Array<{ id?: string }> | { id?: string };
    const row = Array.isArray(inserted) ? inserted[0] : inserted;
    const savedId = row?.id ?? record.id;
    const top = await fetchTop10('all');
    const rankIdx = top.findIndex((e) => e.id === savedId);
    return { entry: { ...record, id: savedId }, rank: rankIdx >= 0 ? rankIdx + 1 : null, entries: top };
  }

  const all = loadLocalEntries();
  all.push(record);
  const top = sortAndLimit(all, 'all');
  saveLocalEntries([...all].sort((a, b) => b.score - a.score).slice(0, 60));
  const rankIdx = top.findIndex((e) => e.id === record.id);
  return { entry: record, rank: rankIdx >= 0 ? rankIdx + 1 : null, entries: top };
}
