/**
 * MM Cafe Dash — Top 10 Arcade Leaderboard & Campaign Progress Store
 * - Saves player's best stars per stage locally
 * - Top 10 Leaderboard defaults to localStorage, ready for Supabase global scores via SUPABASE_CONFIG
 */

const LB_KEY = 'mm_cafe_dash_arcade_top10_v3';
const PROG_KEY = 'mm_cafe_dash_progress_v3';

export const SUPABASE_CONFIG = {
  url: '',
  anonKey: '',
  table: 'leaderboard',
};

const SEEDED_ENTRIES = [
  { id: 's1', name: 'MINA', levelId: 5, characterId: 'iris', score: 5680, stars: 3, served: 28, maxChain: 5, createdAt: '2026-12-20T10:00:00Z' },
  { id: 's2', name: 'SORA', levelId: 4, characterId: 'hanna', score: 4420, stars: 3, served: 23, maxChain: 5, createdAt: '2026-12-20T11:30:00Z' },
  { id: 's3', name: 'RIN', levelId: 3, characterId: 'wai', score: 3460, stars: 3, served: 19, maxChain: 4, createdAt: '2026-12-20T13:15:00Z' },
  { id: 's4', name: 'HARU', levelId: 2, characterId: 'wai', score: 2490, stars: 3, served: 15, maxChain: 4, createdAt: '2026-12-20T14:20:00Z' },
  { id: 's5', name: 'KAITO', levelId: 1, characterId: 'iris', score: 1640, stars: 3, served: 12, maxChain: 3, createdAt: '2026-12-20T15:00:00Z' },
  { id: 's6', name: 'NORI', levelId: 1, characterId: 'hanna', score: 1180, stars: 2, served: 9, maxChain: 2, createdAt: '2026-12-20T16:45:00Z' },
];

export function loadProgress() {
  try {
    const raw = localStorage.getItem(PROG_KEY);
    if (!raw) return { stars: {}, bestScores: {} };
    const p = JSON.parse(raw);
    return {
      stars: p && typeof p.stars === 'object' ? p.stars : {},
      bestScores: p && typeof p.bestScores === 'object' ? p.bestScores : {},
    };
  } catch {
    return { stars: {}, bestScores: {} };
  }
}

export function saveLevelResult(levelId, stars, score) {
  const prog = loadProgress();
  const prevStars = prog.stars[levelId] || 0;
  const prevScore = prog.bestScores[levelId] || 0;
  const isNewRecord = score > prevScore && score > 0;
  prog.stars[levelId] = Math.max(prevStars, stars);
  prog.bestScores[levelId] = Math.max(prevScore, score);
  try {
    localStorage.setItem(PROG_KEY, JSON.stringify(prog));
  } catch {
    // Ignore storage restriction
  }
  return { prog, isNewRecord };
}

export function isOnlineEnabled() {
  return Boolean(SUPABASE_CONFIG.url && SUPABASE_CONFIG.anonKey);
}

function computeChecksum(entry) {
  const raw = `${entry.name}|${entry.levelId}|${entry.characterId}|${entry.score}|${entry.stars}|${entry.served}|${entry.maxChain}`;
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function loadLocalEntries() {
  try {
    const raw = localStorage.getItem(LB_KEY);
    if (!raw) {
      localStorage.setItem(LB_KEY, JSON.stringify(SEEDED_ENTRIES));
      return [...SEEDED_ENTRIES];
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [...SEEDED_ENTRIES];
  } catch {
    return [...SEEDED_ENTRIES];
  }
}

function saveLocalEntries(entries) {
  try {
    localStorage.setItem(LB_KEY, JSON.stringify(entries));
  } catch {
    // Ignore
  }
}

function sanitizeName(name) {
  const cleaned = String(name || '').replace(/[^\p{L}\p{N}\s._-]/gu, '').trim();
  return (cleaned || 'PLAYER').slice(0, 12).toUpperCase();
}

function sortAndLimit(entries, levelFilter = 'all') {
  const filtered = levelFilter !== 'all'
    ? entries.filter((e) => String(e.levelId) === String(levelFilter))
    : entries;
  return [...filtered]
    .sort((a, b) => (b.score - a.score) || (b.stars - a.stars) || String(a.createdAt).localeCompare(String(b.createdAt)))
    .slice(0, 10);
}

export async function fetchTop10(levelFilter = 'all') {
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
    const rows = await res.json();
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      levelId: r.level_id,
      characterId: r.character_id,
      score: r.score,
      stars: r.stars,
      served: r.served,
      maxChain: r.max_chain,
      createdAt: r.created_at,
    }));
  }
  return sortAndLimit(loadLocalEntries(), levelFilter);
}

export async function submitScore({ name, levelId, characterId, score, stars, served, maxChain }) {
  const record = {
    id: `run-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: sanitizeName(name),
    levelId: Number(levelId) || 1,
    characterId: characterId || 'hanna',
    score: Math.max(0, Math.round(Number(score) || 0)),
    stars: Math.max(0, Math.min(3, Math.round(Number(stars) || 0))),
    served: Math.max(0, Math.round(Number(served) || 0)),
    maxChain: Math.max(1, Math.min(5, Math.round(Number(maxChain) || 1))),
    createdAt: new Date().toISOString(),
  };
  record.checksum = computeChecksum(record);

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
        max_chain: record.maxChain,
        checksum: record.checksum,
      }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const inserted = await res.json();
    const row = Array.isArray(inserted) ? inserted[0] : inserted;
    const savedId = row?.id || record.id;
    const top = await fetchTop10('all');
    const rankIdx = top.findIndex((e) => e.id === savedId);
    return { entry: { ...record, id: savedId }, rank: rankIdx >= 0 ? rankIdx + 1 : null, entries: top };
  }

  const all = loadLocalEntries();
  all.push(record);
  const top = sortAndLimit(all, 'all');
  saveLocalEntries([...all].sort((a, b) => b.score - a.score).slice(0, 50));
  const rankIdx = top.findIndex((e) => e.id === record.id);
  return { entry: record, rank: rankIdx >= 0 ? rankIdx + 1 : null, entries: top };
}
