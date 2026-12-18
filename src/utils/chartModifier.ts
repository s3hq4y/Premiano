import type { ChartNote } from '@/types/game'

export interface ChartModifierOptions {
  /** Max notes allowed in one chord. 0 = unlimited, -1 = use mode default. */
  chordLimit: number
  chordWindowMs: number
  /** Notes whose gap to the previous note is below this become auto-played. 0 = off. */
  arpeggioThresholdMs: number
  /** Quarter-note duration derived from BPM; at least one player note is kept per 16th note. */
  beatMs: number
}

const ARPEGGIO_SUBDIVISION = 4

export interface ChartModifierResult {
  playerNotes: ChartNote[]
  autoNotes: ChartNote[]
  reducedChordCount: number
  autoArpeggioCount: number
}

/** Merge notes that landed in the same column within the chord window after a mode remap. */
export function mergeColumnChords(notes: ChartNote[], chordWindowMs: number): ChartNote[] {
  const sorted = notes.map((n) => ({ ...n, midiNotes: [...n.midiNotes] })).sort((a, b) => a.timeMs - b.timeMs || a.midiNotes[0] - b.midiNotes[0])
  const result: ChartNote[] = []
  const lastByLane = new Map<number, ChartNote>()
  for (const n of sorted) {
    const prev = lastByLane.get(n.lane)
    if (prev && Math.abs(n.timeMs - prev.timeMs) <= chordWindowMs) {
      for (const m of n.midiNotes) {
        if (!prev.midiNotes.includes(m)) prev.midiNotes.push(m)
      }
      prev.midiNotes.sort((a, b) => a - b)
      prev.velocity = Math.max(prev.velocity, n.velocity)
      prev.durationMs = Math.max(prev.durationMs, n.durationMs)
      continue
    }
    result.push(n)
    lastByLane.set(n.lane, n)
  }
  return result
}

/** Conservative overlap resolution: truncate holds that overlap later notes in the same column. */
export function normalizeColumnOverlaps(
  notes: ChartNote[],
  chordWindowMs: number,
  gapMs: number,
  minHoldMs: number
): ChartNote[] {
  // Clone every note so truncation never mutates the source difficulty data.
  const sorted = notes.map((n) => ({ ...n })).sort((a, b) => a.timeMs - b.timeMs)
  const result: ChartNote[] = []
  const lastByLane = new Map<number, ChartNote>()
  for (const n of sorted) {
    const prev = lastByLane.get(n.lane)
    if (prev && prev.durationMs > 0 && n.timeMs > prev.timeMs) {
      if (n.timeMs <= prev.timeMs + prev.durationMs + gapMs) {
        const cut = n.timeMs - prev.timeMs - gapMs
        prev.durationMs = cut >= minHoldMs ? cut : 0
      }
    }
    result.push(n)
    lastByLane.set(n.lane, n)
  }
  return result
}

function notePriority(a: ChartNote, b: ChartNote): number {
  const aMin = a.midiNotes.length ? Math.min(...a.midiNotes) : 0
  const bMin = b.midiNotes.length ? Math.min(...b.midiNotes) : 0
  // Lowest pitch (root/bass) wins.
  if (aMin !== bMin) return aMin - bMin
  const aMax = a.midiNotes.length ? Math.max(...a.midiNotes) : 0
  const bMax = b.midiNotes.length ? Math.max(...b.midiNotes) : 0
  // Highest pitch (melody) next.
  if (aMax !== bMax) return bMax - aMax
  if (a.velocity !== b.velocity) return b.velocity - a.velocity
  if (a.durationMs !== b.durationMs) return b.durationMs - a.durationMs
  return a.timeMs - b.timeMs
}

export function reduceChords(
  notes: ChartNote[],
  chordLimit: number,
  chordWindowMs: number
): { kept: ChartNote[]; removed: ChartNote[]; reducedChordCount: number } {
  if (chordLimit <= 0) return { kept: notes, removed: [], reducedChordCount: 0 }
  const sorted = [...notes].sort((a, b) => a.timeMs - b.timeMs)
  const kept: ChartNote[] = []
  const removed: ChartNote[] = []
  let reducedChordCount = 0
  let i = 0
  while (i < sorted.length) {
    const group: ChartNote[] = [sorted[i]]
    let j = i + 1
    while (j < sorted.length && sorted[j].timeMs - sorted[i].timeMs <= chordWindowMs) {
      group.push(sorted[j])
      j++
    }
    if (group.length > chordLimit) {
      reducedChordCount++
      const ranked = [...group].sort(notePriority)
      const winners = new Set(ranked.slice(0, chordLimit).map((n) => n))
      for (const n of group) {
        if (winners.has(n)) kept.push(n)
        else removed.push(n)
      }
    } else {
      kept.push(...group)
    }
    i = j
  }
  kept.sort((a, b) => a.timeMs - b.timeMs)
  return { kept, removed, reducedChordCount }
}

export function extractAutoArpeggios(
  notes: ChartNote[],
  thresholdMs: number,
  beatMs: number,
  chordToleranceMs = 0
): { player: ChartNote[]; auto: ChartNote[] } {
  if (thresholdMs <= 0) return { player: notes, auto: [] }
  const sorted = [...notes].sort((a, b) => a.timeMs - b.timeMs)
  const player: ChartNote[] = []
  const auto: ChartNote[] = []
  const beat = (beatMs > 0 ? beatMs : 500) / ARPEGGIO_SUBDIVISION
  let prevTime: number | null = null
  let lastPlayerTime: number | null = null
  for (const n of sorted) {
    const gap = prevTime === null ? Infinity : n.timeMs - prevTime
    if (gap >= thresholdMs) {
      player.push(n)
      lastPlayerTime = n.timeMs
    } else {
      const sincePlayer = lastPlayerTime === null ? Infinity : n.timeMs - lastPlayerTime
      // Keep at least one player note per 16th note, and preserve chord mates
      // that fall inside the chord tolerance window.
      if (sincePlayer >= beat || sincePlayer <= Math.max(0, chordToleranceMs)) {
        player.push(n)
        lastPlayerTime = n.timeMs
      } else {
        auto.push(n)
      }
    }
    prevTime = n.timeMs
  }
  return { player, auto }
}

export function applyChartModifiers(
  notes: ChartNote[],
  options: ChartModifierOptions
): ChartModifierResult {
  const { kept, removed, reducedChordCount } = reduceChords(
    notes,
    options.chordLimit,
    options.chordWindowMs
  )
  const { player, auto } = extractAutoArpeggios(
    kept,
    options.arpeggioThresholdMs,
    options.beatMs,
    options.chordWindowMs
  )
  return {
    playerNotes: player,
    autoNotes: [...removed, ...auto],
    reducedChordCount,
    autoArpeggioCount: auto.length
  }
}
