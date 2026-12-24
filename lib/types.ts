// Shared types for Jet Lag: Vila Real.
// Mirrors the DB schema in supabase/migrations/ and the API contract used by
// the lobby flow (step 1). Extend as later steps land.

// ---------------------------------------------------------------------------
// Enums (match Postgres CHECK constraints)
// ---------------------------------------------------------------------------

export type GameStatus =
  | 'lobby'
  | 'setup'
  | 'live'
  | 'flag_found'
  | 'paused'
  | 'finished'

export type TeamSide = 'west' | 'east'

export type PlayerRole = 'player'

export type LandmarkKind =
  | 'flag_real'
  | 'flag_decoy'
  | 'flag_empty'
  | 'home'
  | 'neutral'

export type CardKind = 'challenge' | 'curse' | 'intel'

export type CardState =
  | 'available'
  | 'in_hand'
  | 'active'
  | 'consumed'
  | 'expired'
  // A photo challenge awaiting the other team's accept/reject (D14).
  | 'pending'

export type PhotoKind = 'flag_attempt' | 'challenge' | 'curse_proof' | 'other'

// ---------------------------------------------------------------------------
// DB row types (snake_case to match Postgres column names directly)
// ---------------------------------------------------------------------------

export interface GameConfig {
  duration_minutes?: number
  starting_coins?: number
  weather_pause?: WeatherPauseState
}

export interface WeatherPauseState {
  proposal_action?: 'pause' | 'resume'
  requested_by_team_id?: string
  requested_at?: string
  confirmed_by_team_id?: string
  proposal_expires_at?: string
  prior_status?: 'live' | 'flag_found'
  paused_at?: string
  last_resumed_at?: string
  last_pause_seconds?: number
}

export interface Game {
  id: string
  code: string
  status: GameStatus
  config: GameConfig
  started_at: string | null
  ended_at: string | null
  created_at: string
}

export interface Team {
  id: string
  game_id: string
  name: string
  side: TeamSide
  home_landmark_id: string | null
  coins: number
  created_at: string
}

export interface Player {
  id: string
  team_id: string
  display_name: string
  role: PlayerRole
  device_id: string
  flag_carrier: boolean
  ready: boolean
  is_host: boolean
  respawning: boolean
  /** Server-selected neutral nearest the tag/decoy location. */
  respawn_target_ref: string | null
  /** Target reached; immunity remains until GPS proves departure. */
  respawn_arrived: boolean
  created_at: string
}

// ---------------------------------------------------------------------------
// Lobby API contract (step 1)
// ---------------------------------------------------------------------------

// POST /api/games
// Creates a new game in 'lobby' status. Creates two empty teams (west + east)
// and adds the caller as the first player on `preferred_side` (or 'west' by default).
export interface CreateGameRequest {
  display_name: string
  device_id: string
  preferred_side?: TeamSide
}
export interface CreateGameResponse {
  game: Game
  teams: Team[]
  players: Player[]
  me: Player
}

// GET /api/games/active?device_id=...
// Returns ongoing (non-finished) matches this device is already enrolled in,
// ordered by gameplay urgency then recency. Used by the home screen to offer
// authoritative 1-tap rejoin instead of relying on a single localStorage code.
export type ActiveGameStatus = Exclude<GameStatus, 'finished'>

export interface ActiveGameSummary {
  id: string
  code: string
  status: ActiveGameStatus
  my_player_name: string
  my_team_side: TeamSide
  my_team_name: string
  is_host: boolean
  player_count: number
  west_count: number
  east_count: number
  started_at: string | null
  created_at: string
}

export interface ActiveGamesResponse {
  games: ActiveGameSummary[]
}

// GET /api/games/by-code/[code]
// Returns the full lobby snapshot. Used by /game/join lookup and /game/[code] hydration.
export interface GameByCodeResponse {
  game: Game
  teams: Team[]
  players: Player[]
}

// POST /api/games/[id]/join
// Adds the caller to one of the two teams in `lobby` status. Idempotent on device_id —
// if a player with this device_id already exists in this game, returns the existing one.
export interface JoinGameRequest {
  display_name: string
  device_id: string
  preferred_side?: TeamSide
}
export interface JoinGameResponse {
  game: Game
  teams: Team[]
  players: Player[]
  me: Player
}

// POST /api/games/[id]/switch-team
// Swap to the other team. Only allowed while game.status='lobby' and player not ready.
export interface SwitchTeamRequest {
  player_id: string
  device_id: string
}
export interface SwitchTeamResponse {
  player: Player
  team: Team
}

// POST /api/games/[id]/ready
// Toggle ready flag on a player. When all players (>=1 per team) are ready,
// the next call to /start can transition the game.
export interface SetReadyRequest {
  player_id: string
  device_id: string
  ready: boolean
}
export interface SetReadyResponse {
  player: Player
  all_ready: boolean
}

// POST /api/games/[id]/start
// Server-validated transition: lobby -> setup. Requires both teams have >=1 player
// and all players ready. Idempotent: returns current status if already past lobby.
export interface StartGameRequest {
  device_id: string
}
export interface StartGameResponse {
  game: Game
}

// POST /api/games/[id]/pause — two-team weather pause/resume vote.
export interface WeatherPauseRequest {
  device_id: string
  player_id: string
  action: 'pause' | 'resume'
}
export interface WeatherPauseResponse {
  game: Game
  action: 'pause' | 'resume'
  pending: boolean
  applied: boolean
  already_applied: boolean
  requested_by_team_id?: string
  proposal_expires_at?: string
}

// ---------------------------------------------------------------------------
// Landmark types (DB row + seed catalog + step 2 flag-setup contract)
// ---------------------------------------------------------------------------

// Per-game landmark row (in landmarks table).
export interface Landmark {
  id: string
  game_id: string
  ref: string
  lat: number
  lng: number
  team_id: string | null
  kind: LandmarkKind
  hardened: boolean
  created_at: string
}

// Entry from data/landmarks.json (the seed catalog).
export interface SeedLandmark {
  id: string
  name: string
  lat: number
  lng: number
  team_pool: TeamSide | 'neutral' | 'retired'
  kind: string
  approximate: boolean
  source: string
  notes?: string
}

export type FlagRole = 'real' | 'decoy' | 'empty'

export interface FlagAssignment {
  landmark_ref: string
  role: FlagRole
}

// POST /api/games/[id]/flag-setup
// Submit the calling player's team flag assignment. Must be exactly:
// 1 real, 2 decoys, 2 empty (5 landmarks total, all from the team's pool).
// First submit per team wins; subsequent submits return 409.
// When both teams have submitted, the server transitions game.status='live'
// and sets games.started_at = now().
export interface FlagSetupRequest {
  device_id: string
  assignments: FlagAssignment[]
  // Private Storage object path for the real landmark's surroundings photo.
  // The API persists it outside the public landmark/event snapshots and I7
  // later reveals it using a short-lived signed URL.
  surroundings_photo_path: string
}
export interface FlagSetupResponse {
  game: Game
  my_landmarks: Landmark[]
  both_teams_done: boolean
}

// GET /api/games/[id]/setup-state?device_id=...
// Role-aware snapshot for the setup phase. Returns the caller's own team's
// pool and current assignment, plus a boolean for whether the other team has
// finished. Does NOT expose the other team's landmarks or kinds.
export interface SetupStateResponse {
  game: Game
  my_team: Team
  my_pool: SeedLandmark[]
  my_landmarks: Landmark[]
  other_team_id: string
  other_team_done: boolean
}

// POST /api/games/[id]/remove-player
// Remove a player from a game in `lobby` status.
//   - Self-removal: target_player_id === your own player_id, always allowed
//   - Kick: requester must be host (is_host=true)
// If the removed player was the host and others remain, host auto-transfers
// to the oldest other player. If the removed player was the last one in the
// game, the game row is deleted.
export interface RemovePlayerRequest {
  target_player_id: string
  device_id: string
}
export interface RemovePlayerResponse {
  removed_player_id: string
  game_deleted: boolean
  new_host_id: string | null
}

// ---------------------------------------------------------------------------
// Live phase types (step 3)
// ---------------------------------------------------------------------------

// Enemy landmark: kind and hardened are intentionally omitted (secret state).
// Ref + coords are public so raiders can navigate to them.
export interface EnemyLandmark {
  id: string
  ref: string
  lat: number
  lng: number
  team_id: string
}

export interface ActiveCurse {
  id: string
  game_id: string
  target_team_id: string
  curse_ref: string
  started_at: string
  expires_at: string | null
  params: Record<string, unknown>
  created_at: string
}

/** Path-free receipt for a private [B] curse proof photo. */
export interface CurseProofReceipt {
  id: string
  game_id: string
  curse_id: string
  curse_ref: string
  target_team_id: string
  prompt_index: number
  submitted_by: string
  submitted_at: string
}

export interface SubmitCurseProofResponse {
  proof: CurseProofReceipt
}

export interface Card {
  id: string
  game_id: string
  team_id: string
  kind: CardKind
  ref: string
  state: CardState
  payload: Record<string, unknown>
  created_at: string
  updated_at: string
}

// Placed curses (P2-2). Armed-on-own-landmark, hidden from the enemy. The row
// lives in the placed_curses table (not broadcast); the owning team reads its
// own via live-state.
export interface PlacedCurseDefinition {
  id: string
  name: string
  cost_coins: number
  casts_curse_ref: string // an id in data/curses.json (timed curse cast on trigger)
  description: string
  // Placements with teammate-dependent effects are unavailable against 1-player teams.
  min_team_size?: number
}

export interface PlacedCurse {
  id: string
  game_id: string
  owner_team_id: string
  landmark_ref: string
  placed_ref: string
  curse_ref: string
  armed: boolean
  created_at: string
  triggered_at: string | null
  triggered_by_team_id: string | null
}

// POST /api/games/[id]/place-curse
export interface PlaceCurseRequest {
  device_id: string
  player_id: string
  landmark_ref: string
  placed_ref: string
}
export interface PlaceCurseResponse {
  placed: PlacedCurse
  team_coins: number
}

// POST /api/games/[id]/trigger-placed-curse — intruder reports position; the
// server triggers any armed enemy placement whose zone they've entered.
export interface TriggerPlacedCurseRequest {
  device_id: string
  player_id: string
  pos: GpsPosition
}
export interface TriggerPlacedCurseResponse {
  triggered_curse_refs: string[]
}

export interface GameEvent {
  id: string
  game_id: string
  type: string
  actor_player_id: string | null
  payload: Record<string, unknown>
  created_at: string
}

// GET /api/games/[id]/live-state?device_id=...
// Role-aware snapshot for live phase. Enemy landmarks are stripped of kind/hardened.
// Players list is full (display_name visible — already known from lobby).
export interface LiveStateResponse {
  game: Game
  my_team: Team
  teams: Team[]
  players: Player[]
  my_team_landmarks: Landmark[]
  enemy_landmarks: EnemyLandmark[]
  active_curses: ActiveCurse[]    // curses targeting MY team
  my_curse_proofs: CurseProofReceipt[] // path-free receipts for MY team only
  my_cards: Card[]                 // my team's cards (intel + curses cast + challenges)
  my_placed_curses: PlacedCurse[] // MY team's armed placements (hidden from enemy)
  /** Durable unresolved reviews for both teams; never derived from the event window. */
  pending_challenge_reviews: Card[]
  /** Latest team attempt per candidate missing from the recent event window. */
  my_flag_attempts?: GameEvent[]
  recent_events: GameEvent[]       // last 50 events for timeline
}

// Browser GPS reading (used by useGPS, broadcast via Presence).
export interface GpsPosition {
  lat: number
  lng: number
  accuracy: number       // metres
  updated_at: number     // Date.now() ms
}

// Payload published to the Presence channel for a player.
export interface PresencePayload extends GpsPosition {
  player_id: string
  team_id: string
}

// ---------------------------------------------------------------------------
// Tag / Respawn API contract (step 4)
// ---------------------------------------------------------------------------

// POST /api/games/[id]/tag
// Body: the tagger's own player + GPS, plus the targets the client believes
// are within 5 m (with each target's last known position from the Presence
// snapshot). Server re-validates with a 10 m GPS tolerance and checks
// defense-zone membership for the tagger.
export interface TagRequest {
  device_id: string
  tagger_player_id: string
  tagger_pos: GpsPosition
  targets: Array<{
    player_id: string
    pos: GpsPosition
  }>
}

export interface TagResponse {
  tagged_player_ids: string[]
  rejected: Array<{ player_id: string; reason: string }>
  /**
   * Coins taken from the raiding team by this tag (RULEBOOK §6, migration
   * 0058). One fine per Tag action however many raiders were caught, already
   * clamped at their balance — so 0 when they had nothing, and below the full
   * TAG_COIN_PENALTY when they could not cover it. Replaced the old "expire one
   * random intel card" penalty, which confiscated a map overlay rather than the
   * knowledge, since the answer had already been shown to the client.
   */
  coins_drained: number
}

// POST /api/games/[id]/respawn-clear
// Tagged player calls this when they reach a neutral landmark. Server checks
// the position is within 30 m of any neutral landmark from the seed catalog,
// then clears the player's `respawning` flag.
export interface RespawnClearRequest {
  device_id: string
  player_id: string
  pos: GpsPosition
}

export interface RespawnClearResponse {
  player: Player
  stage: 'arrived' | 'cleared'
  respawn_target_ref: string
}

// ---------------------------------------------------------------------------
// Flag attempt / win / harden contract (step 5)
// ---------------------------------------------------------------------------

export type FlagAttemptResult = 'real' | 'decoy' | 'empty'

// POST /api/games/[id]/attempt-flag
// Player attempts an enemy candidate landmark. Server validates:
//  - Game.status === 'live' (no double-attempts during flag_found)
//  - Player exists, device_id matches, not respawning
//  - haversine(pos, landmark) <= 20 m (server tolerance with 30 m client buffer)
//  - landmark.team_id is the OPPOSING team
// Result:
//  - real:  player.flag_carrier=true; game.status='flag_found'
//  - decoy: fixed coin fine against the shared team balance, which may go negative;
//           intel cards remain in hand; player respawns at the assigned neutral
//  - empty: no penalty
// Event: 'flag_attempt' with payload { landmark_ref, result, team_id }.
export interface AttemptFlagRequest {
  device_id: string
  player_id: string
  landmark_ref: string
  pos: GpsPosition
  // Photo is now required (P2-1): a real upload to Supabase Storage, URL passed
  // here. `answer` is the optional flavour answer to the mini-challenge.
  photo_url: string
  answer?: string
}

export interface AttemptFlagResponse {
  result: FlagAttemptResult
  message: string
  game: Game
  /** Original ledger entry on submission and recovery; older servers may omit it. */
  receipt?: GameEvent
}

// Per-landmark flag-attempt mini-challenge content (data/flag-attempt-challenges.json).
// Public — shown to the raider when attempting. Hardening is NOT represented
// here (it's a server-side tighter GPS radius) so the content never leaks which
// enemy candidate is the real flag.
export interface FlagAttemptChallengeText {
  title: string
  task: string
  question?: string
}
export interface FlagAttemptChallenge {
  landmark_ref: string
  pt: FlagAttemptChallengeText
  en: FlagAttemptChallengeText
}

// POST /api/games/[id]/complete-run
// Flag carrier must be within 30 m of their team's home base AND game.status='flag_found'.
// Triggers status='finished' + game_won event with winner_team_id.
export interface CompleteRunRequest {
  device_id: string
  player_id: string
  pos: GpsPosition
}

export interface CompleteRunResponse {
  game: Game
  winner_team_id: string
}

// POST /api/games/[id]/harden-flag
// Caller's team spends 150 coins to mark a landmark `hardened=true`. Once per
// team per game. The landmark must belong to caller's team. Hardened state is
// kept hidden from the enemy (no realtime publication of landmark updates).
export interface HardenFlagRequest {
  device_id: string
  player_id: string
  landmark_ref: string
}

export interface HardenFlagResponse {
  landmark_ref: string
  team_coins: number
}

// ---------------------------------------------------------------------------
// Intel purchase contract (step 7)
// ---------------------------------------------------------------------------

// All intel answer shapes share a common envelope; the discriminator is the
// `intel_ref` string (matches data/intel.json ids).
export type IntelAnswer =
  | {
      intel_ref: 'intel.north-south'
      direction: 'north' | 'south'
      /** Fixed latitude pivot for the defending side's full candidate pool. */
      pivot_lat?: number
    }
  // HISTORICAL ONLY. `intel.east-west` was removed from data/intel.json (it
  // eliminated exactly one candidate 6 times in 7 for 30 coins, and narrowed
  // 4 of 5 when a defender hid on its own home base — SIM_EVALUATION P3a). It
  // is no longer purchasable, but `cards` rows from earlier games persist, so
  // this variant stays in the union to keep those payloads type-safe to decode
  // in narrowing.ts / overlays.ts / IntelCardDisplay.tsx. Do not remove.
  | {
      intel_ref: 'intel.east-west'
      direction: 'east' | 'west'
      /** Defending/enemy home longitude; legacy cards fall back client-side. */
      pivot_lng?: number
    }
  | {
      intel_ref: 'intel.eliminate-one'
      not_real: { ref: string; name: string }
    }
  | {
      intel_ref: 'intel.eliminate-two'
      not_real: Array<{ ref: string; name: string }>
    }
  | {
      intel_ref: 'intel.decoy-reveal'
      decoy: { ref: string; name: string }
    }
  | {
      intel_ref: 'intel.hot-cold'
      bucket: 'under_200m' | 'under_500m' | 'under_1km' | 'over_1km'
      // The position the player was standing at when they bought this intel.
      // The bucket is a distance bracket from this point to the real flag.
      // Stored in payload so the client can compute "ruled out" enemies later.
      buy_position: { lat: number; lng: number }
    }
  | {
      intel_ref: 'intel.surroundings'
      photo_url: string
    }
  | {
      intel_ref: 'intel.direction'
      bearing: 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW'
    }

// POST /api/games/[id]/buy-intel
// Body validation:
//  - intel_ref must exist in data/intel.json
//  - player_pos is required only when intel_ref === 'intel.hot-cold'
// Server validation:
//  - game.status in ('live', 'flag_found')
//  - caller exists, device_id matches
//  - team has bought fewer than 4 intel cards total (any state)
//  - team has not already bought this specific intel_ref
//  - team coins >= intel cost (from intel.json)
// Side effects:
//  - Insert event `coins_deducted { team_id, amount, reason: 'buy_intel' }`
//  - UPDATE teams.coins -= cost
//  - INSERT card { kind: 'intel', ref, state: 'in_hand', payload: answer }
//  - Insert event `intel_purchased { team_id, intel_ref, cost }` (does NOT
//    include the answer payload, which is the team's private state)
export interface BuyIntelRequest {
  device_id: string
  player_id: string
  intel_ref: string
  player_pos?: GpsPosition
}

export interface BuyIntelResponse {
  card: Card
  answer: IntelAnswer
  team_coins: number
}

// ---------------------------------------------------------------------------
// Curse purchase + expiry contract (step 8)
// ---------------------------------------------------------------------------

export type CurseTier = 'minor' | 'medium' | 'major'
export type CurseEnforcement = 'A' | 'B' | 'C' | 'L'

// POST /api/games/[id]/buy-curse
// Buyer spends `50 * num_dice` coins from their own team to roll a sum of
// num_dice d6s. The sum determines the tier (1–3 minor, 4–8 medium, 9+ major);
// the server picks a random curse from that tier that is NOT currently
// already active on the enemy team. Ledger effects ([L] curses) apply
// immediately to the enemy team.
export interface BuyCurseRequest {
  device_id: string
  player_id: string
  num_dice: 1 | 2 | 3
}

export interface BuyCurseResponse {
  curse_ref: string
  curse_name: string
  tier: CurseTier
  enforcement: CurseEnforcement
  description: string
  dice_total: number
  dice_rolls: number[]
  duration_minutes: number | null
  expires_at: string | null
  // Optional, present for [L] one-shots so the UI can summarise effects:
  ledger_effect?:
    | { kind: 'coin_drain'; amount: number; target_team_coins: number }
    | { kind: 'intel_loss'; expired_card_ref: string | null }
    | { kind: 'full_stop' }
    | { kind: 'check_in' }
  // The buyer's team coins after the dice cost is deducted.
  buyer_team_coins: number
}

// POST /api/games/[id]/expire-curses
// Idempotent housekeeping. Finds active_curses rows where expires_at < now()
// for this game, deletes them, and emits a `curse_expired` event per row.
// Any player in the game can poke it; it's safe to call frequently.
export interface ExpireCursesRequest {
  device_id: string
}

export interface ExpireCursesResponse {
  expired_curse_ids: string[]
}

// ---------------------------------------------------------------------------
// Challenges contract (step 9)
// ---------------------------------------------------------------------------

export interface ChallengeDefinition {
  id: string
  location_name: string
  // Some challenges (e.g. the pastel de nata quote) are landmark-agnostic;
  // those carry `landmark_ref: null` and skip the geofence check on submit.
  landmark_ref: string | null
  task: string
  reward_coins: number
  photo_required: boolean
  // Challenges that explicitly require a teammate are not dealt in 1v1.
  min_team_size?: number
  notes?: string
}

// GET /api/games/[id]/challenges?device_id=...
// Returns the 3 currently-active challenges for the caller's team. If the
// team has fewer than 3 in `available` state, the server draws random
// replacements from the pool of unused challenges.
export interface GetChallengesResponse {
  active: ChallengeDefinition[]
  // Photo challenges this team has submitted and that are awaiting the other
  // team's review (D14).
  pending?: PendingChallenge[]
  // Refs in `active` that were rejected and can be resubmitted (D14).
  rejected_refs?: string[]
}

export interface PendingChallenge {
  challenge: ChallengeDefinition
  card_id: string
  photo_url: string
}

// POST /api/games/[id]/submit-challenge
// Marks a challenge as `consumed`, credits the team with reward_coins (+30
// first-blood bonus if applicable), and draws a replacement challenge.
//
// Validation:
//  - Game.status in ('live', 'flag_found')
//  - Player not respawning (challenges are field work)
//  - Challenge is currently `available` for the calling team
//  - If challenge has a landmark_ref: position required, must be within
//    CHALLENGE_GEOFENCE_M (lib/gameConstants.ts) of that landmark's seed
//    coords. Else geofence is skipped.
export interface SubmitChallengeRequest {
  device_id: string
  player_id: string
  challenge_ref: string
  pos?: GpsPosition
  photo_url?: string
  /** Free-form text submission for non-photo challenges (count, quote, etc.). */
  text_submission?: string
}

export interface SubmitChallengeResponse {
  // 'pending' → a photo challenge is now awaiting the other team's review
  // (no coins yet). 'completed' → a non-photo challenge auto-completed (D14).
  status: 'completed' | 'pending'
  challenge_ref: string
  reward_coins: number
  first_blood: boolean
  bonus_coins: number
  team_coins: number
  replacement: ChallengeDefinition | null
}

// POST /api/games/[id]/accept-challenge & /reject-challenge (D14)
export interface ReviewChallengeRequest {
  device_id: string
  player_id: string
  /** The pending challenge card being reviewed. */
  card_id: string
}

// ---------------------------------------------------------------------------
// Results / timeout contract (step 10)
// ---------------------------------------------------------------------------

// Per-team score breakdown per RULEBOOK §13.2 tiebreaker.
//   Flag photographed (kind=real attempt): +10 each
//   Each completed challenge:               +1
//   Each successful tag:                    +1
//   Curse casts and remaining coins are shown for context but award 0 primary
//   points. Coins are only the second timeout tiebreaker.
export interface TeamScore {
  team_id: string
  team_side: TeamSide
  found_real_flag: boolean
  challenges_completed: number
  tags_made: number
  curses_cast: number
  coins_remaining: number
  flag_points: number
  challenge_points: number
  tag_points: number
  curse_points: number
  coin_points: number
  total: number
}

export type WinReason =
  | 'flag_returned'
  | 'timeout_points'
  | 'timeout_tiebreaker'
  | 'timeout_coin_flip'
  | 'timeout_tied' // legacy games created before the mandatory coin flip

// POST /api/games/[id]/end-by-timeout
// Idempotent: only transitions when status in ('live', 'flag_found') AND
// now >= started_at + duration_minutes. Computes the winner via §13.2:
//   1. Higher total points wins
//   2. Tied → most challenges wins
//   3. Still tied → most remaining coins wins
//   4. Still tied → one server-side coin flip, persisted for idempotent retries
export interface EndByTimeoutRequest {
  device_id: string
}

export interface EndByTimeoutResponse {
  game: Game
  winner_team_id: string | null
  reason: WinReason
  scores: TeamScore[]
}

// GET /api/games/[id]/results?device_id=...&offset=0&limit=100
// Scores and winner use the complete ledger. Timeline pages are newest-first
// and remain available independently of the live-state 50-event window.
export interface GameResultsResponse {
  game: Game
  winner_team_id: string | null
  reason: WinReason
  scores: TeamScore[]
  timeline_events: GameEvent[]
  timeline_total: number
  timeline_offset: number
  timeline_next_offset: number | null
}

// ---------------------------------------------------------------------------
// Error envelope (all routes return this on failure)
// ---------------------------------------------------------------------------

export interface ApiError {
  error: string
  details?: unknown
}
