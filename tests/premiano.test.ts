import { describe, expect, test } from 'bun:test'
import fs from 'node:fs'
import { Midi } from '@tonejs/midi'
import { getBuiltinSongs } from '../src/data/builtinSongs'
import { parseMidiBufferToSong, parseMidiFileToSong } from '../src/engine/midiImporter'
import { generateHallImpulseChannels, synthesizePianoNoteSamples } from '../src/engine/pianoSynth'
import { getPianoKeyboardLayout } from '../src/utils/musicTheory'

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