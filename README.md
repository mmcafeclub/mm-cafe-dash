# MM Cafe Dash — Arcade Edition

**Play online:** https://mmcafeclub.github.io/mm-cafe-dash/

A fast-paced, 16:9 arcade cafe serving game starring **Hanna**, **Iris**, and **Wai** in MM Cafe's real uniforms—designed for desktop and mobile landscape play with zero reading required.

## Highlights
- **True 16:9 Responsive Arcade Stage (`1280 × 720`):** Scales cleanly edge-to-edge on desktop and mobile phones in landscape mode, with large thumb-friendly touch targets and a floating **SUPER** orb button.
- **Arcade Fighter-Select Roster & Hero Key Art:** Full-proportion anime hero key art renders and tight bust portraits for Hanna (`Assistant`), Iris (`School`), and Wai (`Maid`)—distinct from their 8-direction animated in-game chibi sprites.
- **5-Stage Campaign Progression (`STAGE 1` → `STAGE 5`):**
  - **Stage 1 (`FIRST SHIFT`):** 4 tables (two opposite-side 2-seaters + two 4-seaters), 3 mains, zero-text golden visual guide arrows for first-time players.
  - **Stage 2 (`SWEET TOOTH`):** 5 tables, introduces **Guest Reorders** (drinks & desserts) and Regulars with favorite dishes.
  - **Stage 3 (`LUNCH RUSH`):** All **6 tables**, fast high-tip Office Workers, and 11 dishes.
  - **Stage 4 (`CRITIC VISIT`):** All **6 tables**, 4-top Families, and VIP Food Critics (2× tips).
  - **Stage 5 (`GRAND FINALE`):** All **6 tables**, all 12 menu items, all 6 guest types, maximum rush pacing.
- **Arcade Game Feel:** `3-2-1-OPEN!` countdown, flying paper order tickets, flying gold coin arcs, live `★ / ★★ / ★★★` confetti thresholds, diagonal **SUPER Cut-In** hero flash (`Rush Hour`, `Sparkle Smile`, `Moe Moe Kyun!`), synthesized arcade SFX + upbeat cafe-pop BGM, celebratory Stage Clear screen, and Top 10 high-score board.
- **Clean Blank Floor Placeholder:** Interior cafe artwork can be dropped straight into `drawEnvironmentPlaceholder()` in `src/game.js` when ready.

## Hosting Publicly with a Global Top 10
1. Create a free **Supabase** project with a `leaderboard` table (`id`, `name`, `level_id`, `character_id`, `score`, `stars`, `served`, `max_chain`, `checksum`, `created_at`) and public `SELECT`/`INSERT` RLS policies.
2. Fill in `SUPABASE_CONFIG` in `src/leaderboard.js`.
3. Upload the `mm-cafe-dash` folder to **GitHub Pages**, **Netlify**, or **Vercel**.
