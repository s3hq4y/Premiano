import { DEFAULT_SETTINGS, GAME_MODE_CONFIG, GAME_MODE_ORDER, STORAGE_KEYS } from '@/config/gameConfig'
import type { GameMode, GameSettings, ScoreRecord, SongItem } from '@/types/game'

export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.SETTINGS)
    if (!raw) return { ...DEFAULT_SETTINGS, keyBindings: [...DEFAULT_SETTINGS.keyBindings] }
    const parsed = JSON.parse(raw) as Partial<GameSettings>
    const legacyMode = parsed.gameMode as string | undefined
    const migratedMode = legacyMode === '4K' ? '4K-M' : legacyMode === '4K-STAIR' ? '4K-S' : legacyMode
    const gameMode: GameMode = GAME_MODE_ORDER.includes(migratedMode as GameMode)
      ? (migratedMode as GameMode)
      : DEFAULT_SETTINGS.gameMode
    const expectedKeys = GAME_MODE_CONFIG[gameMode].columnCount
    const keyBindings =
      Array.isArray(parsed.keyBindings) && parsed.keyBindings.length === expectedKeys
        ? parsed.keyBindings
        : [...GAME_MODE_CONFIG[gameMode].defaultKeys]

    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      gameMode,
      keyBindings
    }
  } catch {
    return { ...DEFAULT_SETTINGS, keyBindings: [...DEFAULT_SETTINGS.keyBindings] }
  }
}

export function saveSettings(settings: GameSettings): void {
  localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings))
}

export function loadImportedSongs(): SongItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.IMPORTED_SONGS)
    if (!raw) return []
    const parsed = JSON.parse(raw) as SongItem[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function saveImportedSongs(songs: SongItem[]): void {
  localStorage.setItem(STORAGE_KEYS.IMPORTED_SONGS, JSON.stringify(songs))
}

export function loadScores(): ScoreRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.SCORES)
    if (!raw) return []
    const parsed = JSON.parse(raw) as ScoreRecord[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function saveScoreRecord(record: ScoreRecord): ScoreRecord[] {
  const current = loadScores()
  const next = [record, ...current].slice(0, 200)
  localStorage.setItem(STORAGE_KEYS.SCORES, JSON.stringify(next))
  return next
}

export function loadPlayCounts(): Record<string, number> {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.PLAY_COUNTS)
    if (!raw) return {}
    return JSON.parse(raw) as Record<string, number>
  } catch {
    return {}
  }
}

export function clearAllStoredData(): void {
  localStorage.removeItem(STORAGE_KEYS.SETTINGS)
  localStorage.removeItem(STORAGE_KEYS.IMPORTED_SONGS)
  localStorage.removeItem(STORAGE_KEYS.SCORES)
  localStorage.removeItem(STORAGE_KEYS.PLAY_COUNTS)
}

export function incrementPlayCount(songId: string): Record<string, number> {
  const counts = loadPlayCounts()
  counts[songId] = (counts[songId] ?? 0) + 1
  localStorage.setItem(STORAGE_KEYS.PLAY_COUNTS, JSON.stringify(counts))
  return counts
}
