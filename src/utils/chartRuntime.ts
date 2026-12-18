import type { ChartNote, GameMode, ModState, SongDifficulty, SongItem } from '@/types/game'
import { GAME_MODE_CONFIG, MIDI_IMPORT_CONFIG } from '@/config/gameConfig'
import { mapPitchClassToColumn } from '@/utils/musicTheory'
import { applyChartModifiers, mergeColumnChords, normalizeColumnOverlaps } from '@/utils/chartModifier'

export interface RuntimeChart {
  /** Notes the player must hit (includes auto-played arpeggio/chord-reduced notes removed). */
  playerNotes: ChartNote[]
  /** Notes auto-played for the player (chord reduction + dense arpeggio). */
  autoNotes: ChartNote[]
  tapCount: number
  holdCount: number
  totalUnits: number
  starRating: number
  difficultyName: string
}

export function estimateStarRating(notes: ChartNote[], totalMs: number): number {
  if (notes.length === 0) return 1.0
  const activeSeconds = Math.max(4, totalMs / 1000)
  const avgNps = notes.length / activeSeconds
  let peakNps = 0
  let left = 0
  for (let right = 0; right < notes.length; right++) {
    while (notes[right].timeMs - notes[left].timeMs > 1000) {
      left++
    }
    peakNps = Math.max(peakNps, right - left + 1)
  }
  const raw = 0.9 + avgNps * 0.42 + peakNps * 0.18
  return Number(Math.max(1.0, Math.min(9.9, raw)).toFixed(2))
}

export function stripModePrefix(name: string): string {
  return name.replace(/^\s*\[\d+K(?:-[A-Z]+)?\]\s*/i, '')
}

export function formatDifficultyName(name: string, mode: GameMode): string {
  return `[${mode}] ${stripModePrefix(name)}`
}

export function mapNotesToMode(notes: ChartNote[], mode: GameMode): ChartNote[] {
  if (mode === '12K') return notes
  return notes.map((n) => ({
    ...n,
    lane: mapPitchClassToColumn(mode, n.lane) as ChartNote['lane']
  }))
}

export function buildRuntimeChart(
  difficulty: SongDifficulty,
  song: SongItem,
  mode: GameMode,
  mods: ModState
): RuntimeChart {
  const modeConfig = GAME_MODE_CONFIG[mode]
  const mapped = mapNotesToMode(difficulty.notes, mode)
  // 4K-M / 4K-S / 7K collapse several pitch classes into one column; fold same-column
  // notes inside the chord window so one key press covers the whole chord.
  const merged =
    mode === '12K' ? mapped : mergeColumnChords(mapped, MIDI_IMPORT_CONFIG.CHORD_MERGE_WINDOW_MS)
  const normalized = normalizeColumnOverlaps(
    merged,
    MIDI_IMPORT_CONFIG.CHORD_MERGE_WINDOW_MS,
    55,
    MIDI_IMPORT_CONFIG.HOLD_NOTE_MIN_DURATION_MS
  )
  const chordLimit = mods.chordLimit === -1 ? modeConfig.defaultChordLimit : mods.chordLimit
  const modified = applyChartModifiers(normalized, {
    chordLimit,
    chordWindowMs: MIDI_IMPORT_CONFIG.CHORD_MERGE_WINDOW_MS,
    arpeggioThresholdMs: mods.arpeggioAutoMs,
    beatMs: 60000 / Math.max(20, song.bpm)
  })

  const playerNotes = modified.playerNotes
  const tapCount = playerNotes.filter((n) => n.durationMs === 0).length
  const holdCount = playerNotes.filter((n) => n.durationMs > 0).length
  const totalUnits = playerNotes.reduce(
    (sum, n) => sum + (!mods.holdOff && n.durationMs > 0 ? 2 : 1),
    0
  )
  const starRating = estimateStarRating(playerNotes, Math.max(4000, song.durationMs))

  return {
    playerNotes,
    autoNotes: modified.autoNotes,
    tapCount,
    holdCount,
    totalUnits,
    starRating,
    difficultyName: formatDifficultyName(difficulty.name, mode)
  }
}
