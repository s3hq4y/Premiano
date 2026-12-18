import { describe, expect, test } from 'bun:test'
import { Midi } from '@tonejs/midi'
import { getBuiltinSongs } from '../src/data/builtinSongs'
import { parseMidiFileToSong } from '../src/engine/midiImporter'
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
})
