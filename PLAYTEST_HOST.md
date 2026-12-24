# Hosting a small playtest — Jet Lag: Vila Real

Use this checklist when running a **2–8 player** walking session in Vila Real. The app is the referee; you only need phones and a shared hosted deployment (or local Wi‑Fi if everyone can reach your machine).

## One week before

- [ ] Confirm **every checked-in migration** is applied on hosted Supabase (`supabase db push`).
- [ ] Smoke-test production (or staging): create game → join from a second phone → reach **lobby**.
- [ ] Walk the **assembly area** (Largo do Pelourinho / Sé corridor) and note battery drains; plan a mid-game café pause if needed.
- [ ] Skim `RULEBOOK.md` for anything you might need to explain by voice (weather pause, challenge photo review).

## One hour before

- [ ] **Equal teams:** 1–4 players per side before **Start** (lobby blocks unequal counts).
- [ ] Every player opens **How to play** (`/guide`) at least through **60 seconds**, **Roles**, and **Common mistakes**.
- [ ] **Location:** allow “While Using the App” (or “Always” on Android). Denied GPS disables Tag, flag attempts, and challenges.
- [ ] **Brightness / battery:** full brightness for map + GPS; power banks recommended for 3 h.
- [ ] Optional: **Add to Home Screen** (PWA) so the app is one tap away and less likely to reload mid-defend.
- [ ] Host copies **Join link** from the lobby (code pre-filled). Share **Observer link** with anyone not playing (resting player, friend on a bench).

## In the lobby

1. Host creates the game; others join with the link or 4-letter code.
2. Pick sides; use **Switch team** only while **Not ready**.
3. Everyone taps **Ready**; host taps **Start** when teams are balanced.
4. **Setup (~10 min):** each team chooses 5 landmarks and secret roles (1 real, 2 decoy, 2 empty) plus surroundings photo for intel I7. Do this at or near your home bases.

## During play — host responsibilities

| Situation | What to do |
|-----------|------------|
| Challenge photo submitted | Other team has **120 s** to accept/reject in the app; silence auto-accepts. Nudge them if they are walking. |
| Someone stuck respawning | They must reach the assigned **neutral**, then leave **45 m** and confirm. After **10 min**, host can **Release** a stuck player from the live screen. |
| Weather | Any player can propose pause; opposing team must accept within the window in the app. |
| Arguments about GPS | Server uses **10 m** tolerance on Tag; clients show **5 m**. Defender must be in own **200 m** zone; raider on your pin within **50 m** still counts as raider even if zones overlap. |
| Game over | Win = photo real flag + carrier reaches **own** home base. Clock end = points per `PLAYER_GUIDE.md`. |

## After the session

- Note confusing moments (which screen, which rule) for the issue list.
- Re-run `npm test` / sim scenarios only if you changed rules or landmarks.

## Known limits (friend-game beta)

- A technical user could read some hidden rows via Supabase anon SELECT; do not treat flag positions as nation-state secrets.
- Push notifications are optional and may be unset (`NEXT_PUBLIC_VAPID_PUBLIC_KEY`).
- **Field-only:** steep streets, multipath GPS, and “did I notice the toast in sunlight?” — sims cannot replace walking this once.

**Engine confidence:** `SIM_EVALUATION.md` — rules, coins, concurrency, and intel truth are heavily scenario-tested. This playtest validates **fun, legibility, and phones outdoors**, not correctness of the ledger.