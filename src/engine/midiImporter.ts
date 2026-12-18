import { Midi } from '@tonejs/midi'
import { BUILTIN_LIBRARY_CONFIG, MIDI_IMPORT_CONFIG } from '@/config/gameConfig'
import type { ChartNote, LaneIndex, SongDifficulty, SongItem } from '@/types/game'
import { generateCoverSvgDataUrl } from '@/utils/coverGenerator'
import { midiToLane } from '@/utils/musicTheory'

interface RawMidiEvent {
  midi: number
  timeMs: number
  durationMs: number
  velocity: number
}

export interface MidiSongOptions {
  id: string
  title: string
  artist: string
  sourceType?: 'builtin' | 'imported'
  statusLabel?: string
  description?: string
  officialStar?: number
  playCount?: number
  favoriteCount?: number
}

function estimateStarRating(notes: ChartNote[], totalMs: number): number {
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

function buildChartNotesFromRaw(
  events: RawMidiEvent[],
  prefix: string,
  baseTimeMs?: number
): ChartNote[] {
  if (events.length === 0) return []
  const sorted = [...events].sort((a, b) => a.timeMs - b.timeMs || a.midi - b.midi)
  const anchorTimeMs = baseTimeMs ?? sorted[0].timeMs
  const leadIn = MIDI_IMPORT_CONFIG.LEAD_IN_MS

  const normalized = sorted.map((ev) => ({
    ...ev,
    timeMs: Math.round(ev.timeMs - anchorTimeMs + leadIn)
  }))

  const perLaneLast = new Map<LaneIndex, ChartNote>()
  const result: ChartNote[] = []

  for (let i = 0; i < normalized.length; i++) {
    const ev = normalized[i]
    const lane = midiToLane(ev.midi)
    const isHold = ev.durationMs >= MIDI_IMPORT_CONFIG.HOLD_NOTE_MIN_DURATION_MS
    const noteDuration = isHold ? Math.round(ev.durationMs) : 0
    const prev = perLaneLast.get(lane)

    if (prev && Math.abs(ev.timeMs - prev.timeMs) <= MIDI_IMPORT_CONFIG.CHORD_MERGE_WINDOW_MS) {
      if (!prev.midiNotes.includes(ev.midi)) {
        prev.midiNotes.push(ev.midi)
        prev.midiNotes.sort((a, b) => a - b)
      }
      prev.velocity = Math.max(prev.velocity, ev.velocity)
      prev.durationMs = Math.max(prev.durationMs, noteDuration)
      continue
    }

    if (prev && prev.durationMs > 0 && ev.timeMs <= prev.timeMs + prev.durationMs + 45) {
      prev.durationMs = Math.max(0, ev.timeMs - prev.timeMs - 55)
      if (prev.durationMs < MIDI_IMPORT_CONFIG.HOLD_NOTE_MIN_DURATION_MS) {
        prev.durationMs = 0
      }
    }

    const chartNote: ChartNote = {
      id: `${prefix}_${i}_${lane}`,
      lane,
      timeMs: ev.timeMs,
      durationMs: noteDuration,
      midiNotes: [ev.midi],
      velocity: ev.velocity
    }
    perLaneLast.set(lane, chartNote)
    result.push(chartNote)
  }

  return result
}

function subtractEvents(allEvents: RawMidiEvent[], selectedEvents: RawMidiEvent[]): RawMidiEvent[] {
  const selected = new Set(selectedEvents)
  return allEvents.filter((ev) => !selected.has(ev))
}

function hashSeed(text: string): number {
  let h = 17
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0
  return h
}

function decodeHeaderName(raw: string): string {
  if (!raw) return ''
  const trimmed = raw.trim()
  if (!trimmed) return ''
  if (/[\x00-\x1f\x7f]/.test(trimmed)) return ''

  try {
    if (/[\x80-\xff]/.test(trimmed)) {
      const decoded = new TextDecoder('utf-8', { fatal: true }).decode(
        Uint8Array.from(trimmed, (c) => c.charCodeAt(0) & 0xff)
      )
      return decoded.trim()
    }
  } catch {
    return ''
  }
  return trimmed
}

export function parseMidiBufferToSong(buffer: ArrayBuffer, opts: MidiSongOptions): SongItem {
  const midi = new Midi(buffer)
  const bpm = Math.round(midi.header.tempos[0]?.bpm ?? 120)

  const pitchedEvents: RawMidiEvent[] = []
  const allEvents: RawMidiEvent[] = []
  const trackBuckets: Array<{ label: string; events: RawMidiEvent[] }> = []

  midi.tracks.forEach((track, trackIndex) => {
    const isPercussion = track.channel === 9
    const trackEvents: RawMidiEvent[] = []
    for (const note of track.notes) {
      if (note.midi < MIDI_IMPORT_CONFIG.MIN_MIDI_NOTE || note.midi > MIDI_IMPORT_CONFIG.MAX_MIDI_NOTE) {
        continue
      }
      const ev: RawMidiEvent = {
        midi: note.midi,
        timeMs: note.time * 1000,
        durationMs: note.duration * 1000,
        velocity: note.velocity
      }
      allEvents.push(ev)
      if (!isPercussion) {
        pitchedEvents.push(ev)
        trackEvents.push(ev)
      }
    }
    if (!isPercussion && trackEvents.length > 0) {
      const headerName = decodeHeaderName(track.name?.trim() || '')
      const label = headerName || `Track ${trackIndex + 1}`
      trackBuckets.push({ label, events: trackEvents })
    }
  })

  const chosenEvents = pitchedEvents.length > 0 ? pitchedEvents : allEvents
  if (chosenEvents.length === 0) {
    throw new Error('该 MIDI 文件中未检测到可用的音符数据')
  }

  const songId = opts.id
  const baseTimeMs = chosenEvents.reduce((min, ev) => Math.min(min, ev.timeMs), Infinity)
  const fullNotes = buildChartNotesFromRaw(chosenEvents, `${songId}_full`, baseTimeMs)

  const lastNoteEnd = fullNotes.reduce<number>(
    (max, n) => Math.max(max, n.timeMs + n.durationMs),
    MIDI_IMPORT_CONFIG.LEAD_IN_MS
  )
  const durationMs = lastNoteEnd + MIDI_IMPORT_CONFIG.OUTRO_PAD_MS

  const tapCount = fullNotes.filter((n) => n.durationMs === 0).length
  const holdCount = fullNotes.filter((n) => n.durationMs > 0).length
  const estimatedStar = estimateStarRating(fullNotes, durationMs - MIDI_IMPORT_CONFIG.LEAD_IN_MS)

  const officialStar =
    typeof opts.officialStar === 'number' && opts.officialStar > 0
      ? Math.min(9.9, opts.officialStar)
      : null
  const fullStar = officialStar ?? estimatedStar
  const mapper = opts.sourceType === 'builtin' ? '极品钢琴' : 'MIDI Importer'
  const sourceType = opts.sourceType ?? 'imported'

  const fullDifficulty: SongDifficulty = {
    id: `${songId}_12k`,
    name: '[12K] MIDI Full Mapping',
    mapper,
    starRating: fullStar,
    od: Number(Math.min(9.5, Math.max(4.5, 4.5 + fullStar * 0.55)).toFixed(1)),
    notes: fullNotes,
    backgroundNotes: [],
    tapCount,
    holdCount
  }

  const trackDifficulties: SongDifficulty[] = []
  if (pitchedEvents.length > 0 && trackBuckets.length >= 2) {
    const usedLabels = new Map<string, number>()
    const sortedBuckets = [...trackBuckets].sort((a, b) => b.events.length - a.events.length)
    sortedBuckets.forEach((bucket, index) => {
      if (bucket.events.length < MIDI_IMPORT_CONFIG.MIN_TRACK_EVENTS) return
      const trackNotes = buildChartNotesFromRaw(
        bucket.events,
        `${songId}_track_${index}`,
        baseTimeMs
      )
      if (trackNotes.length === 0) return

      const count = (usedLabels.get(bucket.label) ?? 0) + 1
      usedLabels.set(bucket.label, count)
      const label = count > 1 ? `${bucket.label} #${count}` : bucket.label
      const estimatedTrackStar = estimateStarRating(
        trackNotes,
        durationMs - MIDI_IMPORT_CONFIG.LEAD_IN_MS
      )
      const trackStar = Number(Math.max(1.0, Math.min(fullStar, estimatedTrackStar)).toFixed(2))

      const backgroundEvents = subtractEvents(chosenEvents, bucket.events)
      const backgroundNotes = buildChartNotesFromRaw(
        backgroundEvents,
        `${songId}_track_${index}_bg`,
        baseTimeMs
      )

      trackDifficulties.push({
        id: `${songId}_track_${index}`,
        name: `[12K] ${label}`,
        mapper,
        starRating: trackStar,
        od: Number(Math.min(9.5, Math.max(4.5, 4.5 + trackStar * 0.55)).toFixed(1)),
        notes: trackNotes,
        backgroundNotes,
        tapCount: trackNotes.filter((n) => n.durationMs === 0).length,
        holdCount: trackNotes.filter((n) => n.durationMs > 0).length
      })
    })
  }

  const difficulties: SongDifficulty[] = [...trackDifficulties, fullDifficulty]

  const seed = hashSeed(opts.title)
  const palettes = BUILTIN_LIBRARY_CONFIG.COVER_PALETTES
  const palette = palettes[seed % palettes.length]

  return {
    id: songId,
    title: opts.title,
    artist: opts.artist,
    sourceType,
    statusLabel: opts.statusLabel ?? (sourceType === 'builtin' ? '内置曲库' : '自制导入'),
    bpm,
    durationMs,
    playCount: opts.playCount ?? 0,
    favoriteCount: opts.favoriteCount ?? 1,
    accentColor: palette.secondary,
    description:
      opts.description ??
      `已将 ${chosenEvents.length} 个 MIDI 音符跨八度映射到 12K 轨道，并按 ${Math.max(1, trackBuckets.length)} 条音轨生成独立难度；敲击保留原始音高。`,
    coverSvgDataUrl: generateCoverSvgDataUrl({
      title: opts.title,
      subtitle: `${opts.artist} • ${bpm} BPM`,
      primaryColor: palette.primary,
      secondaryColor: palette.secondary,
      seed
    }),
    difficulties
  }
}

export async function parseMidiFileToSong(file: File): Promise<SongItem> {
  const buffer = await file.arrayBuffer()
  let headerName = ''
  try {
    const probe = new Midi(buffer)
    headerName = decodeHeaderName(probe.name?.trim() || '')
  } catch {
    // 忽略头部解析异常
  }

  const cleanFileTitle = file.name.replace(/\.(mid|midi)$/i, '').trim()
  const isMojibake = /[æçåèéï½]/.test(headerName)
  const title =
    !isMojibake && headerName && headerName.length > 1 && !/^[\x00-\x1f]+$/.test(headerName)
      ? headerName
      : cleanFileTitle || '未命名 MIDI 曲目'

  const songId = `midi_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
  return parseMidiBufferToSong(buffer, {
    id: songId,
    title,
    artist: cleanFileTitle || file.name,
    sourceType: 'imported',
    statusLabel: '自制导入'
  })
}