# M.M. Café Dash

A fast-paced, Western bistro & classy hospitality time-management arcade game starring **Hanna**, **Iris**, and **Wai** — built with **TypeScript + Vite + Canvas 2D + Vitest** and optimized for **16:9 mobile landscape** and **16:10 tablet landscape** play.

**Live site (`main`):** https://mmcafeclub.github.io/mm-cafe-dash/

## Highlights (v2 — `feat/complete-game`)
- **Animated Arcade Intro & Loading Sequence:** Persona-inspired crimson/gold slash, scrolling checkerboard marquee, 3-panel hero triptych, real asset preloader with progress bar, and `"TAP TO START"` prompt (plus instant Master Mute toggle).
- **Adaptive Landscape Viewport (Zero Letterboxing on 16:9 & 16:10):** Height stays fixed at `720` logical px while width adapts seamlessly across `1120..1560` logical px (16:10 tablet `1280×800`, 16:9 desktop, 19.5:9 mobile `844×390`). Includes safe-area inset handling for mobile notches and a fullscreen **Portrait Orientation Guard** that auto-pauses active shifts when rotated upright.
- **Realistic 2-Window Kitchen Pass:** Replaces the oversized 5-slot counter with two realistic service windows, a compact parallel-cook burner rail on the pass header, and automatic hot-holding overflow (`+N HOT READY`) that slides into windows on pickup.
- **10-Stage Campaign & 1-to-5 Star Rating (50 Stars):** Progresses from Stage 1 (`FIRST SHIFT`) to Stage 10 (`M.M. FULL HOUSE`), introducing a **17-item Western bistro menu**, **9 grounded guest archetypes** (including Families, Executives, Rush Regulars, Date Night Couples, 5–6p Celebration Groups at the **6-seat Grand Booth**, and VIP Food Critics), and scripted **Peak Hours**.
- **Detailed Diverse Customers:** 8 layered outfits (suits/ties, office blouses, summer/evening dresses, school uniforms, hoodies, smart casual, kids), 10 hairstyles, glasses, accessories, blinking eyes, eating/menu animations, and color-blind-friendly **Color-Match** shapes (diamond, club, star, leaf).
- **Western Bistro Signature Mechanic — `CHEF'S TOUCH`:** Serving Signature `★` dishes (Demi-Glace Omurice, Bistro Napolitan, Sizzling Hamburg, Ribeye Steak Frites, Berry House Parfait, Artisan Café Latte) triggers a snappy 2.4s 6-tap tableside finishing flourish in `0.25×` slow motion for bonus tips, restored hearts, and Fever charge.
- **Arcade Polish & Juice:** Global combo counter + decay bar (`1.0×` → `3.0×`), back-to-back delivery streaks (`DOUBLE SERVE!`, `TRIPLE SERVE!`), auto-trigger **Fever Time (`×2`)**, per-character Specials (`Express Service`, `Starlight Charm`, `Warm Hospitality`), smart **projected-hand** action queuing, orphan-food discard recovery, synthesized Web Audio SFX + dynamic bistro-pop BGM, reduced-shake toggle, and Top 10 leaderboard.

## Architecture
```text
src/
  core/       types.ts, config.ts (characters, 17-item menu, 9 guests, 10 levels), venue.ts, atlasManifest.ts
  sim/        pure deterministic simulation (state, actions, kitchen, combo, tableside, simulation, guestAppearance, rng)
  render/     offscreen-cached environment, 17 dish icons, diverse guest avatars, asset preloader, scene renderer
  ui/         adaptive viewport + safe-area probe
  audio/      Web Audio synthesizer (SFX + dynamic Fever BGM)
  services/   localStorage progress/settings (v3 -> v4 5-star migration) & Top 10 leaderboard
  styles/     tokens, intro, screens, hud, modals
tests/        Vitest unit tests + 10-level x 3-character headless bot balance sweep
public/assets WebP sprite atlases & hero/bust key art (PNG fallbacks included)
```

## Plugging In Real Restaurant Interior & Seat Layout
All dining room geometry and an optional background image hook live in [`src/core/venue.ts`](src/core/venue.ts). Once real MM Cafe photos and floorplan are ready:
1. Set `backdropImage` to point to the cafe floor image under `public/assets/venue/`.
2. Update the table coordinates, seat counts, and runner colors inside `computeVenueLayout()`.

## Development Commands
```bash
npm install      # install dependencies
npm run dev      # start local Vite dev server (append ?qa=1 for fast 28s QA shifts)
npm test         # run Vitest simulation unit tests & 10-level balance sweep
npm run build    # run strict TypeScript check (tsc --noEmit) + Vite production build into dist/
npm run preview  # preview production dist/ locally on port 4179
```

## Hosting Note
`.github/workflows/deploy-pages.yml` builds and deploys `dist/` to GitHub Pages whenever changes land on `main` (switch Pages source to **GitHub Actions** when merging `feat/complete-game` into `main`).

## Global Leaderboard (Optional Supabase)
To enable global Top 10 scores across players, fill in `SUPABASE_CONFIG` in `src/services/leaderboard.ts` (defaults cleanly to `localStorage` when blank).
