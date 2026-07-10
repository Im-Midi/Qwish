# Wild Capture Game Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the Wild Capture view into a self-contained mini game with a generated overworld map, field encounters, battle staging, capture effects, and persistent pet HP rules.

**Architecture:** Keep the current wild API contract and add a project-native map manifest plus front-end game shell. Server logic remains the source of truth for encounter, battle, capture, evolved-capture gates, pet HP, and answer-heal rules.

**Tech Stack:** Express, vanilla browser JavaScript, CSS, existing creature/item assets, image-generated 16-bit raster assets.

---

### Task 1: Backup Wild Capture Scope

**Files:**
- Copy: `public/app.js`
- Copy: `public/styles.css`
- Copy: `server/game-logic.mjs`
- Copy: `server/index.mjs`
- Copy: `test/game-logic.test.mjs`
- Copy: `test/core-gameplay-regression.test.mjs`

- [ ] Create `backups/wild-capture-20260602-<timestamp>/`.
- [ ] Copy the files above into that directory while preserving relative paths.
- [ ] Write `backup-manifest.json` containing copied paths and timestamp.

### Task 2: Generate Wild Map And Effects

**Files:**
- Create: `public/assets/wild/maps/starfall-reserve-map.png`
- Create: `public/assets/wild/fx/wild-fx-atlas.png`
- Create: `public/data/wild-map.json`

- [ ] Use `generate2dmap` with `tile_mode`, project-native JSON, 16-bit top-down RPG art.
- [ ] Generate a single map with grassland, coast, ruins, and cavern zones.
- [ ] Use `generate2dsprite` for compact FX: grass shake, rare glimmer, four card seals, hit spark, victory pulse, failed seal burst.
- [ ] Save prompt metadata next to each generated asset.
- [ ] Create zone metadata with walkable area, encounter hotspots, render labels, and terrain bonuses.

### Task 3: Server Rules

**Files:**
- Modify: `server/game-logic.mjs`
- Modify: `server/index.mjs`
- Test: `test/game-logic.test.mjs`
- Test: `test/core-gameplay-regression.test.mjs`

- [ ] Remove the 6-round wild battle cap. Wild battles continue until either side reaches 0 HP or a defensive safety cap is reached.
- [ ] Persist pet HP fields as `currentHp` and `maxHp`.
- [ ] Reject wild battle if selected pet has `currentHp <= 0`.
- [ ] On wild battle loss, set selected pet `currentHp = 0`.
- [ ] On wild battle win, persist remaining `playerHp`.
- [ ] Evolved targets can only be captured after battle win and only with `master-ball`.
- [ ] Master card is no longer guaranteed for evolved captures; chance is rare-tier capped.
- [ ] Correct answers heal the active pet by 1-10 percent of max HP.

### Task 4: Front-End Wild Game

**Files:**
- Modify: `public/app.js`
- Modify: `public/styles.css`

- [ ] Replace the region-card-first wild view with a game cockpit.
- [ ] Render generated map as the main play area.
- [ ] Add movement controls and clickable zone hotspots.
- [ ] Show current active pet HP, bag card counts, selected zone, encounter log, and expedition controls.
- [ ] Render encounter presentation on top of the map.
- [ ] Render battle as a staged mini scene using existing creature sprites and new FX classes.
- [ ] Disable battle button for fainted pets.
- [ ] Disable non-master cards for evolved post-win captures.

### Task 5: Verification

**Files:**
- Test: `test/game-logic.test.mjs`
- Test: `test/core-gameplay-regression.test.mjs`
- Test: `test/public-app-ui-snapshot.test.mjs`

- [ ] Run `node --test test/game-logic.test.mjs test/core-gameplay-regression.test.mjs`.
- [ ] Run `node --test test/public-app-ui-snapshot.test.mjs` if it does not require unavailable external services.
- [ ] Start the dev/server process on a free port.
- [ ] Inspect the Wild Capture page visually and verify map, encounter, battle, capture, and fainted-pet disabled states.
