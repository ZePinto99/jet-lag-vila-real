# Jet Lag: Vila Real — Rulebook v0.1

A walking-only Capture the Flag game inspired by Jet Lag: The Game, set in Vila Real, Portugal. Players hunt for an enemy flag hidden among decoy landmarks while managing coins, curses, and intel through a self-serve referee app.

> **Status:** Beta — ready for small-group playtests in Vila Real. Numbers may still be tuned from field feedback; engine rules are scenario-tested (`SIM_EVALUATION.md`).
> **Local verification needed:** landmark names, walking times, and challenge details rely on general Vila Real knowledge and should be confirmed on the ground before play.

---

## 1. Overview

- **Format:** Two teams. Each team hides a flag in their own territory among a set of candidate landmarks. The first team to photograph the enemy flag and return to their own home base wins.
- **Players:** 2–8, split into two equal teams.
- **Duration:** ~4 hours total. 30 min setup, 3 hr play, 30 min wrap.
- **Movement:** Walking only. No buses, scooters, taxis, lifts.
- **Referee:** A web app. No human GM required.

---

## 2. Players and teams

- 2 teams of 1–4 players each. No captain role — every player can buy intel and cast curses in the app at any time.
- One phone per team minimum, ideally one per player. Players install the PWA before the game.

---

## 3. Map and landmarks

### 3.1 Boundaries

Play area is the **compact core of Vila Real**, anchored on Avenida Carvalho Araújo. The UTAD campus and Mateus side are not used for home bases, flag candidates, or challenges. The out-of-bounds polygon is a ~1.5 km disk centred on the avenue (`PLAY_AREA_CENTRE` / `PLAY_AREA_RADIUS_M` in `lib/geo/playArea.ts`). The app warns you when you come within 150 m of the edge and again once you are outside it — a warning only, never a penalty.

### 3.2 Home bases

- **Team West:** Miradouro da Vila Velha
- **Team East:** Biblioteca Municipal Dr. Júlio Teixeira

These are the two anchor points of the game (~680 m apart in a straight line). Each team picks 5 candidate landmarks from their **team pool** (§3.3) — the pools mostly reflect proximity to the home base, though Vila Real's compact geography means some city-centre landmarks could plausibly belong to either team. Tag eligibility is governed by **defense zones** around each candidate (§6), not by an east/west territorial line.

### 3.3 Landmark pool

Each team picks **5 candidate landmarks** from their territory's pool at game start. Of those 5: **1 holds the real flag**, **2 hold decoys**, **2 are empty**. The app records the assignments secretly.

#### Team West candidate pool (Vila Velha side)

Seven choices spanning the west, river, and central corridors. The farthest option is ~1.09 km from the Vila Velha home base:

1. Miradouro da Vila Velha *(home base; SW)*
2. Miradouro da Meia Laranja
3. Estação Ferroviária de Vila Real (train station)
4. Câmara Municipal de Vila Real *(centre-west)*
5. Parque Florestal de Vila Real
6. Mercado Municipal
7. Ponte Metálica do Corgo

#### Team East candidate pool (city-centre / São Pedro side)

Seven choices with a comparable home-base radius and defense-zone overlap to Team West:

1. Biblioteca Municipal Dr. Júlio Teixeira *(home base; SW)*
2. Capela de São Lázaro *(centre-east)*
3. Igreja de São Pedro *(N)*
4. Jardim da Carreira *(NE)*
5. Escola Secundária de São Pedro *(E)*
6. Sé Catedral de Vila Real *(centre)*
7. Nosso Shopping *(E)*

#### Neutral / shared landmarks

Used for tag respawns and challenge sites:

- Avenida Carvalho Araújo (midpoint)
- Teatro de Vila Real
- Estação Rodoviária
- Homenagem à Chegada do 1.º Comboio a Vila Real *(field-verify the exact accessible marker)*
- Igreja dos Clérigos (Capela Nova), Casa de Diogo Cão, Largo do Pelourinho *(formerly East candidates; demoted to neutral when the central cluster was broken up)*

#### Retired candidate landmarks

Kept in the seed catalog for historical-game compatibility, but excluded from new setup, active challenges, tag respawns, and Pilgrimage targets:

- UTAD Main Library
- UTAD Jardim Botânico
- UTAD Geosciences Museum
- Igreja da Conceição
- Largo do Pioledo

The three UTAD locations were removed when the West home base moved into Vila Velha. Igreja da Conceição remains outside the compact walking budget. Pioledo was removed from the East pool because its 200 m defense zone heavily duplicated the São Pedro/Jardim/Escola cluster.

> **TODO:** verify each landmark exists, is publicly accessible, and is open during the play window. Add precise GPS coordinates in the app config.

### 3.4 Walking budget reality check

From the city centre, approximate one-way walking times. Measured from the Sé; the §4.1 assembly point (Largo do Pelourinho) is 61 m away, so every figure below holds for either:

| Landmark | Time |
|---|---|
| Pelourinho, Capela Nova | <5 min |
| Forum, Mercado, train station | 5–15 min |
| Vila Velha (West home) | ~10 min |
| Jardim da Carreira / São Pedro (N) | ~5–10 min |
| Biblioteca Municipal (East home) | ~10–12 min (805 m) |

Vila Velha ↔ Biblioteca (the two home bases) is ~680 m in a straight line and roughly a 9–12 min walk. Straight-line figures are lower bounds: Vila Real is a ridge-and-valley town, so the walked route is reliably longer than the map distance. Plan curses and intel costs accordingly.

---

## 4. Game phases

### 4.1 Setup (30 min)

1. Players assemble at **Largo do Pelourinho** — the city-centre neutral landmark, 61 m from the Sé.

> ℹ️ **Why Pelourinho and not the Sé.** Earlier editions assembled at the Sé Catedral, but §3.3 lists the Sé in the **East candidate pool** (`data/landmarks.json` confirms `team_pool: "east"`), so East could hide its real flag exactly where both teams spent 30 minutes standing — and the Sé has a purpose-written flag mini-challenge a West player could answer in advance. Largo do Pelourinho is `team_pool: "neutral"`, so it can never hold a flag, and at 61 m away the walk and the meeting spot are unchanged in practice. Neither team's hiding options are affected.
2. Teams form, app accounts are created, and players join the game. The creator is the lobby host; there is no gameplay captain role.
3. Teams walk to their home bases. Timer does not start yet.
4. At home base, the team collectively selects 5 candidate landmarks and secretly assigns: 1 real flag, 2 decoys, 2 empty. Any team member can do this in the app.
5. Each team physically places a printed marker (provided) at the real flag and decoy locations. Empty landmarks get nothing.
6. Both teams confirm "ready" in the app. Game timer starts.

### 4.2 Play (3 hours)

Open play. Teams freely move, raid, defend, complete challenges, buy intel, cast curses. See sections 5–8.

### 4.3 Endgame trigger

Game ends when **either**:
- A team's raider photographs the enemy real flag (validated on the spot) and subsequently crosses their own home base geofence (winner declared by app), **or**
- The 3-hour timer expires (see tiebreaker, §13).

### 4.4 Wrap (30 min)

Teams return to Largo do Pelourinho (the same neutral assembly point as §4.1). App shows full event log, winner, and stats.

---

## 5. Flag mechanics

### 5.1 Markers

Each team prints 3 numbered markers before the game:

- **Marker R** (real flag)
- **Marker D1, D2** (decoys)

All three markers look identical from the outside (same envelope or printed sheet). The difference is only visible when the raider opens / scans / photographs the assigned detail (see §5.3).

### 5.2 Attempting a flag (structured mini-challenge)

No flag attempts are allowed in the **first 30 minutes** (the protection window, server-derived from `started_at`); candidates render locked with a countdown until then. After that, when a raider reaches a candidate landmark:

1. They tap "Attempt flag" (geofence-checked; the server accepts up to ~28 m to absorb GPS drift, ~12 m for a **hardened** landmark — see §5.3). Opening the panel uses a fresh fix within 28 m and fires a `flag_attempt_started` toast to the defending team and the attacker's team-mates. Feints are allowed, but signals have a 15 s team-wide and 60 s team/landmark cooldown.
2. The app reveals a **landmark-specific mini-challenge** (a playful, on-theme task + an optional question), authored per real-flag-eligible candidate in `data/flag-attempt-challenges.json`.
3. The raider takes a **photo (uploaded to Supabase Storage)**, optionally types the answer, and submits.
4. The server validates **GPS proximity + that a photo was submitted**, then resolves by the landmark's hidden kind. The photo is stored for the opposing team to eyeball/dispute; the answer is flavour, not a hard gate. (No EXIF/hash auto-validation — humans eyeball.)
5. Result:
   - **Real flag:** raider becomes flag carrier; must return to home base to win.
   - **Decoy:** the raiding team pays a **50-coin fine**, even if this takes its shared balance below zero; it keeps all intel cards. The team is **locked out of that landmark for 15 min**; the raider must return to a neutral landmark before raiding again.
   - **Empty:** no marker; team is **locked out of that landmark for 15 min**, no other penalty.

### 5.3 Challenge content & hardening

Each candidate's mini-challenge is a Vila Real–specific photo task (see `data/flag-attempt-challenges.json`, PT-PT + EN). The challenge text is **public** — shown to any raider who attempts.

Defenders can spend **150 coins** to **harden** their own flag once per game. Hardening is implemented as a **tighter attempt geofence** (~12 m instead of ~28 m), *not* a visible change to the challenge text — otherwise a raider seeing a different/harder task would learn which enemy candidate is the real flag (only the real flag can be hardened). Cannot be hardened twice.

Hardening is available **from the moment your team has placed its flags** — during the setup phase as well as live play — so you can harden the flag you are deciding where to hide. Nobody starts with enough coins for it (teams start with 100), so in practice it is still something you buy once income arrives.

---

## 6. Tag rules

Vila Real's compact ridge-and-valley geography makes a strict east/west midline misleading. Instead, defending territory follows your **flag candidates**:

- A team's **defense zone** is the union of **200 m circles** around each of the team's 5 candidate landmarks.
- A **defender** is any player currently inside their own defense zone.
- A **raider** is any player currently outside their own defense zone. An enemy within **50 m of one of your candidates** also counts as a raider for your team, even if overlapping 200 m zones place them inside their own union; attackers cannot gain immunity while standing on your objective.
- **Enemy radar:** when an opponent's reported GPS position is inside one of your team's 200 m defense circles, everyone on your team can see a blip at that position on their map, even if they are elsewhere. During live play, the blip appears for **5 seconds**, disappears for **15 seconds**, then repeats while the opponent remains in the zone. All phones share the same cycle, so entering a zone does not trigger an immediate ping: after a fresh position arrives, the next blip may be up to 15 seconds away, with GPS and network delay on top. The radar needs a fresh GPS position and an online app on both sides. A blip alone does not mean the opponent is eligible for a Tag.
- When a defender comes within **5 m** of any enemy raider, a **Tag button activates automatically** in the app. Tapping it tags **every adversary currently within that 5 m radius** simultaneously — a single tap catches an entire raiding party if they're bunched together. The app enables the button only when GPS confirms (a) the defender is inside their own defense zone and (b) the proximity threshold is met. The tag is recorded server-side against both players' coordinates at that timestamp.
- **Camping rule:** defenders cannot stand within 50 m of any of their own candidate landmarks for more than 2 consecutive minutes. The app warns at 90 s and disables the Tag button at 120 s. They must leave the radius for at least 60 s to reset. (The 50 m no-stand zone sits inside the 200 m defense zone — you can patrol the donut between them freely.) Both the 90 s warning and the 120 s lock are counted by the server, so they survive a reload — but the timer only advances while the app is sending your position, and the warning can only be *shown* to an app that is open. Keep it open while you defend: if you close it, the warning is the part you lose, and the lock is still waiting when you come back.
- A Tag action:
  - Fines the raiding team **40 coins in total**, whether it catches one raider or a whole bunched party. The fine is clamped at their nonnegative balance, so a team with zero coins or debt pays nothing — the walk and any dropped flag are still real costs.
- Each tagged raider:
  - Is assigned the nearest **neutral landmark** from the verified tag position
  - Must confirm arrival at that exact geofence, then walk at least **45 m away** before respawn clears; they remain immune and action-locked during both stages
  - Cannot be tagged again until they leave the neutral landmark
  - **Cannot be stuck there forever.** If GPS will not confirm arrival, the respawn clears automatically after **10 minutes**. The lobby host can also release a player immediately from the app — but **only someone on the opposing team, never themselves or a teammate.** 10 minutes is longer than any real walk to a neutral landmark in the play area, so waiting is always worse than walking: the escape hatch exists for a broken phone, not as a shortcut. (The own-team restriction is not politeness — without it the host, who is just whoever created the game, could cancel every tag against their own side and be effectively immune to the only physical mechanic in the game.)
- **Tagging the flag carrier strips the flag.** A raider who has photographed the real flag (§5.2) and is carrying it home loses that status the moment they are tagged. The photo still stands as a scored discovery (§13, +10 pts), but the run is over: the carrier respawns like any other tagged raider and nobody is carrying the flag afterwards. To win, their team must photograph the real flag again and carry it home on a fresh run. Every legal tag is made by a defender standing inside their own defense zone, so any successful interception counts — there is no separate "only at home" condition.

> ℹ️ **App-enforced.** `apply_tag_atomic_unchecked` (migration `0053`) clears `players.flag_carrier` on every tag — single or bulk — and emits a `flag_carrier_stripped` event so the app can tell both teams the run ended. The game's `flag_found` status is deliberately *not* reverted: the enemy flag stays discovered and the photo keeps its points; what the tag removes is that player's ability to finish the run.

---

## 7. Coin economy

### 7.1 Starting balance

- Each team starts with **100 coins**.

### 7.2 Earning coins

- **Challenges:** 20–60 coins each, based on difficulty. See §9.
- **Time bonus:** every completed 30-minute interval before the configured game end, each team earns +20 coins automatically (maximum 6 bonuses in the standard 3-hour game).
- **First blood:** the first team to complete any challenge earns +30 coins.

### 7.3 Spending coins

| Action | Cost |
|---|---|
| Buy 1 intel card | 30–80 (varies by intel type) |
| Buy 1 curse die | 50 |
| Roll up to 3 dice combined | 50 × number of dice |
| Harden own flag challenge (one-time) | 150 |
| **Penalty — being tagged** | **Up to −40** (once per Tag action; zero if already in debt) |
| **Penalty — photographing a decoy** | **−50** (per attempt; may take the team balance below zero) |

Coins belong to the **team**, not to individual players. A decoy fine is charged in full even when the team has fewer than 50 coins: for example, 20 coins becomes −30. Future challenge rewards, first-blood rewards, and time bonuses reduce that debt before the balance becomes positive again. Purchases still require enough coins to cover their full cost.

---

## 8. Card decks

Three decks live in the app. Drawing/buying from a deck is a server action that mutates team state.

### 8.1 Challenges (earn coins)

- Open the Challenges tab in the app.
- See up to 3 active challenges at any time, refreshed when completed.
- Each challenge has: location, task, photo proof requirement, coin reward.
- Challenges tied to a landmark must be submitted **within ~60 m** of it, so you have to actually go there. (The two closest challenge landmarks are ~61 m apart, so you can never claim two from one spot.) The handful of challenges with no fixed location skip this check.
- In 1v1 games, challenges that explicitly require a teammate are omitted from the draw.
- Submit photo → the other team may accept or reject it. If nobody rejects within **120 seconds**, the app accepts it automatically, credits the coins exactly once, and draws the replacement.

### 8.2 Curses (slow the enemy)

- Any player spends 50 coins per die, rolls 1–3 dice.
- Higher total → stronger curse drawn from the curse deck.
  - Roll 1–3: minor curse (5–10 min)
  - Roll 4–8: medium curse (10–20 min)
  - Roll 9+: major curse (20+ min or one-shot disruption)
- Curse is applied to the *enemy team*. App pushes a notification, starts a timer, and enforces compliance through prompts (Full Stop locks all action buttons; check-in / photo curses fire timed in-app prompts; movement curses show live readouts — honor-based, no automated penalty in v1).
- Curses that require multiple teammates are omitted when the target team has only one player.

**Placed curses (third category).** A team may **place a curse on one of its own candidate landmarks**, during setup or live play. Slow Trap costs **80 coins**; Snare and Quarantine Field cost **120**. The placement is **hidden from the enemy**. On entry to overlapping armed zones, only the nearest placement (stable-id tie-break) can trigger. An identical active effect blocks the cast without consuming the placement, so it can fire after expiry on a later re-entry. A flag carrier can trigger one in transit, but it does not block the win. One armed placement per landmark. Catalog in `data/placed-curses.json`.

### 8.3 Intel (find the real flag)

- Any player buys intel cards. Each card reveals partial info about the enemy team's flag assignment.
- Intel survives tags and decoy attempts. An **Intel Loss curse** can still discard one random card.

> ℹ️ **Why tags and decoys cost coins, not cards.** Earlier editions discarded intel after a tag or decoy attempt. It read well but did almost nothing: the app had already shown the team the answers, so confiscating the cards removed map overlays and left the knowledge intact — and a team that had written the answers down or screenshotted them lost nothing at all. Coins impose a cost the app can enforce. Memory is not something the app can take back.

---

## 9. Challenge reference (Vila Real–flavored)

Starter set. Each challenge specifies location + task + reward. The app picks 3 active at a time and refreshes when one is completed.

| # | Location | Task | Reward |
|---|---|---|---|
| C1 | Sé Catedral | Photograph the date carved on the main facade | 30 |
| C2 | Largo do Pelourinho | Photograph the full pillory in one photo | 30 |
| C3 | Igreja de São Pedro | Photograph the full main facade with the entrance visible | 30 |
| C4 | Igreja dos Clérigos (Capela Nova) | Count the windows visible from the street, submit number | 20 |
| C5 | Casa de Diogo Cão | Photograph the commemorative plaque | 30 |
| C8 | Miradouro da Vila Velha | Photograph both river valleys and name the Cabril and Corgo | 40 |
| C9 | Miradouro da Meia Laranja | Photograph the viewpoint sign with the skyline behind it | 30 |
| C10 | Capela de São Lázaro | Photograph the full main facade with the entrance visible | 20 |
| C11 | Jardim da Carreira | Photograph the Camilo Castelo Branco statue and identifying plaque | 30 |
| C12 | Nosso Shopping | Photograph the exterior frontage with the centre sign visible | 20 |
| C13 | Ponte Metálica | Photograph the river from mid-bridge | 40 |
| C14 | Teatro de Vila Real | Photograph the permanent entrance with the theatre name visible | 30 |
| C15 | Câmara Municipal | Photograph the facade with the building name visible | 20 |
| C16 | Any landmark | Buy and eat a pastel de nata; submit a photo of a teammate taking a bite | 60 |
| C17 | Parque Florestal | Photograph two visibly different leaves side by side in one photo | 40 |

> **TODO:** validate each location for accessibility and accuracy. Add 10–15 more.

---

## 10. Curse reference

Curses target the *enemy team*. App pushes the notification, starts the timer, and pings periodically to enforce.

Each curse is tagged with its **enforcement category**:

- **[A] GPS-assisted** — app measures location/speed and shows a live readout; only explicitly geofence-gated actions are hard-blocked, while noisy movement constraints use honor-system compliance
- **[B] Photo-verified** — app prompts for proof photo, must submit within window
- **[C] Honor system** — app reminds, but no real check; trust + social pressure
- **[L] Ledger-only** — pure state mutation in the app (coins, intel, action lock); no field check needed

### Minor (rolls 1–3)

- **[A] Slow Walk** — 5 min, average speed below 2.5 km/h; live GPS speed warning, honor-system compliance
- **[B] Single File** — 5 min, team must walk in a single file; app prompts twice for group photo from the front
- **[B] Photo Tax** — 6 min, selfie at any sign every 2 min (about 3 proofs)
- **[C] Check-in** — 10 min, each affected player acknowledges an in-app prompt every 2 min (about 5 taps); honour-based, nothing is recorded and no action lock applies

### Medium (rolls 4–8)

- **[A] Detour** — 15 min, avoid one app-selected named street; GPS proximity warning, honor-system compliance
- **[A] Buddy Up** — 15 min, all team members within 25 m of each other
- **[B] Outfit Swap** — must swap one item of clothing with a teammate, keep it for 20 min; before/after photos
- **[C] Mute** — 15 min, may only communicate by typing in the app; app pings "still muted? ✓" each minute
- **[C] Backwards** — retired from new rolls for street safety; historical casts still render
- **[B] Pose Patrol** — 12 min, every 2 min the app sends a pose ("hands on head") that must be photographed within 30 s

### Major (rolls 9+)

- **[A] Frozen** — 8 min, all team members stay within 10 m of position at curse start
- **[A] Pilgrimage** — must walk to a specific neutral landmark before any other action; geofence-gated
- **[L] Coin Drain** — lose 50 coins immediately
- **[L] Intel Loss** — discard 1 random intel card
- **[A] Team Quarantine** — 15 min, all team members must stay within 10 m of each other (not available in 1v1)
- **[L] Full Stop** — 10 min, no app actions allowed (no purchases, no tags, no challenge submissions)

> ⚠️ **The major tier is deliberately a lottery, and Full Stop is its jackpot.** Because "no tags" means a defender **cannot defend their own flag for 10 minutes** — and cannot counter-curse either, since buying a curse is itself an action — a well-timed Full Stop can decide the game outright. Meanwhile Frozen, Pilgrimage and Team Quarantine in the *same* tier at the *same* price carry no automated penalty at all: they show a live readout and rely on honour. So 150 coins on three dice buys either a game-deciding shutdown or a spread readout, depending on the roll. That spread is intended — a major roll should feel like a gamble — but go in knowing it, and expect a Full Stop to change the shape of the game rather than merely inconvenience someone.

> New rolls exclude disabled entries, identical active effects, Coin Drain when the target has zero coins, and Intel Loss when it has no in-hand intel. If the rolled tier has no eligible result, no coins are spent.

> **Note on Slow Walk:** earlier drafts included a "heel-to-toe" gait requirement. Dropped — GPS can prove slow speed but not gait, and heel-to-toe in public is uncomfortable for most players. Slow Walk by speed alone is the right tradeoff.

---

## 11. Intel reference

Each card reveals one piece of information about the *enemy team's* flag assignments.

| # | Card | Reveals | Cost |
|---|---|---|---|
| I1 | North/South | Whether the real flag is N or S of the fixed midline for the enemy team's full candidate pool | 30 |
| I2 | Eliminate One | Names one of the 5 candidate landmarks that is *not* the real flag | 50 |
| I3 | Eliminate Two | Names two candidate landmarks that are *not* the real flag | 80 |
| I4 | Decoy Reveal | Names one of the two decoys (does not reveal real) | 45 |
| I5 | Hot/Cold | Immutable distance bracket from your GPS **at purchase time** to the real flag (<200 m / <500 m / <1 km / further) | 60 |
| I6 | Surroundings | One photo of the surroundings within 30 m of the real flag, no marker visible | 80 |
| I7 | Direction | Broad compass direction from city center to real flag (N / E / S / W); the map highlights a 90° quadrant without eliminating candidates | 50 |

I1 uses fixed full-pool pivots so both sides have the same exhaustive clue distribution: West **41.2954885**, East **41.29820795**. The persisted card payload carries the chosen pivot; legacy cards fall back to the former city latitude.

*(The former I9 "Landmark Type" intel was removed: with only ~7 candidates of mixed kinds, revealing the category near-uniquely identified the flag.)*

*(The former I2 "East/West" intel was also removed. It answered whether the real flag lay E or W of the defending team's own home longitude. Measured against the real candidate pools that pivot splits **6 east / 1 west** for West and **1 east / 6 west** for East, so **6 times in 7 the card eliminated exactly one candidate for 30 coins** — what I2 Eliminate One already does for 50, with no geometry to reason about. The 1-in-7 case eliminated 6, making it a lottery card wearing a deduction card's clothes. Its one genuinely strong case was also broken: a team hiding its real flag **on** its own home base set pivot = flag longitude, and the cheapest card in the deck suddenly narrowed **4 of 5** — strength decided entirely by where the defender hid. Pivoting on the buyer's home instead was the original design and had already been reverted, because the two pools are geographically separated and it measures 0/7 and 6/1, i.e. a near-constant answer. With no good pivot available, and the card near-redundant with I1 — measured, it added only **one extra partition** on top of I1's clean 3N/4S split, taking 2 groups to 3 — it was deleted rather than patched.)*

> **Anti-spam:** a team may **hold at most 4 intel cards**, and may never buy the same card twice. Forces commitment and prevents the rich-get-richer spiral.
>
> A card discarded by an **Intel Loss curse** frees its slot, so the team may buy a *different* card to replace it. Losing a card costs you the card, not the slot. Because a card can never be re-bought, the whole catalogue is still only 7 cards deep, so no team can churn intel by deliberately losing it. Tags and decoy attempts do not discard cards.

---

## 12. The app as referee — responsibilities

The app is the single source of truth. It must:

1. **Enforce geofences** for landmark attempts, tag proximity, and out-of-bounds warnings.
2. **Maintain coin ledger** as an append-only event log; UI shows derived balance.
3. **Adjudicate flag attempts:** validate current GPS plus a real image object stored under the submitting player/game path, then return the hidden real/decoy/empty result. The other team can inspect the proof.
4. **Enforce curses:** push notifications, run timers, prompt for compliance photos when required.
5. **Enforce camping limits:** detect a defender within 50 m of own landmark, warn at 90 s, lock tag at 120 s. Both thresholds are counted server-side from position heartbeats, so they survive a reload; the clock only advances while a phone is reporting, and the warning is only *displayed* to an open app.
6. **Prevent retries on intel:** once bought, a card cannot be refunded or bought again; a tag or decoy attempt does not erase its answer.
7. **Hide secret state:** real flag assignments are omitted from enemy-facing API snapshots; the owning team can see its setup.
8. **Log every action** so the wrap-up can show a full timeline.

App **does not** mediate disagreements between players. If players disagree about something the app can't see (was a curse actually obeyed?), the affected team takes the screenshot and the group decides post-game. We encourage trust over enforcement.

---

## 13. Win conditions and tiebreakers

### Primary win

The flag photo is submitted and validated **on the spot** at the candidate landmark. The app immediately notifies both teams. The win triggers when the raider who submitted the photo **crosses the home base geofence** — no separate upload step required.

### Timeout tiebreaker (3-hour expiry, no winner)

Score by points:

- Photograph enemy real flag: **+10 pts**
- Each completed challenge: **+1 pt**
- Each successful tag: **+1 pt**
- Curse casts: **0 pts** *(shown as a stat)*
- Coins remaining: **0 pts** *(used only as the second tiebreaker)*

If still tied: most challenges completed wins. Then most coins. Then coin flip.

---

## 14. Glossary

- **Anchor / Home base:** team's start and finish landmark.
- **Candidate landmark:** one of 5 places where a team's flag *could* be.
- **Decoy:** a marker placed at a candidate landmark that is not the real flag.
- **Flag challenge / Challenge gate:** task required to claim a flag photo at a candidate landmark.
- **Flag carrier:** the player who submitted the validated flag photo; must reach home base geofence to trigger the win. Being tagged strips the flag and ends the run (§6).
- **Intel:** information cards about the enemy flag.
- **Tag:** physical interception of a raider by a defender in their own territory.
- **Raider:** a player outside their own defense zone, or an enemy within 50 m of one of your candidates for your team's tag eligibility.
- **Defender:** any player currently inside their own defense zone (within 200 m of one of their own candidate landmarks).
- **Defense zone:** union of 200 m circles around each of a team's 5 candidate landmarks. Defines where you can tag enemies (§6).

---

## 15. Resolved decisions

All open questions resolved for v1. Listed here as a record.

1. **Pre-game scouting:** No. A team member assigns flags from home base only. Faster setup; less risk of accidental leaks while teams roam.
2. ~~**Midline as hard barrier:**~~ Obsolete. The midline territory mechanic was dropped during step 3 in favour of per-candidate defense zones (§6). Vila Real's compact candidate pools make a longitude split misleading.
3. **Photo validation:** The server requires a current geofence fix and a real image in the expected Storage path. The opposing team eyeballs logged proof where peer review applies. Trust + log; EXIF is not a security boundary.
4. **Phone discharge:** Players bring power banks. A dead phone means that player can't buy intel, cast curses, or trigger tags until recharged — honor-system play in the meantime. No captain transfer needed since there is no captain role.
5. **Inclement weather:** Any player may propose a "weather pause" for their team; a player from the other team must confirm within 5 min. Pause stops the game timer and all curse timers. Resume is also two-team. Decision to abort entirely is a group call.
6. **Curse compliance verification:** Mixed enforcement, tagged per curse in §10. Three categories: GPS-verified [A] for measurable movement (Slow Walk, Frozen, Detour, Buddy Up, Team Quarantine, Pilgrimage), photo-verified [B] for state proof (Outfit Swap, Pose Patrol, Single File, Photo Tax), honor system [C] for the unverifiable (Mute, Backwards, Check-in), ledger-only [L] for app-state effects (Coin Drain, Intel Loss, Full Stop).
