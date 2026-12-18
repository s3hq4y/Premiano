import { describe, expect, test } from 'bun:test'
import fs from 'node:fs'
import { Midi } from '@tonejs/midi'
import { getBuiltinSongs } from '../src/data/builtinSongs'
import { parseMidiBufferToSong, parseMidiFileToSong } from '../src/engine/midiImporter'
import { generateHallImpulseChannels, synthesizePianoNoteSamples } from '../src/engine/pianoSynth'
import {
  getModeKeyboardLayout,
  getModeKeyBindings,
  getPianoKeyboardLayout,
  mapPitchClassToColumn
} from '../src/utils/musicTheory'
import {
  applyChartModifiers,
  extractAutoArpeggios,
  mergeColumnChords,
  normalizeColumnOverlaps,
  reduceChords
} from '../src/utils/chartModifier'
import { buildRuntimeChart, estimateStarRating, formatDifficultyName } from '../src/utils/chartRuntime'
import type { ChartNote, GameMode, ModState, SongDifficulty, SongItem } from '../src/types/game'

describe('Premiano 12K core logic', () => {
  test('builtin songs include 12K diagnostic and simple piano piece', () => {
    const songs = getBuiltinSongs()
    expect(songs.length).toBe(2)

    const diag = songs[0]
    const diagNotes = diag.difficulties[0].notes
    const coveredLanes = new Set(diagNotes.map((n) => n.lane))
    expect(coveredLanes.size).toBe(12)

    const cLaneMidis = new Set(diagNotes.filter((n) => n.lane === 0).flatMap((n) => n.midiNotes))
    expect(cLaneMidis.has(48)).toBe(true)
    expect(cLaneMidis.has(60)).toBe(true)
    expect(cLaneMidis.has(72)).toBe(true)
    expect(cLaneMidis.has(84)).toBe(true)

    const elise = songs[1]
    expect(elise.difficulties.length).toBe(2)
    expect(elise.difficulties[0].notes.length).toBeGreaterThan(50)
  })

  test('midiImporter maps cross-octave notes to same 12K lane while preserving real MIDI pitch', async () => {
    const midi = new Midi()
    const track = midi.addTrack()
    track.addNote({ midi: 48, time: 0.0, duration: 0.2 })
    track.addNote({ midi: 72, time: 0.5, duration: 0.2 })
    track.addNote({ midi: 61, time: 1.0, duration: 0.5 })
    track.addNote({ midi: 55, time: 1.5, duration: 0.2 })
    track.addNote({ midi: 67, time: 1.5, duration: 0.2 })

    const bytes = midi.toArray()
    const file = new File([bytes], 'test_cross_octave.mid', { type: 'audio/midi' })
    const song = await parseMidiFileToSong(file)

    expect(song.sourceType).toBe('imported')
    const notes = song.difficulties[0].notes
    expect(notes[0].lane).toBe(0)
    expect(notes[0].midiNotes).toEqual([48])
    expect(notes[1].lane).toBe(0)
    expect(notes[1].midiNotes).toEqual([72])
    expect(notes[2].lane).toBe(1)
    expect(notes[2].durationMs).toBeGreaterThanOrEqual(320)
    expect(notes[3].lane).toBe(7)
    expect(notes[3].midiNotes).toEqual([55, 67])
  })

  test('piano keyboard layout tiles 0..100% contiguously in normal and mirror modes', () => {
    for (const mirror of [false, true]) {
      const layout = getPianoKeyboardLayout(mirror)
      expect(layout.length).toBe(12)
      const sorted = [...layout].sort((a, b) => a.laneLeftPct - b.laneLeftPct)
      let cursor = 0
      for (const item of sorted) {
        expect(Math.abs(item.laneLeftPct - cursor)).toBeLessThan(0.001)
        cursor += item.laneWidthPct
      }
      expect(Math.abs(cursor - 100)).toBeLessThan(0.001)
    }
  })

  test('pianoSynth generates click-free, normalized physical piano waveforms across registers', () => {
    const sampleRate = 44100
    const lowSamples = synthesizePianoNoteSamples(36, sampleRate)
    const midSamples = synthesizePianoNoteSamples(60, sampleRate)
    const highSamples = synthesizePianoNoteSamples(96, sampleRate)

    expect(lowSamples.length).toBeGreaterThan(midSamples.length)
    expect(midSamples.length).toBeGreaterThan(highSamples.length)

    for (const buf of [lowSamples, midSamples, highSamples]) {
      let peak = 0
      for (let i = 0; i < buf.length; i++) {
        const v = buf[i]
        expect(Number.isFinite(v)).toBe(true)
        const av = Math.abs(v)
        if (av > peak) peak = av
      }
      expect(peak).toBeGreaterThan(0.55)
      expect(peak).toBeLessThanOrEqual(0.82)
      expect(Math.abs(buf[0])).toBeLessThan(1e-5)
      expect(Math.abs(buf[buf.length - 1])).toBeLessThan(1e-4)
    }
  })

  test('pianoSynth generates uncorrelated stereo hall impulse response', () => {
    const [left, right] = generateHallImpulseChannels(44100)
    expect(left.length).toBe(right.length)
    expect(left.length).toBeGreaterThan(44100)

    let diffSum = 0
    for (let i = 0; i < left.length; i++) {
      expect(Number.isFinite(left[i])).toBe(true)
      expect(Number.isFinite(right[i])).toBe(true)
      diffSum += Math.abs(left[i] - right[i])
    }
    expect(diffSum).toBeGreaterThan(10)
  })
})

describe('Premiano 内置曲库 (极品钢琴全量导入)', () => {
  test('builtin_manifest.json 索引了全部 4801 首曲目并含曲名/作者/星级', () => {
    const manifestPath = new URL('../public/builtin_manifest.json', import.meta.url)
    const entries = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as Array<{
      id: string
      title: string
      artist: string
      bpm: number
      star: number
      durationSec: number
      noteCount: number
      file: string
    }>

    expect(entries.length).toBe(4801)
    expect(new Set(entries.map((e) => e.id)).size).toBe(4801)

    for (const sample of entries.slice(0, 50)) {
      expect(sample.title.length).toBeGreaterThan(0)
      expect(sample.artist.length).toBeGreaterThan(0)
      expect(sample.bpm).toBeGreaterThanOrEqual(30)
      expect(sample.bpm).toBeLessThanOrEqual(260)
      expect(sample.star).toBeGreaterThanOrEqual(0)
      expect(sample.noteCount).toBeGreaterThan(0)
      expect(sample.file.endsWith('.mid')).toBe(true)
    }

    const named = entries.filter((e) => e.title.includes('命运交响曲'))
    expect(named.length).toBeGreaterThan(0)
    expect(named.some((e) => e.artist.includes('贝多芬'))).toBe(true)
  })

  test('导出的内置 MIDI 可被解析为 12K 谱面并保留真实音高', () => {
    const manifestPath = new URL('../public/builtin_manifest.json', import.meta.url)
    const entries = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as Array<{
      id: string
      title: string
      artist: string
      star: number
      file: string
    }>

    const sample = entries.find((e) => e.title.includes('卡农精简版')) ?? entries[0]
    const midiPath = new URL(`../public/${sample.file}`, import.meta.url)
    const buffer = fs.readFileSync(midiPath)
    const arrayBuffer = buffer.buffer.slice(
      buffer.byteOffset,
      buffer.byteOffset + buffer.byteLength
    ) as ArrayBuffer

    const song = parseMidiBufferToSong(arrayBuffer, {
      id: sample.id,
      title: sample.title,
      artist: sample.artist,
      sourceType: 'builtin',
      officialStar: sample.star
    })

    expect(song.title).toBe(sample.title)
    expect(song.artist).toBe(sample.artist)
    expect(song.sourceType).toBe('builtin')
    expect(song.builtinMidiFile).toBeUndefined()
    expect(song.difficulties.length).toBeGreaterThanOrEqual(1)

    const notes = song.difficulties[song.difficulties.length - 1].notes
    expect(notes.length).toBeGreaterThan(0)
    const laneSet = new Set(notes.map((n) => n.lane))
    expect(laneSet.size).toBeGreaterThan(1)
    for (const n of notes) {
      expect(n.lane).toBeGreaterThanOrEqual(0)
      expect(n.lane).toBeLessThanOrEqual(11)
      expect(n.midiNotes.length).toBeGreaterThan(0)
      for (const midi of n.midiNotes) {
        expect(midi).toBeGreaterThanOrEqual(21)
        expect(midi).toBeLessThanOrEqual(108)
      }
    }
  })
})

describe('Premiano multi-mode mapping and chart modifiers', () => {
  test('7K maps white keys to themselves and black keys onto middle white keys', () => {
    const expected = [0, 1, 1, 2, 2, 3, 4, 4, 5, 5, 6, 6]
    for (let pc = 0; pc < 12; pc++) {
      expect(mapPitchClassToColumn('7K', pc)).toBe(expected[pc])
    }
    const layout7 = getModeKeyboardLayout('7K', false)
    expect(layout7.length).toBe(7)
    expect(layout7.map((k) => k.pitchClass)).toEqual(['C', 'D', 'E', 'F', 'G', 'A', 'B'])
  })

  test('4K maps 12 pitch classes into 4 columns and tiles 0..100%', () => {
    const expected = [0, 0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3]
    for (let pc = 0; pc < 12; pc++) {
      expect(mapPitchClassToColumn('4K', pc)).toBe(expected[pc])
    }
    const layout4 = getModeKeyboardLayout('4K', false)
    expect(layout4.length).toBe(4)
    expect(layout4[0].laneLeftPct).toBe(0)
    expect(layout4[3].laneLeftPct + layout4[3].laneWidthPct).toBeCloseTo(100, 5)
  })

  test('4K-STAIR cycles pitch classes through 4 columns (pc % 4)', () => {
    const expected = [0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3]
    for (let pc = 0; pc < 12; pc++) {
      expect(mapPitchClassToColumn('4K-STAIR', pc)).toBe(expected[pc])
    }
    const layout = getModeKeyboardLayout('4K-STAIR', false)
    expect(layout.length).toBe(4)
    expect(layout.map((k) => k.pitchClass)).toEqual(['C', 'C#', 'D', 'D#'])
    expect(layout[0].laneLeftPct).toBe(0)
    expect(layout[3].laneLeftPct + layout[3].laneWidthPct).toBeCloseTo(100, 5)
  })

  test('formatDifficultyName handles 4K-STAIR prefix', () => {
    expect(formatDifficultyName('[12K] Test', '4K-STAIR')).toBe('[4K-STAIR] Test')
    expect(formatDifficultyName('[4K-STAIR] Test', '4K-STAIR')).toBe('[4K-STAIR] Test')
  })

  test('buildRuntimeChart merges same-column chords in 4K-STAIR', () => {
    const difficulty: SongDifficulty = {
      id: 'dstair',
      name: '[12K] Stair',
      mapper: 'test',
      starRating: 3,
      od: 6,
      // C(0), E(4), G#(8) all satisfy pc % 4 === 0 -> column 0.
      notes: [mk('c', 0, 60), mk('e', 5, 64), mk('g#', 10, 68)],
      tapCount: 3,
      holdCount: 0
    }
    const song = {
      id: 'sstair',
      title: 'Stair',
      artist: 'Test',
      sourceType: 'builtin',
      statusLabel: 'Builtin',
      bpm: 120,
      durationMs: 10000,
      playCount: 0,
      favoriteCount: 0,
      coverSvgDataUrl: '',
      difficulties: [difficulty]
    } as SongItem
    const mods = {
      autoPlay: false, noFail: false, mirror: false, holdOff: false, halfTime: false, daycore: false,
      noRelease: false, hardRock: false, suddenDeath: false, perfect: false, doubleTime: false,
      nightcore: false, fadeIn: false, hidden: false, cover: false, flashlight: false,
      accuracyChallenge: false, cinema: false, difficultyAdjust: false, difficultyAdjustWindowScale: 1,
      chordLimit: 0, arpeggioAutoMs: 0
    } as ModState
    const chart = buildRuntimeChart(difficulty, song, '4K-STAIR', mods)
    expect(chart.playerNotes.length).toBe(1)
    expect(chart.playerNotes[0].midiNotes).toEqual([60, 64, 68])
    expect(chart.tapCount).toBe(1)
    expect(chart.autoNotes.length).toBe(0)
    expect(chart.difficultyName).toBe('[4K-STAIR] Stair')
  })

  test('mode key bindings fall back to mode defaults when lengths mismatch', () => {
    expect(getModeKeyBindings('7K', ['d', 'f', 'g', 'h', 'j', 'k', 'l'])).toEqual([
      'd',
      'f',
      'g',
      'h',
      'j',
      'k',
      'l'
    ])
    expect(getModeKeyBindings('4K', ['z', 'x']).length).toBe(4)
    const modes: GameMode[] = ['4K', '7K', '12K']
    for (const m of modes) {
      expect(getModeKeyBindings(m, []).length).toBe(getModeKeyboardLayout(m, false).length)
    }
  })

  const mk = (id: string, timeMs: number, midi: number, durationMs = 0): ChartNote => ({
    id,
    lane: (midi % 12) as ChartNote['lane'],
    timeMs,
    durationMs,
    midiNotes: [midi],
    velocity: 0.8
  })

  test('reduceChords keeps bass and next-lowest note when chord exceeds limit', () => {
    const notes = [mk('a', 0, 60), mk('b', 1, 64), mk('c', 2, 67), mk('d', 3, 72)]
    const { kept, removed, reducedChordCount } = reduceChords(notes, 2, 18)
    expect(reducedChordCount).toBe(1)
    expect(kept.map((n) => n.id).sort()).toEqual(['a', 'b'])
    expect(removed.map((n) => n.id).sort()).toEqual(['c', 'd'])
  })

  test('reduceChords is a no-op when limit <= 0 or within limit', () => {
    const notes = [mk('a', 0, 60), mk('b', 1, 64)]
    expect(reduceChords(notes, 0, 18).removed.length).toBe(0)
    expect(reduceChords(notes, 2, 18).kept.length).toBe(2)
    expect(reduceChords(notes, 3, 18).removed.length).toBe(0)
  })

  test('extractAutoArpeggios keeps one player note per 16th note in dense runs', () => {
    const notes: ChartNote[] = []
    for (let i = 0; i <= 20; i++) {
      notes.push(mk(`n${i}`, i * 50, 60 + (i % 12)))
    }
    // 120 BPM -> quarter 500ms -> 16th 125ms. Player notes at 0,150,300,...,900.
    const { player, auto } = extractAutoArpeggios(notes, 100, 500)
    expect(player.map((n) => n.timeMs)).toEqual([0, 150, 300, 450, 600, 750, 900])
    expect(auto.length).toBe(14)
  })

  test('extractAutoArpeggios disabled when threshold is 0', () => {
    const notes = [mk('a', 0, 60), mk('b', 30, 62), mk('c', 60, 64)]
    const { player, auto } = extractAutoArpeggios(notes, 0, 500)
    expect(player.length).toBe(3)
    expect(auto.length).toBe(0)
  })

  test('applyChartModifiers puts chord-reduced notes and arpeggios into autoNotes', () => {
    const notes = [
      mk('a', 0, 60),
      mk('b', 1, 64),
      mk('c', 2, 67),
      mk('d', 3, 72),
      mk('e', 40, 62),
      mk('f', 80, 65)
    ]
    const result = applyChartModifiers(notes, {
      chordLimit: 2,
      chordWindowMs: 18,
      arpeggioThresholdMs: 100,
      beatMs: 500
    })
    expect(result.reducedChordCount).toBe(1)
    expect(result.playerNotes.length + result.autoNotes.length).toBe(notes.length)
    expect(result.playerNotes.map((n) => n.id)).toEqual(['a', 'b'])
    expect(result.autoNotes.map((n) => n.id).sort()).toEqual(['c', 'd', 'e', 'f'])
  })

  test('normalizeColumnOverlaps truncates holds conservatively and never mutates input', () => {
    const longHold = mk('h1', 0, 60, 2000)
    const next = mk('n1', 600, 72)
    const out = normalizeColumnOverlaps([longHold, next], 18, 55, 320)
    expect(out.length).toBe(2)
    expect(out[0].durationMs).toBe(545) // 600 - 0 - 55
    expect(longHold.durationMs).toBe(2000) // source untouched

    // Cut shorter than minHoldMs collapses the hold to a tap instead of deleting it.
    const shortHold = mk('h2', 0, 60, 2000)
    const out2 = normalizeColumnOverlaps([shortHold, mk('n2', 300, 72)], 18, 55, 320)
    expect(out2[0].durationMs).toBe(0)

    // Gap far enough apart leaves the hold intact.
    const out3 = normalizeColumnOverlaps([mk('h3', 0, 60, 2000), mk('n3', 3000, 72)], 18, 55, 320)
    expect(out3[0].durationMs).toBe(2000)
  })

  test('mergeColumnChords folds same-column notes inside the chord window into one multi-pitch note', () => {
    // Same column after remap: both notes use lane 0, offset 8ms apart.
    const c = mk('c', 0, 60)
    const d = mk('d', 8, 72)
    const merged = mergeColumnChords([c, d], 18)
    expect(merged.length).toBe(1)
    expect(merged[0].midiNotes).toEqual([60, 72])
    expect(c.midiNotes).toEqual([60]) // source untouched
    // Outside the window stays separate.
    expect(mergeColumnChords([mk('a', 0, 60), mk('b', 40, 72)], 18).length).toBe(2)
  })

  test('buildRuntimeChart merges same-column chords in 4K so one press covers all pitches', () => {
    const difficulty: SongDifficulty = {
      id: 'd4k',
      name: '[12K] Collapsed',
      mapper: 'test',
      starRating: 3,
      od: 6,
      // C(0), C#(1), D(2) all map to 4K column 0; E(4) maps to column 1.
      notes: [mk('c', 0, 60), mk('c#', 5, 61), mk('d', 10, 62)],
      tapCount: 3,
      holdCount: 0
    }
    const song = {
      id: 's4k',
      title: 'Collapsed',
      artist: 'Test',
      sourceType: 'builtin',
      statusLabel: 'Builtin',
      bpm: 120,
      durationMs: 10000,
      playCount: 0,
      favoriteCount: 0,
      coverSvgDataUrl: '',
      difficulties: [difficulty]
    } as SongItem
    const mods = {
      autoPlay: false, noFail: false, mirror: false, holdOff: false, halfTime: false, daycore: false,
      noRelease: false, hardRock: false, suddenDeath: false, perfect: false, doubleTime: false,
      nightcore: false, fadeIn: false, hidden: false, cover: false, flashlight: false,
      accuracyChallenge: false, cinema: false, difficultyAdjust: false, difficultyAdjustWindowScale: 1,
      chordLimit: 0, arpeggioAutoMs: 0
    } as ModState
    const chart = buildRuntimeChart(difficulty, song, '4K', mods)
    // All three pitch classes (C, C#, D) map to 4K column 0 and merge into one note.
    expect(chart.playerNotes.length).toBe(1)
    expect(chart.playerNotes[0].midiNotes).toEqual([60, 61, 62])
    expect(chart.tapCount).toBe(1)
    expect(chart.autoNotes.length).toBe(0)
    expect(difficulty.notes.length).toBe(3)
  })

  test('buildRuntimeChart recalculates name, stars and counts excluding auto notes', () => {
    const notes: ChartNote[] = []
    for (let i = 0; i < 40; i++) {
      notes.push(mk(`n${i}`, i * 50, 60 + (i % 12)))
    }
    const difficulty: SongDifficulty = {
      id: 'd1',
      name: '[12K] Dense Test',
      mapper: 'test',
      starRating: 9.5,
      od: 8,
      notes,
      tapCount: notes.length,
      holdCount: 0
    }
    const song = {
      id: 's1',
      title: 'Synthetic',
      artist: 'Test',
      sourceType: 'builtin',
      statusLabel: 'Builtin',
      bpm: 120,
      durationMs: 10000,
      playCount: 0,
      favoriteCount: 0,
      coverSvgDataUrl: '',
      difficulties: [difficulty]
    } as SongItem
    const mods = {
      autoPlay: false, noFail: false, mirror: false, holdOff: false, halfTime: false, daycore: false,
      noRelease: false, hardRock: false, suddenDeath: false, perfect: false, doubleTime: false,
      nightcore: false, fadeIn: false, hidden: false, cover: false, flashlight: false,
      accuracyChallenge: false, cinema: false, difficultyAdjust: false, difficultyAdjustWindowScale: 1,
      chordLimit: -1, arpeggioAutoMs: 100
    } as ModState

    const chart = buildRuntimeChart(difficulty, song, '7K', mods)
    expect(chart.difficultyName).toBe(formatDifficultyName(difficulty.name, '7K'))
    expect(chart.difficultyName).toBe('[7K] Dense Test')
    expect(chart.difficultyName).not.toContain('[12K]')
    expect(chart.autoNotes.length).toBeGreaterThan(0)
    expect(chart.playerNotes.length).toBeLessThan(notes.length)
    expect(chart.tapCount + chart.holdCount).toBe(chart.playerNotes.length)
    expect(chart.tapCount).toBe(chart.playerNotes.filter((n) => n.durationMs === 0).length)
    expect(chart.starRating).toBe(estimateStarRating(chart.playerNotes, Math.max(4000, song.durationMs)))

    // Disabling dense auto play yields the full chart as player notes.
    const off = buildRuntimeChart(difficulty, song, '12K', { ...mods, arpeggioAutoMs: 0 })
    expect(off.autoNotes.length).toBe(0)
    expect(off.tapCount + off.holdCount).toBe(notes.length)

    // Source difficulty data stays intact after building in every mode.
    expect(difficulty.notes.length).toBe(40)
    expect(difficulty.notes.every((n) => n.durationMs === 0)).toBe(true)
  })
})