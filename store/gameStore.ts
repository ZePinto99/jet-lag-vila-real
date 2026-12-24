// Zustand store — single source of truth on the client for game state.
// Step 1 holds the lobby snapshot (game, teams, players, me).
// Step 3 adds the live-phase snapshot (landmarks, curses, cards, events) plus
// the realtime-derived GPS + presence state. Lobby actions remain intact.

import { create } from 'zustand'
import type {
  ActiveCurse,
  Card,
  CurseProofReceipt,
  EnemyLandmark,
  Game,
  GameEvent,
  GpsPosition,
  Landmark,
  LiveStateResponse,
  PlacedCurse,
  Player,
  PresencePayload,
  Team,
} from '@/lib/types'

export interface LobbySnapshot {
  game: Game
  teams: Team[]
  players: Player[]
  me?: Player | null
}

const MAX_EVENTS_KEPT = 200

// A strip can arrive before the player UPDATE or in a snapshot whose player
// rows were read earlier. It ends that run even if the next HTTP poll fails.
function reconcileCarrier(player: Player, events: GameEvent[]): Player {
  if (!player.flag_carrier) return player
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i]
    if (e.type === 'flag_found') break
    if (e.type === 'flag_carrier_stripped' && e.payload.player_id === player.id) {
      return { ...player, flag_carrier: false }
    }
  }
  return player
}

// A recovered receipt can predate the entire timeline. Preserve the latest
// discovery per candidate within the cap, without moving it to "just now".
function timeline(events: GameEvent[]) {
  events.sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))
  if (events.length <= MAX_EVENTS_KEPT) return events
  const discoveries = new Map<string, GameEvent>()
  for (const event of events) {
    if (event.type === 'flag_attempt' && typeof event.payload.landmark_ref === 'string') {
      discoveries.set(event.payload.landmark_ref, event)
    }
  }
  const keep = new Set(discoveries.values())
  for (let i = events.length - 1; i >= 0 && keep.size < MAX_EVENTS_KEPT; i--) keep.add(events[i])
  return events.filter((event) => keep.has(event)).slice(-MAX_EVENTS_KEPT)
}

export interface GameStoreState {
  // identity / lobby snapshot
  game: Game | null
  teams: Team[]
  players: Player[]
  me: Player | null
  isHydrated: boolean

  // live phase
  myTeamLandmarks: Landmark[]
  enemyLandmarks: EnemyLandmark[]
  activeCurses: ActiveCurse[] // curses targeting my team
  myCurseProofs: CurseProofReceipt[] // private-photo receipts; never object paths
  myCards: Card[]              // my team's cards (challenge/curse/intel, any state)
  myPlacedCurses: PlacedCurse[] // my team's armed placements (hidden from enemy)
  pendingChallengeReviews: Card[] // complete unresolved review union from server
  events: GameEvent[]          // append-only; capped at MAX_EVENTS_KEPT client-side

  // local-only realtime state
  // Same-document Back/Forward can unmount Live without beforeunload. Keep
  // one draft in memory only; never persist photos or GPS to browser storage.
  flagDraft: {
    gameId: string
    playerId: string
    target: EnemyLandmark
    photo: File | null
    answer: string
    uploaded: string | null
  } | null
  myGps: GpsPosition | null
  presence: Record<string, PresencePayload>
}

export interface GameStoreActions {
  // lobby (existing)
  setSnapshot: (snapshot: LobbySnapshot) => void
  upsertPlayer: (player: Player) => void
  removePlayer: (playerId: string) => void
  setMe: (player: Player | null) => void
  setGame: (game: Game) => void
  upsertTeam: (team: Team) => void
  clear: () => void

  // live phase (step 3)
  setLiveSnapshot: (snapshot: LiveStateResponse) => void
  setFlagDraft: (draft: GameStoreState['flagDraft']) => void
  setMyGps: (pos: GpsPosition | null) => void
  setPresence: (presence: Record<string, PresencePayload>) => void
  appendEvent: (event: GameEvent) => void
  upsertActiveCurse: (curse: ActiveCurse) => void
  addCurseProof: (proof: CurseProofReceipt) => void
  removeActiveCurse: (id: string) => void
  upsertCard: (card: Card) => void
  removeCard: (id: string) => void
  addPlacedCurse: (placed: PlacedCurse) => void
  removePlacedCurseByLandmark: (landmarkRef: string) => void
}

export type GameStore = GameStoreState & GameStoreActions

const initialState: GameStoreState = {
  game: null,
  teams: [],
  players: [],
  me: null,
  isHydrated: false,

  myTeamLandmarks: [],
  enemyLandmarks: [],
  activeCurses: [],
  myCurseProofs: [],
  myCards: [],
  myPlacedCurses: [],
  pendingChallengeReviews: [],
  events: [],

  flagDraft: null,
  myGps: null,
  presence: {},
}

export const useGameStore = create<GameStore>((set) => ({
  ...initialState,

  // --- lobby actions ---

  setSnapshot: (snapshot) =>
    set((state) => ({
      flagDraft: state.flagDraft?.gameId === snapshot.game.id &&
        state.flagDraft.playerId === snapshot.me?.id ? state.flagDraft : null,
      game: snapshot.game,
      events: state.game?.id === snapshot.game.id ? state.events : [],
      teams: snapshot.teams,
      players: snapshot.players,
      me: snapshot.me ?? null,
      isHydrated: true,
    })),

  upsertPlayer: (incoming) =>
    set((state) => {
      const player = reconcileCarrier(incoming, state.events)
      const idx = state.players.findIndex((p) => p.id === player.id)
      const players =
        idx === -1
          ? [...state.players, player]
          : state.players.map((p) => (p.id === player.id ? player : p))
      const me = state.me && state.me.id === player.id ? player : state.me
      return { players, me }
    }),

  removePlayer: (playerId) =>
    set((state) => ({
      players: state.players.filter((p) => p.id !== playerId),
      me: state.me && state.me.id === playerId ? null : state.me,
    })),

  setMe: (player) => set(() => ({ me: player })),

  setGame: (game) => set(() => ({ game })),

  upsertTeam: (team) =>
    set((state) => {
      const idx = state.teams.findIndex((t) => t.id === team.id)
      const teams =
        idx === -1
          ? [...state.teams, team]
          : state.teams.map((t) => (t.id === team.id ? team : t))
      return { teams }
    }),

  clear: () => set(() => ({ ...initialState })),

  // --- live-phase actions ---

  setLiveSnapshot: (snapshot) =>
    set((state) => {
      // Merge, don't replace: realtime can deliver events (appendEvent) before
      // this async snapshot resolves. Replacing would silently drop them (a
      // notification/log-entry that never shows). Dedupe by id, order by time.
      const byId = new Map<string, GameEvent>()
      for (const e of state.events) byId.set(e.id, e)
      for (const e of snapshot.my_flag_attempts ?? []) byId.set(e.id, e)
      for (const e of snapshot.recent_events) byId.set(e.id, e)
      const cappedEvents = timeline(Array.from(byId.values()))
      const players = snapshot.players.map((player) => reconcileCarrier(player, cappedEvents))
      return {
        game: snapshot.game,
        teams: snapshot.teams,
        players,
        me: players.find((p) => p.id === state.me?.id) ?? state.me,
        isHydrated: true,
        myTeamLandmarks: snapshot.my_team_landmarks,
        enemyLandmarks: snapshot.enemy_landmarks,
        activeCurses: snapshot.active_curses,
        myCurseProofs: snapshot.my_curse_proofs ?? [],
        myCards: snapshot.my_cards,
        myPlacedCurses: snapshot.my_placed_curses ?? [],
        pendingChallengeReviews: snapshot.pending_challenge_reviews ?? [],
        events: cappedEvents,
      }
    }),

  setFlagDraft: (flagDraft) => set({ flagDraft }),
  setMyGps: (pos) => set(() => ({ myGps: pos })),

  setPresence: (presence) => set(() => ({ presence })),

  appendEvent: (event) =>
    set((state) => {
      // Dedupe by id to avoid double inserts when the realtime subscription
      // and a fresh snapshot fetch race.
      if (state.events.some((e) => e.id === event.id)) return {}
      const events = timeline([...state.events, event])
      if (event.type !== 'flag_carrier_stripped') return { events }
      return {
        events,
        players: state.players.map((player) => reconcileCarrier(player, events)),
        me: state.me && reconcileCarrier(state.me, events),
      }
    }),

  upsertActiveCurse: (curse) =>
    set((state) => {
      const idx = state.activeCurses.findIndex((c) => c.id === curse.id)
      const activeCurses =
        idx === -1
          ? [...state.activeCurses, curse]
          : state.activeCurses.map((c) => (c.id === curse.id ? curse : c))
      return { activeCurses }
    }),

  removeActiveCurse: (id) =>
    set((state) => ({
      activeCurses: state.activeCurses.filter((c) => c.id !== id),
    })),

  addCurseProof: (proof) =>
    set((state) => {
      if (state.myCurseProofs.some((item) => item.id === proof.id)) return {}
      return { myCurseProofs: [...state.myCurseProofs, proof] }
    }),

  upsertCard: (card) =>
    set((state) => {
      const idx = state.myCards.findIndex((c) => c.id === card.id)
      const myCards =
        idx === -1
          ? [...state.myCards, card]
          : state.myCards.map((c) => (c.id === card.id ? card : c))
      return { myCards }
    }),

  removeCard: (id) =>
    set((state) => ({
      myCards: state.myCards.filter((c) => c.id !== id),
    })),

  addPlacedCurse: (placed) =>
    set((state) => {
      if (state.myPlacedCurses.some((p) => p.id === placed.id)) return {}
      return { myPlacedCurses: [...state.myPlacedCurses, placed] }
    }),

  removePlacedCurseByLandmark: (landmarkRef) =>
    set((state) => ({
      myPlacedCurses: state.myPlacedCurses.filter(
        (p) => p.landmark_ref !== landmarkRef,
      ),
    })),
}))
