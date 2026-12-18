import { describe, expect, test } from 'bun:test'
import { Midi } from '@tonejs/midi'
import { getBuiltinSongs } from '../src/data/builtinSongs'
import { parseMidiFileToSong } from '../src/engine/midiImporter'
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
