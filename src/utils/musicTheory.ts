import type { GameMode, GradeType, LaneIndex } from '@/types/game'
import { GAME_MODE_CONFIG, LANES_12K } from '@/config/gameConfig'

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

export function midiToFrequency(midiNote: number): number {
  return 440 * Math.pow(2, (midiNote - 69) / 12)
}

export function midiToLane(midiNote: number): LaneIndex {
  const mod = ((midiNote % 12) + 12) % 12
  return mod as LaneIndex
}

export function midiToNoteName(midiNote: number): string {
  const pitch = NOTE_NAMES[((midiNote % 12) + 12) % 12]
  const octave = Math.floor(midiNote / 12) - 1
  return `${pitch}${octave}`
}

export function noteNameToMidi(name: string): number {
  const match = /^([A-Ga-g])(#|b)?(-?\d+)$/.exec(name.trim())
  if (!match) return 60
  const [, rawLetter, accidental, octaveStr] = match
  const baseMap: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
  let semitone = baseMap[rawLetter.toUpperCase()] ?? 0
  if (accidental === '#') semitone += 1
  if (accidental === 'b') semitone -= 1
  const octave = Number.parseInt(octaveStr, 10)
  return (octave + 1) * 12 + semitone
}

export function normalizeKeyInput(rawKey: string): string {
  if (rawKey === ' ') return 'space'
  return rawKey.toLowerCase()
}

export function formatKeyLabel(key: string): string {
  if (!key) return '?'
  if (key === 'space') return '␣'
  if (key.length === 1) return key.toUpperCase()
  const aliases: Record<string, string> = {
    arrowup: '↑',
    arrowdown: '↓',
    arrowleft: '←',
    arrowright: '→',
    enter: '↵',
    backspace: '⌫',
    tab: '⇥'
  }
  return aliases[key] ?? key.slice(0, 4).toUpperCase()
}

export function formatDurationMs(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000))
  const min = Math.floor(totalSec / 60)
  const sec = totalSec % 60
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
}

export function calculateGrade(accuracy: number, hasMiss: boolean): GradeType {
  if (accuracy >= 100 && !hasMiss) return 'SS'
  if (accuracy >= 95) return 'S'
  if (accuracy >= 90) return 'A'
  if (accuracy >= 80) return 'B'
  if (accuracy >= 70) return 'C'
  return 'D'
}

export function approachMsToSpeedRating(approachTimeMs: number): number {
  // Maps 1800ms..250ms to an intuitive osu!mania-like scroll speed display (e.g. 5..36)
  return Number((9000 / Math.max(200, approachTimeMs)).toFixed(1))
}

export function getLaneInfo(lane: LaneIndex) {
  return LANES_12K[lane]
}

export interface PianoKeyGeometry {
  lane: LaneIndex
  isBlack: boolean
  laneLeftPct: number
  laneWidthPct: number
  keyLeftPct: number
  keyWidthPct: number
  pitchClass: string
}

export const PIANO_BLACK_KEY_WIDTH_PCT = 7.2

export function getPianoKeyboardLayout(mirror = false): PianoKeyGeometry[] {
  const w = 100 / 7
  const b = PIANO_BLACK_KEY_WIDTH_PCT
  const halfB = b / 2

  const raw: PianoKeyGeometry[] = [
    { lane: 0, isBlack: false, laneLeftPct: 0, laneWidthPct: w - halfB, keyLeftPct: 0, keyWidthPct: w, pitchClass: 'C' },
    { lane: 1, isBlack: true, laneLeftPct: w - halfB, laneWidthPct: b, keyLeftPct: w - halfB, keyWidthPct: b, pitchClass: 'C#' },
    { lane: 2, isBlack: false, laneLeftPct: w + halfB, laneWidthPct: w - b, keyLeftPct: w, keyWidthPct: w, pitchClass: 'D' },
    { lane: 3, isBlack: true, laneLeftPct: 2 * w - halfB, laneWidthPct: b, keyLeftPct: 2 * w - halfB, keyWidthPct: b, pitchClass: 'D#' },
    { lane: 4, isBlack: false, laneLeftPct: 2 * w + halfB, laneWidthPct: w - halfB, keyLeftPct: 2 * w, keyWidthPct: w, pitchClass: 'E' },
    { lane: 5, isBlack: false, laneLeftPct: 3 * w, laneWidthPct: w - halfB, keyLeftPct: 3 * w, keyWidthPct: w, pitchClass: 'F' },
    { lane: 6, isBlack: true, laneLeftPct: 4 * w - halfB, laneWidthPct: b, keyLeftPct: 4 * w - halfB, keyWidthPct: b, pitchClass: 'F#' },
    { lane: 7, isBlack: false, laneLeftPct: 4 * w + halfB, laneWidthPct: w - b, keyLeftPct: 4 * w, keyWidthPct: w, pitchClass: 'G' },
    { lane: 8, isBlack: true, laneLeftPct: 5 * w - halfB, laneWidthPct: b, keyLeftPct: 5 * w - halfB, keyWidthPct: b, pitchClass: 'G#' },
    { lane: 9, isBlack: false, laneLeftPct: 5 * w + halfB, laneWidthPct: w - b, keyLeftPct: 5 * w, keyWidthPct: w, pitchClass: 'A' },
    { lane: 10, isBlack: true, laneLeftPct: 6 * w - halfB, laneWidthPct: b, keyLeftPct: 6 * w - halfB, keyWidthPct: b, pitchClass: 'A#' },
    { lane: 11, isBlack: false, laneLeftPct: 6 * w + halfB, laneWidthPct: w - halfB, keyLeftPct: 6 * w, keyWidthPct: w, pitchClass: 'B' }
  ]

  if (!mirror) return raw

  return raw.map((item) => ({
    ...item,
    laneLeftPct: 100 - item.laneLeftPct - item.laneWidthPct,
    keyLeftPct: 100 - item.keyLeftPct - item.keyWidthPct
  }))
}

const MODE_7K_PITCH_CLASSES = ['C', 'D', 'E', 'F', 'G', 'A', 'B']
const MODE_4K_PITCH_CLASSES = ['C', 'D#', 'F#', 'A']
const MODE_STAIR_PITCH_CLASSES = ['C', 'C#', 'D', 'D#']

/** Maps a 12K pitch class (0..11) to a display column in the given mode. */
export function mapPitchClassToColumn(mode: GameMode, pitchClass: number): number {
  const pc = ((pitchClass % 12) + 12) % 12
  if (mode === '12K') return pc
  if (mode === '7K') {
    // White keys map to themselves; black keys map onto adjacent middle white keys.
    const map: Record<number, number> = {
      0: 0,
      1: 1,
      2: 1,
      3: 2,
      4: 2,
      5: 3,
      6: 4,
      7: 4,
      8: 5,
      9: 5,
      10: 6,
      11: 6
    }
    return map[pc]
  }
  if (mode === '4K-STAIR') {
    // Stair: pitch classes cycle through the 4 columns (C E G# | C# F A | D F# A# | D# G B).
    return pc % 4
  }
  // 4K: 12 pitch classes split into 4 groups of 3.
  return Math.min(3, Math.floor(pc / 3))
}

export function getModeColumnPitchClass(mode: GameMode, column: number): string {
  if (mode === '12K') return LANES_12K[column % 12].pitchClass
  if (mode === '7K') return MODE_7K_PITCH_CLASSES[column % 7]
  if (mode === '4K-STAIR') return MODE_STAIR_PITCH_CLASSES[column % 4]
  return MODE_4K_PITCH_CLASSES[column % 4]
}

export function getModeColumnFallbackMidi(mode: GameMode, column: number): number {
  const pc = getModeColumnPitchClass(mode, column)
  const idx = LANES_12K.findIndex((l) => l.pitchClass === pc)
  return idx >= 0 ? LANES_12K[idx].fallbackMidi : 60 + column
}

export function getModeKeyboardLayout(mode: GameMode, mirror = false): PianoKeyGeometry[] {
  if (mode === '12K') return getPianoKeyboardLayout(mirror)
  const cols = GAME_MODE_CONFIG[mode].columnCount
  const w = 100 / cols
  const raw: PianoKeyGeometry[] = []
  for (let c = 0; c < cols; c++) {
    raw.push({
      lane: c as LaneIndex,
      isBlack: false,
      laneLeftPct: c * w,
      laneWidthPct: w,
      keyLeftPct: c * w,
      keyWidthPct: w,
      pitchClass: getModeColumnPitchClass(mode, c)
    })
  }
  if (!mirror) return raw
  return raw.map((item) => ({
    ...item,
    laneLeftPct: 100 - item.laneLeftPct - item.laneWidthPct,
    keyLeftPct: 100 - item.keyLeftPct - item.keyWidthPct
  }))
}

/** Returns the effective key bindings for a mode, falling back to mode defaults if lengths mismatch. */
export function getModeKeyBindings(mode: GameMode, existing: string[]): string[] {
  const cols = GAME_MODE_CONFIG[mode].columnCount
  if (existing.length === cols) return existing
  return [...GAME_MODE_CONFIG[mode].defaultKeys]
}
