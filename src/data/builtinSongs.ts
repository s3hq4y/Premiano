import { MIDI_IMPORT_CONFIG } from '@/config/gameConfig'
import type { ChartNote, SongDifficulty, SongItem } from '@/types/game'
import { generateCoverSvgDataUrl } from '@/utils/coverGenerator'
import { midiToLane, noteNameToMidi } from '@/utils/musicTheory'

interface StepNoteSpec {
  note: string | string[]
  beat: number
  beatsDuration?: number
  velocity?: number
}

function buildChartFromSteps(steps: StepNoteSpec[], bpm: number, idPrefix: string): ChartNote[] {
  const msPerBeat = 60000 / bpm
  const leadIn = MIDI_IMPORT_CONFIG.LEAD_IN_MS

  interface Expanded {
    midi: number
    timeMs: number
    durationMs: number
    velocity: number
  }

  const expanded: Expanded[] = []
  for (const s of steps) {
    const names = Array.isArray(s.note) ? s.note : [s.note]
    const timeMs = Math.round(leadIn + s.beat * msPerBeat)
    const rawDur = (s.beatsDuration ?? 0.25) * msPerBeat
    const durationMs = rawDur >= MIDI_IMPORT_CONFIG.HOLD_NOTE_MIN_DURATION_MS ? Math.round(rawDur) : 0
    for (const name of names) {
      expanded.push({
        midi: noteNameToMidi(name),
        timeMs,
        durationMs,
        velocity: s.velocity ?? 0.82
      })
    }
  }

  expanded.sort((a, b) => a.timeMs - b.timeMs || a.midi - b.midi)

  const notes: ChartNote[] = []
  const lastPerLane = new Map<number, ChartNote>()

  for (let i = 0; i < expanded.length; i++) {
    const item = expanded[i]
    const lane = midiToLane(item.midi)
    const prev = lastPerLane.get(lane)

    if (prev && Math.abs(item.timeMs - prev.timeMs) <= MIDI_IMPORT_CONFIG.CHORD_MERGE_WINDOW_MS) {
      if (!prev.midiNotes.includes(item.midi)) {
        prev.midiNotes.push(item.midi)
        prev.midiNotes.sort((a, b) => a - b)
      }
      prev.durationMs = Math.max(prev.durationMs, item.durationMs)
      continue
    }

    if (prev && prev.durationMs > 0 && item.timeMs <= prev.timeMs + prev.durationMs + 40) {
      prev.durationMs = Math.max(0, item.timeMs - prev.timeMs - 55)
      if (prev.durationMs < MIDI_IMPORT_CONFIG.HOLD_NOTE_MIN_DURATION_MS) {
        prev.durationMs = 0
      }
    }

    const cn: ChartNote = {
      id: `${idPrefix}_${i}_${lane}`,
      lane,
      timeMs: item.timeMs,
      durationMs: item.durationMs,
      midiNotes: [item.midi],
      velocity: item.velocity
    }
    lastPerLane.set(lane, cn)
    notes.push(cn)
  }

  return notes
}

function makeDifficulty(
  id: string,
  name: string,
  mapper: string,
  starRating: number,
  od: number,
  notes: ChartNote[]
): SongDifficulty {
  return {
    id,
    name,
    mapper,
    starRating,
    od,
    notes,
    tapCount: notes.filter((n) => n.durationMs === 0).length,
    holdCount: notes.filter((n) => n.durationMs > 0).length
  }
}

function createTwelveKeyDiagnosticSong(): SongItem {
  const bpm = 120
  const steps: StepNoteSpec[] = []

  const chromaticAsc = ['C4', 'C#4', 'D4', 'D#4', 'E4', 'F4', 'F#4', 'G4', 'G#4', 'A4', 'A#4', 'B4']
  chromaticAsc.forEach((n, idx) => {
    steps.push({ note: n, beat: idx * 0.5, beatsDuration: 0.35 })
  })

  const chromaticDesc = [...chromaticAsc].reverse()
  chromaticDesc.forEach((n, idx) => {
    steps.push({ note: n, beat: 7 + idx * 0.5, beatsDuration: 0.35 })
  })

  const octaveShowcase: StepNoteSpec[] = [
    { note: 'C3', beat: 14, beatsDuration: 0.4 },
    { note: 'C4', beat: 14.5, beatsDuration: 0.4 },
    { note: 'C5', beat: 15, beatsDuration: 0.4 },
    { note: 'C6', beat: 15.5, beatsDuration: 0.4 },
    { note: 'F#3', beat: 16.5, beatsDuration: 0.4 },
    { note: 'F#4', beat: 17, beatsDuration: 0.4 },
    { note: 'F#5', beat: 17.5, beatsDuration: 0.4 },
    { note: 'G3', beat: 18.5, beatsDuration: 0.4 },
    { note: 'G4', beat: 19, beatsDuration: 0.4 },
    { note: 'G5', beat: 19.5, beatsDuration: 0.4 }
  ]
  steps.push(...octaveShowcase)

  const pattern: StepNoteSpec[] = [
    { note: 'C4', beat: 21, beatsDuration: 0.25 },
    { note: 'C#4', beat: 21.5, beatsDuration: 0.25 },
    { note: 'D4', beat: 22, beatsDuration: 0.25 },
    { note: 'D#4', beat: 22.5, beatsDuration: 0.25 },
    { note: 'E4', beat: 23, beatsDuration: 0.25 },
    { note: 'F4', beat: 23.5, beatsDuration: 0.25 },
    { note: 'F#4', beat: 24, beatsDuration: 0.25 },
    { note: 'G4', beat: 24.5, beatsDuration: 0.25 },
    { note: 'G#4', beat: 25, beatsDuration: 0.25 },
    { note: 'A4', beat: 25.5, beatsDuration: 0.25 },
    { note: 'A#4', beat: 26, beatsDuration: 0.25 },
    { note: 'B4', beat: 26.5, beatsDuration: 0.25 },
    { note: ['C4', 'E4', 'G4', 'C5'], beat: 28, beatsDuration: 1.8, velocity: 0.92 },
    { note: ['D#4', 'G4', 'A#4'], beat: 30.5, beatsDuration: 1.4, velocity: 0.88 },
    { note: ['C4', 'E4', 'G4', 'B4'], beat: 32.5, beatsDuration: 2.0, velocity: 0.95 }
  ]
  steps.push(...pattern)

  const notes = buildChartFromSteps(steps, bpm, 'diag12k')
  const durationMs = notes[notes.length - 1].timeMs + notes[notes.length - 1].durationMs + MIDI_IMPORT_CONFIG.OUTRO_PAD_MS

  return {
    id: 'builtin_12k_test',
    title: '12K Chromatic & Octave Test',
    artist: 'Premiano Diagnostic Lab',
    sourceType: 'builtin',
    statusLabel: '内置',
    bpm,
    durationMs,
    playCount: 1208,
    favoriteCount: 94,
    accentColor: '#38bdf8',
    description: '12 键可用性专项测试曲：依次检验 7 白键 + 5 黑键触发、跨八度同轨音高保留以及长按和弦。',
    coverSvgDataUrl: generateCoverSvgDataUrl({
      title: '12K Diagnostic',
      subtitle: 'WHITE + BLACK KEYS • OCTAVE MAPPING',
      primaryColor: '#0284c7',
      secondaryColor: '#38bdf8',
      seed: 12
    }),
    difficulties: [
      makeDifficulty('builtin_12k_test_std', '[12K] Full Key Calibration', 'Premiano', 2.45, 7.0, notes)
    ]
  }
}

function createFurEliseSong(): SongItem {
  const bpm = 120

  const melodySteps: StepNoteSpec[] = [
    { note: 'E5', beat: 0 },
    { note: 'D#5', beat: 0.5 },
    { note: 'E5', beat: 1.0 },
    { note: 'D#5', beat: 1.5 },
    { note: 'E5', beat: 2.0 },
    { note: 'B4', beat: 2.5 },
    { note: 'D5', beat: 3.0 },
    { note: 'C5', beat: 3.5 },
    { note: 'A4', beat: 4.0, beatsDuration: 1.0 },

    { note: 'C4', beat: 5.0 },
    { note: 'E4', beat: 5.5 },
    { note: 'A4', beat: 6.0 },
    { note: 'B4', beat: 6.5, beatsDuration: 1.0 },

    { note: 'E4', beat: 7.5 },
    { note: 'G#4', beat: 8.0 },
    { note: 'B4', beat: 8.5 },
    { note: 'C5', beat: 9.0, beatsDuration: 1.0 },

    { note: 'E4', beat: 10.0 },
    { note: 'E5', beat: 10.5 },
    { note: 'D#5', beat: 11.0 },
    { note: 'E5', beat: 11.5 },
    { note: 'D#5', beat: 12.0 },
    { note: 'E5', beat: 12.5 },
    { note: 'B4', beat: 13.0 },
    { note: 'D5', beat: 13.5 },
    { note: 'C5', beat: 14.0 },
    { note: 'A4', beat: 14.5, beatsDuration: 1.0 },

    { note: 'C4', beat: 15.5 },
    { note: 'E4', beat: 16.0 },
    { note: 'A4', beat: 16.5 },
    { note: 'B4', beat: 17.0, beatsDuration: 1.0 },

    { note: 'E4', beat: 18.0 },
    { note: 'C5', beat: 18.5 },
    { note: 'B4', beat: 19.0 },
    { note: 'A4', beat: 19.5, beatsDuration: 1.1 },

    { note: 'B4', beat: 21.0 },
    { note: 'C5', beat: 21.5 },
    { note: 'D5', beat: 22.0 },
    { note: 'E5', beat: 22.5, beatsDuration: 1.0 },
    { note: 'G4', beat: 23.5 },
    { note: 'F5', beat: 24.0 },
    { note: 'E5', beat: 24.5 },
    { note: 'D5', beat: 25.0, beatsDuration: 1.0 },

    { note: 'F4', beat: 26.0 },
    { note: 'E5', beat: 26.5 },
    { note: 'D5', beat: 27.0 },
    { note: 'C5', beat: 27.5, beatsDuration: 1.0 },

    { note: 'E4', beat: 28.5 },
    { note: 'D5', beat: 29.0 },
    { note: 'C5', beat: 29.5 },
    { note: 'B4', beat: 30.0, beatsDuration: 1.0 },

    { note: 'E4', beat: 31.5 },
    { note: 'E5', beat: 32.0 },
    { note: 'D#5', beat: 32.5 },
    { note: 'E5', beat: 33.0 },
    { note: 'D#5', beat: 33.5 },
    { note: 'E5', beat: 34.0 },
    { note: 'B4', beat: 34.5 },
    { note: 'D5', beat: 35.0 },
    { note: 'C5', beat: 35.5 },
    { note: 'A4', beat: 36.0, beatsDuration: 1.0 },

    { note: 'C4', beat: 37.0 },
    { note: 'E4', beat: 37.5 },
    { note: 'A4', beat: 38.0 },
    { note: 'B4', beat: 38.5, beatsDuration: 1.0 },

    { note: 'E4', beat: 39.5 },
    { note: 'C5', beat: 40.0 },
    { note: 'B4', beat: 40.5 },
    { note: 'A4', beat: 41.0, beatsDuration: 2.2 }
  ]

  const bassSteps: StepNoteSpec[] = [
    { note: 'A2', beat: 4.0, beatsDuration: 1.5, velocity: 0.65 },
    { note: 'E3', beat: 4.5, velocity: 0.6 },
    { note: 'E2', beat: 6.5, beatsDuration: 1.5, velocity: 0.65 },
    { note: 'E3', beat: 7.0, velocity: 0.6 },
    { note: 'A2', beat: 9.0, beatsDuration: 1.5, velocity: 0.65 },
    { note: 'E3', beat: 9.5, velocity: 0.6 },

    { note: 'A2', beat: 14.5, beatsDuration: 1.5, velocity: 0.65 },
    { note: 'E3', beat: 15.0, velocity: 0.6 },
    { note: 'E2', beat: 17.0, beatsDuration: 1.5, velocity: 0.65 },
    { note: 'E3', beat: 17.5, velocity: 0.6 },
    { note: 'A2', beat: 19.5, beatsDuration: 1.5, velocity: 0.65 },

    { note: 'C3', beat: 22.5, beatsDuration: 1.5, velocity: 0.65 },
    { note: 'G3', beat: 23.0, velocity: 0.6 },
    { note: 'G2', beat: 25.0, beatsDuration: 1.5, velocity: 0.65 },
    { note: 'G3', beat: 25.5, velocity: 0.6 },
    { note: 'A2', beat: 27.5, beatsDuration: 1.5, velocity: 0.65 },
    { note: 'E3', beat: 28.0, velocity: 0.6 },
    { note: 'E2', beat: 30.0, beatsDuration: 1.5, velocity: 0.65 },

    { note: 'A2', beat: 36.0, beatsDuration: 1.5, velocity: 0.65 },
    { note: 'E3', beat: 36.5, velocity: 0.6 },
    { note: 'E2', beat: 38.5, beatsDuration: 1.5, velocity: 0.65 },
    { note: 'E3', beat: 39.0, velocity: 0.6 },
    { note: ['A2', 'E3'], beat: 41.0, beatsDuration: 2.2, velocity: 0.72 }
  ]

  const melodyNotes = buildChartFromSteps(melodySteps, bpm, 'elise_simple')
  const fullNotes = buildChartFromSteps([...melodySteps, ...bassSteps], bpm, 'elise_duo')

  const durationMs =
    fullNotes[fullNotes.length - 1].timeMs + fullNotes[fullNotes.length - 1].durationMs + MIDI_IMPORT_CONFIG.OUTRO_PAD_MS

  return {
    id: 'builtin_fur_elise',
    title: 'Für Elise (致爱丽丝)',
    artist: 'Ludwig van Beethoven',
    sourceType: 'builtin',
    statusLabel: '内置',
    bpm,
    durationMs,
    playCount: 4829,
    favoriteCount: 312,
    accentColor: '#f472b6',
    description: '经典钢琴小品《致爱丽丝》简易改编版，融合 D# / G# 黑键转换与跨八度旋律演奏。',
    coverSvgDataUrl: generateCoverSvgDataUrl({
      title: 'Für Elise',
      subtitle: 'LUDWIG VAN BEETHOVEN • PIANO',
      primaryColor: '#be185d',
      secondaryColor: '#f472b6',
      seed: 42
    }),
    difficulties: [
      makeDifficulty('builtin_fur_elise_simple', '[12K] Simple Piano', 'Premiano', 2.95, 7.5, melodyNotes),
      makeDifficulty('builtin_fur_elise_duo', '[12K] Two-Hand Arrangement', 'Premiano', 3.78, 8.0, fullNotes)
    ]
  }
}

export function getBuiltinSongs(): SongItem[] {
  return [createTwelveKeyDiagnosticSong(), createFurEliseSong()]
}
