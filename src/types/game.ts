export type LaneIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11

export type GameMode = '4K' | '7K' | '12K' | '4K-STAIR'

export interface LaneDefinition {
  index: LaneIndex
  pitchClass: string
  isBlack: boolean
  defaultKey: string
  fallbackMidi: number
  accentColor: string
}

export interface ChartNote {
  id: string
  lane: LaneIndex
  timeMs: number
  durationMs: number
  midiNotes: number[]
  velocity: number
}

export interface SongDifficulty {
  id: string
  name: string
  mapper: string
  starRating: number
  od: number
  notes: ChartNote[]
  backgroundNotes?: ChartNote[]
  tapCount: number
  holdCount: number
}

export interface SongItem {
  id: string
  title: string
  artist: string
  sourceType: 'builtin' | 'imported'
  statusLabel: string
  bpm: number
  durationMs: number
  playCount: number
  favoriteCount: number
  coverSvgDataUrl: string
  accentColor: string
  description?: string
  builtinMidiFile?: string
  officialStar?: number
  difficulties: SongDifficulty[]
}

export type JudgmentType = 'MAX' | '300' | '200' | '100' | '50' | 'MISS'

export type GradeType = 'SS' | 'S' | 'A' | 'B' | 'C' | 'D'

export interface ScoreRecord {
  id: string
  songId: string
  difficultyId: string
  playerName: string
  countryCode: string
  score: number
  accuracy: number
  maxCombo: number
  grade: GradeType
  judgments: Record<JudgmentType, number>
  mods: string[]
  playedAt: number
}

export interface ModState {
  autoPlay: boolean
  noFail: boolean
  mirror: boolean
  holdOff: boolean
  halfTime: boolean
  daycore: boolean
  noRelease: boolean
  hardRock: boolean
  suddenDeath: boolean
  perfect: boolean
  doubleTime: boolean
  nightcore: boolean
  fadeIn: boolean
  hidden: boolean
  cover: boolean
  flashlight: boolean
  accuracyChallenge: boolean
  cinema: boolean
  difficultyAdjust: boolean
  difficultyAdjustWindowScale: number
  chordLimit: number
  arpeggioAutoMs: number
}

export interface GameSettings {
  gameMode: GameMode
  keyBindings: string[]
  approachTimeMs: number
  masterVolume: number
  audioOffsetMs: number
  showKeyLabels: boolean
  showNotePitchTag: boolean
}

export interface GameplayResult {
  song: SongItem
  difficulty: SongDifficulty
  score: number
  accuracy: number
  maxCombo: number
  grade: GradeType
  judgments: Record<JudgmentType, number>
  mods: string[]
  passed: boolean
}