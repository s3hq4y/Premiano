import { BUILTIN_LIBRARY_CONFIG } from '@/config/gameConfig'
import { parseMidiBufferToSong } from '@/engine/midiImporter'
import type { SongDifficulty, SongItem } from '@/types/game'

export interface BuiltinManifestEntry {
  id: string
  title: string
  artist: string
  category: string
  bpm: number
  star: number
  durationSec: number
  noteCount: number
  trackCount: number
  file: string
}

function clampStar(star: number): number {
  if (!Number.isFinite(star) || star <= 0) return 1.0
  return Math.min(9.9, star)
}

function hashId(id: string): number {
  let h = 17
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0
  return h
}

function pickAccent(id: string): string {
  const palettes = BUILTIN_LIBRARY_CONFIG.COVER_PALETTES
  return palettes[hashId(id) % palettes.length].secondary
}

function toPlaceholderSong(entry: BuiltinManifestEntry): SongItem {
  const starRating = clampStar(entry.star)
  const placeholder: SongDifficulty = {
    id: `${entry.id}_pending`,
    name: '[12K] 待载入谱面',
    mapper: entry.artist,
    starRating,
    od: Number(Math.min(9.5, Math.max(4.5, 4.5 + starRating * 0.55)).toFixed(1)),
    notes: [],
    tapCount: entry.noteCount,
    holdCount: 0
  }

  return {
    id: entry.id,
    title: entry.title,
    artist: entry.artist,
    sourceType: 'builtin',
    statusLabel: '内置曲库',
    bpm: entry.bpm,
    durationMs: entry.durationSec * 1000,
    playCount: 0,
    favoriteCount: 0,
    coverSvgDataUrl: '',
    accentColor: pickAccent(entry.id),
    description: `极品钢琴曲库 · ${entry.category} · 官方星级 ★${entry.star.toFixed(1)} · 原始音符 ${entry.noteCount}`,
    difficulties: [placeholder],
    builtinMidiFile: entry.file,
    officialStar: entry.star
  }
}

export async function loadBuiltinLibrary(): Promise<SongItem[]> {
  const url = `${import.meta.env.BASE_URL}${BUILTIN_LIBRARY_CONFIG.MANIFEST_FILE}`
  const res = await fetch(url)
  if (!res.ok) {
    throw new Error(`加载内置曲库清单失败 (${res.status})`)
  }
  const entries = (await res.json()) as BuiltinManifestEntry[]
  return entries.map(toPlaceholderSong)
}

export function isSongHydrated(song: SongItem): boolean {
  return song.difficulties.some((d) => d.notes.length > 0)
}

export async function hydrateBuiltinSong(song: SongItem): Promise<SongItem> {
  if (!song.builtinMidiFile || isSongHydrated(song)) return song

  const url = encodeURI(`${import.meta.env.BASE_URL}${song.builtinMidiFile}`)
  const res = await fetch(url)
  if (!res.ok) {
    throw new Error(`加载谱面 MIDI 失败 (${res.status})`)
  }
  const buffer = await res.arrayBuffer()

  const parsed = parseMidiBufferToSong(buffer, {
    id: song.id,
    title: song.title,
    artist: song.artist,
    sourceType: 'builtin',
    statusLabel: song.statusLabel,
    description: song.description,
    officialStar: song.officialStar,
    playCount: song.playCount,
    favoriteCount: song.favoriteCount
  })

  return {
    ...parsed,
    builtinMidiFile: song.builtinMidiFile,
    officialStar: song.officialStar
  }
}