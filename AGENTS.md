# AGENTS.md — Navigation guide for Jet Lag: Vila Real

This file is for AI assistants. Read it before touching anything else.

---

## What this project is

A self-serve referee PWA for a walking-only Capture the Flag game played in Vila Real, Portugal, inspired by the YouTube show *Jet Lag: The Game*. 2–8 players split into two equal teams, each hiding a flag among decoy landmarks. Teams hunt each other's flag using intel cards, slow each other with curses, and physically tag raiders. The app is the referee: it enforces geofences, manages coins and timers, adjudicates flag photos, and runs the Tag button.

**No human GM. No native app. Just a Next.js PWA + Supabase.**

---

## Read these first (in order)

| File | What it is |
|---|---|
| `RULEBOOK.md` | Complete game rules — the source of truth for all business logic |
| `ARCHITECTURE.md` | Full technical spec: DB schema, API routes, realtime channels, key flows |
| `data/landmarks.json` | Seed landmark catalog (GPS coords, team pool, kind) |
| `data/challenges.json` | 15 challenges with coin rewards, proof requirements, and location refs |
| `data/curses.json` | 16 curses with enforcement category [A/B/C/L] and params |
| `data/intel.json` | 7 intel card types with costs and reveal descriptions (I9 Landmark Type and I2 East/West were removed — see RULEBOOK §11) |

---

## Project structure

```
/
├── AGENTS.md              ← you are here
├── RULEBOOK.md            ← game rules
├── PLAYER_GUIDE.md        ← printable one-page player reference
├── ARCHITECTURE.md        ← technical architecture and implementation backlog
├── package.json           ← Next.js 15, Supabase SSR, Leaflet, Zustand, Zod
│
├── app/
│   ├── layout.tsx         ← root layout, PWA manifest link, i18n provider
│   ├── globals.css        ← Tailwind base + map-label styles
│   ├── page.tsx           ← landing: create / join game
│   ├── game/
│   │   ├── new/page.tsx           ← create form
│   │   ├── join/page.tsx          ← join-by-code form
│   │   └── [code]/
│   │       ├── page.tsx           ← server-side snapshot fetch + phase router
│   │       ├── Lobby.tsx          ← client lobby view
│   │       ├── Setup.tsx          ← flag setup phase view
│   │       └── Live.tsx           ← live game view (map/actions/status tabs)
│   ├── observer/[code]/   ← redacted live spectator map, clock, scores, and event feed
│   └── api/games/
│       ├── route.ts                       ← POST  /api/games (create)
│       ├── by-code/[code]/route.ts        ← GET   /api/games/by-code/[code]
│       └── [id]/                          ← route handlers covering every phase and atomic game action:
│           ├── join, switch-team, ready, start, remove-player
│           ├── flag-setup, setup-state, harden-flag
│           ├── live-state, tag, attempt-flag, complete-run, two-stage respawn-clear
│           ├── buy-intel, buy-curse, expire/extend/complete-pilgrimage
│           ├── challenges, submit/accept/reject challenge, private curse-proof
│           └── camping, weather pause, time tick, results, end-by-timeout
│
├── lib/
│   ├── cn.ts              ← clsx + tailwind-merge helper
│   ├── codes.ts           ← game code generator (4 chars, no I/L/O/0/1)
│   ├── device.ts          ← localStorage device_id management
│   ├── api.ts             ← apiGet / apiPost fetch wrappers
│   ├── types.ts           ← shared DB and API contract types
│   ├── landmarks.ts       ← landmark seed lookup helpers
│   ├── supabase/
│   │   ├── client.ts      ← browser Supabase client
│   │   ├── server.ts      ← SSR server client (cookie stub — needs auth wiring later)
│   │   └── admin.ts       ← service-role client for server-side mutations
│   ├── hooks/             ← client hooks for GPS, realtime, actions, chat, curses, and recovery:
│   │   ├── useLobbyRealtime.ts          ← postgres_changes for lobby
│   │   ├── useLiveGameRealtime.ts       ← postgres_changes for live phase
│   │   ├── usePresence.ts               ← Realtime Presence for GPS
│   │   ├── useGPS.ts                    ← Geolocation API wrapper
│   │   ├── useTagButton.ts              ← Tag eligibility + cooldown
│   │   ├── useFlagAttemptButton.ts      ← Flag attempt eligibility
│   │   ├── useDiscoveredEnemyKinds.ts   ← derive enemy-kind reveals from events
│   │   ├── useCamping.ts                ← 50 m / 2 min camping detector
│   │   └── useCurseExpiryPoll.ts        ← 20 s poll → /expire-curses
│   ├── geo/
│   │   ├── haversine.ts   ← great-circle distance in metres
│   │   └── zones.ts       ← defense-zone proximity helper (200 m around own candidates)
│   ├── intel/
│   │   ├── narrowing.ts   ← compute ruled-out enemy refs from intel cards
│   │   └── overlays.ts    ← intel filter map overlays + out-of-bounds polygon
│   ├── i18n/
│   │   ├── context.tsx    ← React context + useT() hook (EN / PT-PT)
│   │   └── messages.ts    ← string catalog
│   └── results/
│       └── scoring.ts     ← end-game score / timeline derivation
│
├── components/
│   ├── ui/                ← Button, Input, LanguageSwitcher
│   ├── map/
│   │   └── GameMap.tsx    ← Leaflet map, dynamic-imported (no SSR)
│   └── game/              ← phase-specific action, status, chat, pause, and result components:
│       ├── TagButton, FlagAttemptButton, HardenFlagButton
│       ├── IntelPurchasePanel, IntelCardDisplay
│       ├── CursePurchasePanel, ActiveCursesBanner, CurseHistoryList
│       ├── ChallengesPanel, ChallengeHistoryList
│       ├── RespawnBanner, FlagCarrierBanner, FlagFoundBanner
│       └── GameOverOverlay
│
├── store/
│   └── gameStore.ts       ← Zustand store for game/teams/players/me
│
├── data/                  ← static seed JSON (see above)
│
└── supabase/migrations/   ← append-only migrations from 0001 through the current release:
    ├── 0001–0010                 ← base schema, events, realtime, RLS, flag photos, placed curses
    ├── 0011–0014                 ← push, challenge proof/review, private I7 surroundings photo
    ├── 0015–0024                 ← atomic economy/adjudication/phase/curse/challenge functions
    ├── 0025–0035                 ← pause/respawn, private proofs, authoritative locks, camping, bulk tag
    ├── 0036–0058                 ← later balance, curse, timeout, respawn, and tag fixes
    └── 0059                      ← decoy coin fine (may create team debt; intel kept)
```

> ⚠️ Apply **every** checked-in migration locally and on hosted Supabase. Missing later migrations breaks private photo proof, atomic actions, weather pause, or two-stage respawn.

---

## Domain concepts (from RULEBOOK.md)

| Term | Meaning |
|---|---|
| **Home base** | Each team's anchor landmark: West = Miradouro da Vila Velha, East = Biblioteca Municipal |
| **Candidate landmark** | One of 5 landmarks a team selects; holds their real flag, decoys, or nothing |
| **Flag carrier** | Player who photographed the real flag; must reach home base geofence to win |
| **Raider** | Player physically outside their own defense zone |
| **Defender** | Player physically inside their own defense zone (within 200 m of any own candidate) |
| **Defense zone** | 200 m radius around each own candidate landmark; union defines where you can tag |
| **Tag** | Defender within 5 m of a raider AND inside own defense zone → raiding team pays up to 40 coins per Tag action (zero if already in debt); tagged raiders reach their assigned nearest neutral, then leave its 45 m radius |
| **Intel card** | Purchased clue about enemy flag location; max 4 per team per game |
| **Curse** | Purchased handicap applied to enemy team; 3 tiers (minor/medium/major) rolled with dice |
| **Enforcement tier** | [A] GPS-verified, [B] photo-verified, [C] honor system, [L] ledger-only |
| **Challenge** | Location-based task that earns coins; 3 active at a time, refreshed on completion |
| **Decoy** | Fake marker at a candidate landmark; photographing it fines the raiding team 50 coins even into a negative balance, without removing intel |
| **Harden** | Team spends 150 coins to make their own flag challenge harder; once per game |
| **Camping rule** | Defenders cannot stay within 50 m of own candidate landmarks for > 2 min |

---

## Tech stack

| Layer | Choice | Notes |
|---|---|---|
| Framework | Next.js 15 (App Router, TypeScript) | Server Components default; client components only where needed |
| Styling | Tailwind v3 + clsx/tailwind-merge | Dark theme (`neutral-950` background) |
| State | Zustand v5 | `store/gameStore.ts` — single store, client-side only |
| DB / Auth | Supabase (Postgres + anon auth) | Anonymous sign-in, no passwords |
| Realtime | Supabase Realtime | Presence for GPS, postgres_changes for events |
| Storage | Supabase Storage | Photo uploads (flag attempts, challenge proofs, curse proofs) |
| Maps | Leaflet + react-leaflet + MapLibre | Dynamic import (no SSR). Basemap: locally hosted **OpenFreeMap Liberty** style document with OpenFreeMap vector tiles through the Leaflet adapter. Remember: import both Leaflet and MapLibre CSS. |
| Validation | Zod | All API route inputs |
| Geo math | Custom (`lib/geo/`) | haversine, midline half detection, geofence radius |
| i18n | Custom React context (`lib/i18n/`) | EN + PT-PT (Portugal). `useT()` hook. Toggle in lobby and live header. |
| Deploy | Vercel | Free tier sufficient |
| DB jobs | pg_cron (Supabase) | Curse expiry every 30 s — currently replaced by client poll, see backlog item 12 |

---

## Key architectural decisions

1. **Events table is append-only** — guarded by a Postgres trigger. Do not try to UPDATE or DELETE events. All state is derived from events.
2. **`teams.coins` is a materialized counter** — updated in the same transaction as the event insert. Don't recount from events every request.
3. **GPS positions are ephemeral** — stored only in Supabase Realtime Presence, never in the DB. Presence state is the input to Tag button logic.
4. **Tag has a GPS tolerance** — clients use 5 m for display; server validates at 10 m to account for GPS drift in narrow streets.
5. **Flag kind is hidden by RLS** — the enemy team cannot read `landmarks.kind`. Server reads with service role key when adjudicating a flag attempt.
6. **Captain role is removed** — every player buys intel and casts curses. The `players.role` column in migration 0001 still contains `captain` — fix in 0002.
7. **No separate backend** — everything is Next.js API routes + Supabase. No separate Node server, no WebSocket server.
8. **Durable gameplay state is never derived solely from the 50-event `recent_events` window** — state that must survive reconnects (e.g. unresolved challenge reviews and team `flag_attempt` discoveries) is backfilled explicitly in `/live-state` and added to `useLiveGameRealtime`'s `history` set so recovered rows never replay notifications.

---

## Current state (as of this writing)

### Done
- Game rules fully documented (`RULEBOOK.md`, `PLAYER_GUIDE.md`)
- Architecture fully documented (`ARCHITECTURE.md`)
- Database migrations from `0001` through the current release (base tables, append-only events, storage buckets, private proof metadata, durable curse/respawn state, and atomic Postgres functions)
- Static seed data (`data/`)
- Next.js scaffold (config, Tailwind, Supabase clients, PWA manifest)
- **Full game flow** — lobby → setup → live → results (see backlog steps 1–11 below)
- **i18n** — EN + PT-PT via `lib/i18n/`, language toggle in lobby and live header (commit `4fe06f2`)
- **Map polish** — OpenFreeMap Liberty vector basemap, tooltips on click only, legend at `top-24 left-3` to clear the GPS toggle and bottom action stack
- Live game view tabs: map / actions / status
- **Post-playtest fixes & mechanics (2026-05-31)** — see git history; PLAYTEST_TRIAGE.md was the working doc (deleted on completion):
  - Bug fixes: `useLiveGameRealtime` now subscribes to `teams`+`players` (respawn/coins/flag-carrier propagate); flag-attempt geofence drift buffer (28 m; 12 m hardened); replaced PWA-unreliable `window.confirm`/`prompt` with inline UI across Tag/Attempt/Challenge/Curse/Harden/Intel.
  - Curse enforcement: `lib/hooks/useCurseEnforcement.ts` — Full Stop action-lock, check-in/photo prompts, [A] movement readouts.
  - Flag attempt → structured mini-challenge (`data/flag-attempt-challenges.json`, real photo upload to the `flag-attempts` bucket) + 30-min protection window + 15-min per-landmark lockout. Hardening = tighter GPS radius (no info leak).
  - Discovery notifications: `useGameToasts` + `ToastLayer` (two-stage attempt toasts + enemy-proximity ping); new `flag_attempt_started` event + `/attempt-start` route.
  - Placed curses (3rd category): `placed_curses` hidden table, `/place-curse` + `/trigger-placed-curse` routes, `data/placed-curses.json`, `PlacedCursePanel` (setup + live), `usePlacedCurseTrigger`.
  - Map redesign: Mateus removed, East home → Biblioteca Municipal, out-of-bounds disk recentred on the avenue (1.5 km), `SetupMap` planning view, intel I9 removed + decoy-reveal repriced to 100, "Rejoin last game" button.

### Implementation backlog (ordered)
See `ARCHITECTURE.md §9` for the full ordered backlog. Headline:
1. ~~Migration 0002~~ ✅
2. ~~Create / join game flow~~ ✅
3. ~~Flag setup UI~~ ✅
4. ~~Live game view shell + realtime wiring~~ ✅
5. ~~Tag button + respawn~~ ✅
6. ~~Flag attempt route + win + harden~~ ✅
7. ~~Intel purchase (9 types) + map narrowing + overlays~~ ✅
8. ~~Curse buy + expiry + active-curse banner~~ ✅
9. ~~Challenges + first-blood bonus~~ ✅
10. ~~Results / timeline / end-by-timeout~~ ✅
11. ~~RLS policies (baseline — see security posture above)~~ ✅
12. pg_cron curse expiry — **not blocking**, we replaced it with a 20-s client-poll on `/expire-curses` (lib/hooks/useCurseExpiryPoll.ts). Migrate to pg_cron in production for resilience when clients are offline.

### Known caveats
- Writes to `/hooks/` at repo root get silently nuked by something in the environment. Use `lib/hooks/` instead — confirmed to persist.
- `app/observer/[code]/` is the public, redacted spectator view; keep private cards,
  curse proofs, flag kinds, and hardening details out of its API response.
- React StrictMode is enabled and works with `react-leaflet@5`. If you ever downgrade leaflet, you'll re-hit the "Map container is already initialized" StrictMode double-mount bug.

### Security posture (baseline from migration 0008, extended by later migrations)

**Locked down (v1):**
- RLS is **enabled** on every client-facing table, including later proof/state tables.
- Anon-key clients cannot INSERT/UPDATE/DELETE any row. INSERT returns a 401 with an `42501` RLS violation; UPDATE/DELETE silently no-op (PostgREST returns 204).
- All server mutations go through API routes using `lib/supabase/admin.ts` (service-role key), which bypasses RLS.

**Still open (v1.1 hardening checklist):**
- Anon-key clients can still **SELECT** any row — needed so Realtime postgres_changes broadcasts keep flowing. This means a malicious client could read:
  - `landmarks.kind` / `hardened` of the enemy team (the live-state API hides them server-side, but a direct REST GET on `/rest/v1/landmarks` bypasses that)
  - `cards.payload` containing intel answers
  - `events.payload` containing flag-attempt results, curse params, intel refs, etc.
- For a friend-game this is acceptable. To close the gap:
  1. Enable Supabase anonymous auth and call `supabase.auth.signInAnonymously()` on join, then store the resulting `auth.users.id` on `players`.
  2. Rewrite the SELECT policies to scope by team-membership: e.g. `cards.team_id IN (select team_id from players where auth_user_id = auth.uid())`.
  3. For `events.payload` redaction, switch the client realtime subscription from `postgres_changes` to a **Supabase Broadcast** channel (server emits curated payloads per-team).

---

## Conventions

- Server Components by default; add `'use client'` only where GPS, Zustand, or event listeners are needed.
- No `any` types.
- API routes: validate with Zod, return `{ error: string }` with appropriate HTTP status on failure.
- All coin mutations: write event first, then update `teams.coins` in same transaction.
- Landmark refs: string IDs from `data/landmarks.json` (e.g. `"landmark.se-catedral"`).
- Challenge/curse/intel refs: string IDs from respective JSON files.
- Distances always in metres.
- Timestamps always `timestamptz` / JS `Date.now()` (ms since epoch) in presence payloads.
- **Git commits (this repo only):** Use your **personal** GitHub identity on every commit (author/committer aligned with `ZePinto99/jet-lag-vila-real`). Do **not** create commits with a Sportsbet GitHub user or `@sportsbet.com.au` email. Before `git commit`, read `user.name` and `user.email` with `git config --get` (never change git config); if either looks corporate or Sportsbet, stop and ask the user to fix local or repo-scoped identity, then retry.
- Live action feedback & live regions: keep `role="status"` / `aria-live="polite"` regions (and controls that display in-flight adjudication results such as `TagButton` and `FlagAttemptButton`) mounted and toggle visibility via props or `sr-only`, never by unmounting on eligibility loss or mounting an already-populated live region.

---

## Files NOT to touch without reading first

- `supabase/migrations/0001_init.sql` — only append new migrations, never edit this one.
- `data/*.json` — seed data, consumed by both API routes and client. Changing IDs is a breaking change.
- `RULEBOOK.md` §15 — all open questions are resolved; changes need discussion with the user.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
