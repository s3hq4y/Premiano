<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import GameplayView from '@/components/GameplayView.vue'
import ResultView from '@/components/ResultView.vue'
import SettingsModal from '@/components/SettingsModal.vue'
import ModSelectView from '@/components/ModSelectView.vue'
import SongSelectView from '@/components/SongSelectView.vue'
import { GAME_MODE_CONFIG, PLAYER_PROFILE } from '@/config/gameConfig'
import { getBuiltinSongs } from '@/data/builtinSongs'
import { audioEngine } from '@/engine/audioEngine'
import {
  hydrateBuiltinSong,
  isSongHydrated,
  loadBuiltinLibrary
} from '@/engine/builtinLibrary'
import { parseMidiFileToSong } from '@/engine/midiImporter'
import type { GameSettings, GameplayResult, ModState, ScoreRecord, SongItem } from '@/types/game'
import {
  clearAllStoredData,
  incrementPlayCount,
  loadImportedSongs,
  loadPlayCounts,
  loadScores,
  loadSettings,
  saveImportedSongs,
  saveScoreRecord,
  saveSettings
} from '@/utils/storage'
import { clearCoverCache } from '@/utils/coverGenerator'

type ScreenMode = 'select' | 'playing' | 'result'

const sessionStartMs = ref(Date.now())
const screen = ref<ScreenMode>('select')
const settingsOpen = ref(false)
const modsOpen = ref(false)
const toastMessage = ref<{ text: string; isError: boolean } | null>(null)

const settings = ref<GameSettings>(loadSettings())
const importedSongs = ref<SongItem[]>(loadImportedSongs())
const builtinSongs = ref<SongItem[]>(getBuiltinSongs())
const builtinLibraryReady = ref(false)
const builtinLibraryError = ref<string | null>(null)

const scores = ref<ScoreRecord[]>(loadScores())
const playCounts = ref<Record<string, number>>(loadPlayCounts())
const mods = ref<ModState>({
  autoPlay: false,
  noFail: false,
  mirror: false,
  holdOff: false,
  halfTime: false,
  daycore: false,
  noRelease: false,
  hardRock: false,
  suddenDeath: false,
  perfect: false,
  doubleTime: false,
  nightcore: false,
  fadeIn: false,
  hidden: false,
  cover: false,
  flashlight: false,
  accuracyChallenge: false,
  cinema: false,
  difficultyAdjust: false,
  difficultyAdjustWindowScale: 1,
  chordLimit: -1,
  arpeggioAutoMs: 100
})

const allSongs = computed<SongItem[]>(() => {
  return [...builtinSongs.value, ...importedSongs.value].map((s) => ({
    ...s,
    playCount: s.playCount + (playCounts.value[s.id] ?? 0)
  }))
})

const selectedSongId = ref<string>(builtinSongs.value[0].id)
const selectedDifficultyId = ref<string>(builtinSongs.value[0].difficulties[0].id)
const lastResult = ref<GameplayResult | null>(null)

const activeSong = computed(() => {
  return allSongs.value.find((s) => s.id === selectedSongId.value) ?? allSongs.value[0]
})

const activeDifficulty = computed(() => {
  const song = activeSong.value
  if (!song) return null
  return song.difficulties.find((d) => d.id === selectedDifficultyId.value) ?? song.difficulties[0]
})

let toastTimer: number | null = null
function showToast(text: string, isError = false) {
  toastMessage.value = { text, isError }
  if (toastTimer !== null) window.clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => {
    toastMessage.value = null
  }, 4200)
}

const hydratingSongIds = new Set<string>()

async function ensureBuiltinSongHydrated(song: SongItem): Promise<SongItem | null> {
  if (song.sourceType !== 'builtin' || !song.builtinMidiFile || isSongHydrated(song)) {
    return song
  }
  if (hydratingSongIds.has(song.id)) return null
  hydratingSongIds.add(song.id)
  showToast(`正在载入谱面: ${song.title} ...`)
  try {
    const hydrated = await hydrateBuiltinSong(song)
    replaceSongInList(hydrated)
    return hydrated
  } catch (err) {
    const msg = err instanceof Error ? err.message : '载入失败'
    showToast(`谱面载入失败: ${msg}`, true)
    return null
  } finally {
    hydratingSongIds.delete(song.id)
  }
}

function handleSelectSong(songId: string, diffId?: string) {
  const found = allSongs.value.find((s) => s.id === songId)
  if (!found) return
  selectedSongId.value = songId
  selectedDifficultyId.value =
    diffId && found.difficulties.some((d) => d.id === diffId)
      ? diffId
      : found.difficulties[0].id

  if (found.sourceType === 'builtin' && found.builtinMidiFile && !isSongHydrated(found)) {
    void ensureBuiltinSongHydrated(found).then((hydrated) => {
      if (!hydrated || selectedSongId.value !== hydrated.id) return
      if (!hydrated.difficulties.some((d) => d.id === selectedDifficultyId.value)) {
        selectedDifficultyId.value = hydrated.difficulties[0]?.id ?? ''
      }
    })
  }
}

function handleUpdateSettings(next: GameSettings) {
  settings.value = next
  saveSettings(next)
  audioEngine.setMasterVolume(next.masterVolume)
}

function handleUpdateApproachMs(ms: number) {
  handleUpdateSettings({ ...settings.value, approachTimeMs: ms })
}

function handleUpdateGameMode(mode: GameSettings['gameMode']) {
  if (mode === settings.value.gameMode) return
  handleUpdateSettings({
    ...settings.value,
    gameMode: mode,
    keyBindings: [...GAME_MODE_CONFIG[mode].defaultKeys]
  })
  showToast(`已切换至 ${mode} 模式`)
}

async function handleImportMidiFiles(files: FileList) {
  let importedCount = 0
  let lastNewSong: SongItem | null = null

  for (const file of Array.from(files)) {
    if (!/\.(mid|midi)$/i.test(file.name)) {
      showToast(`不支持的文件格式: ${file.name}（请选择 .mid 或 .midi 文件）`, true)
      continue
    }
    try {
      const song = await parseMidiFileToSong(file)
      importedSongs.value = [song, ...importedSongs.value]
      lastNewSong = song
      importedCount++
    } catch (err) {
      const msg = err instanceof Error ? err.message : '解析失败'
      showToast(`导入 ${file.name} 失败: ${msg}`, true)
    }
  }

  if (importedCount > 0 && lastNewSong) {
    saveImportedSongs(importedSongs.value)
    selectedSongId.value = lastNewSong.id
    selectedDifficultyId.value = lastNewSong.difficulties[0].id
    showToast(`成功导入 ${importedCount} 首 MIDI 曲目，已自动映射至 12K 轨道！`)
  }
}

function handleDeleteImportedSong(songId: string) {
  importedSongs.value = importedSongs.value.filter((s) => s.id !== songId)
  saveImportedSongs(importedSongs.value)
  if (selectedSongId.value === songId) {
    const fallback = builtinSongs.value[0]
    selectedSongId.value = fallback.id
    selectedDifficultyId.value = fallback.difficulties[0].id
  }
  showToast('已移除导入曲目')
}

function handleClearAllData() {
  clearAllStoredData()
  clearCoverCache()
  settings.value = loadSettings()
  importedSongs.value = []
  scores.value = []
  playCounts.value = {}
  mods.value = {
    autoPlay: false,
    noFail: false,
    mirror: false,
    holdOff: false,
    halfTime: false,
    daycore: false,
    noRelease: false,
    hardRock: false,
    suddenDeath: false,
    perfect: false,
    doubleTime: false,
    nightcore: false,
    fadeIn: false,
    hidden: false,
    cover: false,
    flashlight: false,
    accuracyChallenge: false,
    cinema: false,
    difficultyAdjust: false,
    difficultyAdjustWindowScale: 1,
    chordLimit: -1,
    arpeggioAutoMs: 100
  }
  const fallback = builtinSongs.value[0]
  selectedSongId.value = fallback.id
  selectedDifficultyId.value = fallback.difficulties[0].id
  audioEngine.setMasterVolume(settings.value.masterVolume)
  showToast('已清空全部本地数据')
}

function replaceSongInList(updated: SongItem) {
  builtinSongs.value = builtinSongs.value.map((s) => (s.id === updated.id ? updated : s))
}

async function startPlay() {
  const song = activeSong.value
  if (!song) return

  if (song.sourceType === 'builtin' && song.builtinMidiFile && !isSongHydrated(song)) {
    const hydrated = await ensureBuiltinSongHydrated(song)
    if (!hydrated) return
    if (!hydrated.difficulties.some((d) => d.id === selectedDifficultyId.value)) {
      selectedDifficultyId.value = hydrated.difficulties[0]?.id ?? ''
    }
    audioEngine.unlock()
  } else {
    void audioEngine.unlock()
  }

  if (!activeDifficulty.value) return
  playCounts.value = incrementPlayCount(song.id)
  screen.value = 'playing'
}

function handleFinishGameplay(result: GameplayResult) {
  lastResult.value = result
  const rec: ScoreRecord = {
    id: `rec_${Date.now()}`,
    songId: result.song.id,
    difficultyId: result.difficulty.id,
    playerName: PLAYER_PROFILE.name,
    countryCode: PLAYER_PROFILE.countryCode,
    score: result.score,
    accuracy: result.accuracy,
    maxCombo: result.maxCombo,
    grade: result.grade,
    judgments: result.judgments,
    mods: result.mods,
    playedAt: Date.now()
  }
  scores.value = saveScoreRecord(rec)
  screen.value = 'result'
}

async function loadFullBuiltinLibrary() {
  try {
    const library = await loadBuiltinLibrary()
    const seen = new Set<string>()
    const merged: SongItem[] = []
    for (const s of [...getBuiltinSongs(), ...library]) {
      if (seen.has(s.id)) continue
      seen.add(s.id)
      merged.push(s)
    }
    builtinSongs.value = merged
    builtinLibraryReady.value = true

    const stillExists = merged.find((s) => s.id === selectedSongId.value)
    if (!stillExists) {
      selectedSongId.value = merged[0].id
      selectedDifficultyId.value = merged[0].difficulties[0].id
    }
    showToast(`曲库已就绪，共 ${merged.length} 首内置曲目`)
  } catch (err) {
    const msg = err instanceof Error ? err.message : '未知错误'
    builtinLibraryError.value = msg
    builtinLibraryReady.value = true
    showToast(`内置曲库加载失败: ${msg}`, true)
  }
}

onMounted(() => {
  audioEngine.setMasterVolume(settings.value.masterVolume)
  void loadFullBuiltinLibrary()
})
</script>

<template>
  <div class="app-root">
    <SongSelectView
      v-if="screen === 'select'"
      :songs="allSongs"
      :selected-song-id="selectedSongId"
      :selected-difficulty-id="selectedDifficultyId"
      :settings="settings"
      :mods="mods"
      :scores="scores"
      :session-start-ms="sessionStartMs"
      :library-ready="builtinLibraryReady"
      :library-error="builtinLibraryError"
      @select-song="handleSelectSong"
      @start-play="startPlay"
      @open-settings="settingsOpen = true"
      @open-mods="modsOpen = true"
      @import-midi-files="handleImportMidiFiles"
      @delete-imported-song="handleDeleteImportedSong"
      @update:mods="mods = $event"
      @update-approach-ms="handleUpdateApproachMs"
      @update-game-mode="handleUpdateGameMode"
    />

    <GameplayView
      v-else-if="screen === 'playing' && activeDifficulty"
      :song="activeSong"
      :difficulty="activeDifficulty"
      :settings="settings"
      :mods="mods"
      @finish="handleFinishGameplay"
      @exit="screen = 'select'"
    />

    <ResultView
      v-else-if="screen === 'result' && lastResult"
      :result="lastResult"
      @retry="startPlay"
      @back="screen = 'select'"
    />

    <ModSelectView
      v-if="modsOpen"
      :mods="mods"
      @update:mods="mods = $event"
      @close="modsOpen = false"
    />

    <SettingsModal
      v-if="settingsOpen"
      :settings="settings"
      @close="settingsOpen = false"
      @update:settings="handleUpdateSettings"
      @clear-data="handleClearAllData"
    />

    <div v-if="toastMessage" class="toast-banner" :class="{ error: toastMessage.isError }">
      {{ toastMessage.text }}
    </div>
  </div>
</template>

<style scoped>
.app-root {
  width: 100%;
  height: 100%;
  position: relative;
}

.toast-banner {
  position: fixed;
  top: 62px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 90;
  padding: 10px 20px;
  border-radius: 999px;
  background: rgba(16, 185, 129, 0.92);
  color: #042f2e;
  font-weight: 800;
  font-size: 13px;
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.5);
  max-width: 70vw;
  text-align: center;
}

.toast-banner.error {
  background: rgba(244, 63, 94, 0.94);
  color: #fff;
}
</style>