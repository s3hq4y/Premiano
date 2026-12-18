import type { GameMode, GameSettings, JudgmentType, LaneDefinition } from '@/types/game'

export const LANES_12K: LaneDefinition[] = [
  { index: 0, pitchClass: 'C', isBlack: false, defaultKey: 'z', fallbackMidi: 60, accentColor: '#7dd3fc' },
  { index: 1, pitchClass: 'C#', isBlack: true, defaultKey: 's', fallbackMidi: 61, accentColor: '#f472b6' },
  { index: 2, pitchClass: 'D', isBlack: false, defaultKey: 'x', fallbackMidi: 62, accentColor: '#93c5fd' },
  { index: 3, pitchClass: 'D#', isBlack: true, defaultKey: 'd', fallbackMidi: 63, accentColor: '#e879f9' },
  { index: 4, pitchClass: 'E', isBlack: false, defaultKey: 'c', fallbackMidi: 64, accentColor: '#a5b4fc' },
  { index: 5, pitchClass: 'F', isBlack: false, defaultKey: 'v', fallbackMidi: 65, accentColor: '#67e8f9' },
  { index: 6, pitchClass: 'F#', isBlack: true, defaultKey: 'g', fallbackMidi: 66, accentColor: '#fb7185' },
  { index: 7, pitchClass: 'G', isBlack: false, defaultKey: 'b', fallbackMidi: 67, accentColor: '#86efac' },
  { index: 8, pitchClass: 'G#', isBlack: true, defaultKey: 'h', fallbackMidi: 68, accentColor: '#f59e0b' },
  { index: 9, pitchClass: 'A', isBlack: false, defaultKey: 'n', fallbackMidi: 69, accentColor: '#6ee7b7' },
  { index: 10, pitchClass: 'A#', isBlack: true, defaultKey: 'j', fallbackMidi: 70, accentColor: '#c084fc' },
  { index: 11, pitchClass: 'B', isBlack: false, defaultKey: 'm', fallbackMidi: 71, accentColor: '#5eead4' }
]

export const GAME_MODE_ORDER: GameMode[] = ['4K', '7K', '12K', '4K-STAIR']

export const GAME_MODE_CONFIG = {
  '12K': {
    label: '12K',
    columnCount: 12,
    defaultKeys: ['z', 's', 'x', 'd', 'c', 'v', 'g', 'b', 'h', 'n', 'j', 'm'],
    layoutStyle: 'piano',
    defaultChordLimit: 2
  },
  '7K': {
    label: '7K',
    columnCount: 7,
    defaultKeys: ['d', 'f', 'g', 'h', 'j', 'k', 'l'],
    layoutStyle: 'white7',
    defaultChordLimit: 0
  },
    '4K': {
    label: '4K',
    columnCount: 4,
    defaultKeys: ['d', 'f', 'j', 'k'],
    layoutStyle: 'flat4',
    defaultChordLimit: 0
  },
  '4K-STAIR': {
    label: '4K-STAIR',
    columnCount: 4,
    defaultKeys: ['d', 'f', 'j', 'k'],
    layoutStyle: 'flat4',
    defaultChordLimit: 0
  }
} as const

export const ARPEGGIO_AUTO_CONFIG = {
  DEFAULT_THRESHOLD_MS: 100,
  MIN_THRESHOLD_MS: 0,
  MAX_THRESHOLD_MS: 300,
  STEP_MS: 10
} as const

export const CHORD_LIMIT_CONFIG = {
  AUTO: -1,
  UNLIMITED: 0,
  MIN_LIMIT: 1,
  MAX_LIMIT: 4
} as const

export const SCROLL_CONFIG = {
  MIN_APPROACH_MS: 250,
  MAX_APPROACH_MS: 1800,
  DEFAULT_APPROACH_MS: 750,
  STEP_MS: 25,
  REFERENCE_DISTANCE_PX: 640
} as const

export const JUDGMENT_WINDOWS_MS: Record<JudgmentType, number> = {
  MAX: 26,
  '300': 58,
  '200': 98,
  '100': 138,
  '50': 178,
  MISS: 215
}

export const JUDGMENT_SCORE_WEIGHT: Record<JudgmentType, number> = {
  MAX: 1.0,
  '300': 0.96,
  '200': 0.65,
  '100': 0.32,
  '50': 0.12,
  MISS: 0
}

export const JUDGMENT_ACC_WEIGHT: Record<JudgmentType, number> = {
  MAX: 1.0,
  '300': 1.0,
  '200': 2 / 3,
  '100': 1 / 3,
  '50': 1 / 6,
  MISS: 0
}

export const JUDGMENT_COLORS: Record<JudgmentType, string> = {
  MAX: '#fde047',
  '300': '#38bdf8',
  '200': '#4ade80',
  '100': '#a78bfa',
  '50': '#fb923c',
  MISS: '#f43f5e'
}

export const MIDI_IMPORT_CONFIG = {
  CHORD_MERGE_WINDOW_MS: 18,
  HOLD_NOTE_MIN_DURATION_MS: 320,
  LEAD_IN_MS: 1800,
  OUTRO_PAD_MS: 1400,
    MIN_MIDI_NOTE: 21,
  MAX_MIDI_NOTE: 108,
  MIN_TRACK_EVENTS: 8
} as const

export const AUDIO_CONFIG = {
  MAX_POLYPHONY: 48,
  DEFAULT_SAMPLE_RATE: 44100,
  ATTACK_SEC: 0.0035,
  RELEASE_SEC: 0.38,
  HIGH_NOTE_DAMPERLESS_MIDI: 89,
  HIGH_NOTE_RELEASE_SEC: 0.95,
  RETRIGGER_FADE_SEC: 0.032,
  DEFAULT_TAP_DURATION_MS: 520,
  MIN_SYNTH_DURATION_SEC: 1.4,
  MAX_SYNTH_DURATION_SEC: 3.6,
  HARMONIC_COUNT: 18,
  STRIKE_POINT_RATIO: 0.133,
  STEREO_SPREAD: 0.36,
  REVERB_DECAY_SEC: 1.45,
  REVERB_PRE_DELAY_SEC: 0.016,
  REVERB_WET_MIX: 0.22,
  PREWARM_BATCH_SIZE: 3,
  PREWARM_INTERVAL_MS: 16
} as const

export const BUILTIN_LIBRARY_CONFIG = {
  MANIFEST_FILE: 'builtin_manifest.json',
  SONG_PAGE_SIZE: 60,
  COVER_CACHE_LIMIT: 600,
  COVER_PALETTES: [
    { primary: '#2563eb', secondary: '#ec4899' },
    { primary: '#7c3aed', secondary: '#06b6d4' },
    { primary: '#db2777', secondary: '#f59e0b' },
    { primary: '#059669', secondary: '#38bdf8' }
  ]
} as const

export const SONG_CAROUSEL_CONFIG = {
  MAX_CURVE_INSET_PX: 64,
  CURVE_DISTANCE_EXPONENT: 1.45,
  SELECTED_INSET_REDUCTION_PX: 28,
  SUB_DIFF_INSET_PX: 28
} as const

export const BACKGROUND_PLAYBACK_CONFIG = {
  LOOKAHEAD_MS: 120,
  VOLUME_SCALE: 0.72
} as const

export const STORAGE_KEYS = {
  SETTINGS: 'premiano.settings.v1',
  IMPORTED_SONGS: 'premiano.importedSongs.v1',
  SCORES: 'premiano.scores.v1',
  PLAY_COUNTS: 'premiano.playCounts.v1'
} as const

export const DEFAULT_SETTINGS: GameSettings = {
  gameMode: '12K',
  keyBindings: LANES_12K.map((lane) => lane.defaultKey),
  approachTimeMs: SCROLL_CONFIG.DEFAULT_APPROACH_MS,
  masterVolume: 0.78,
  audioOffsetMs: 0,
  showKeyLabels: true,
  showNotePitchTag: true
}

export const PLAYER_PROFILE = {
  name: 'Premiano',
  countryCode: 'CN'
} as const
