<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import GameplayView from '@/components/GameplayView.vue'
import ResultView from '@/components/ResultView.vue'
import SettingsModal from '@/components/SettingsModal.vue'
import SongSelectView from '@/components/SongSelectView.vue'
import { PLAYER_PROFILE } from '@/config/gameConfig'
import { getBuiltinSongs } from '@/data/builtinSongs'
import { audioEngine } from '@/engine/audioEngine'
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

type ScreenMode = 'select' | 'playing' | 'result'

const sessionStartMs = ref(Date.now())
const screen = ref<ScreenMode>('select')
const settingsOpen = ref(false)
const toastMessage = ref<{ text: string; isError: boolean } | null>(null)

const settings = ref<GameSettings>(loadSettings())
const importedSongs = ref<SongItem[]>(loadImportedSongs())
const scores = ref<ScoreRecord[]>(loadScores())
const playCounts = ref<Record<string, number>>(loadPlayCounts())
const mods = ref<ModState>({ autoPlay: false, noFail: false, mirror: false })

const builtinSongs = getBuiltinSongs()

const allSongs = computed<SongItem[]>(() => {
  return [...builtinSongs, ...importedSongs.value].map((s) => ({
    ...s,
    playCount: s.playCount + (playCounts.value[s.id] ?? 0)
  }))
})

const selectedSongId = ref<string>(builtinSongs[0].id)
const selectedDifficultyId = ref<string>(builtinSongs[0].difficulties[0].id)
const lastResult = ref<GameplayResult | null>(null)

const activeSong = computed(() => {
  return allSongs.value.find((s) => s.id === selectedSongId.value) ?? allSongs.value[0]
})

const activeDifficulty = computed(() => {
  return (
    activeSong.value.difficulties.find((d) => d.id === selectedDifficultyId.value) ??
    activeSong.value.difficulties[0]
  )
})

let toastTimer: number | null = null
function showToast(text: string, isError = false) {
  toastMessage.value = { text, isError }
  if (toastTimer !== null) window.clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => {
    toastMessage.value = null
  }, 4200)
}

function handleSelectSong(songId: string, diffId?: string) {
  selectedSongId.value = songId
  const found = allSongs.value.find((s) => s.id === songId)
  if (found) {
    selectedDifficultyId.value = diffId && found.difficulties.some((d) => d.id === diffId)
      ? diffId
      : found.difficulties[0].id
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
    selectedSongId.value = builtinSongs[0].id
    selectedDifficultyId.value = builtinSongs[0].difficulties[0].id
  }
  showToast('已移除导入曲目')
}

function handleClearAllData() {
  clearAllStoredData()
  settings.value = loadSettings()
  importedSongs.value = []
  scores.value = []
  playCounts.value = {}
  mods.value = { autoPlay: false, noFail: false, mirror: false }
  selectedSongId.value = builtinSongs[0].id
  selectedDifficultyId.value = builtinSongs[0].difficulties[0].id
  audioEngine.setMasterVolume(settings.value.masterVolume)
  showToast('已清空全部本地数据')
}

function startPlay() {
  void audioEngine.unlock()
  playCounts.value = incrementPlayCount(activeSong.value.id)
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

onMounted(() => {
  audioEngine.setMasterVolume(settings.value.masterVolume)
})
</script>

<template>
  <div class="app-root">
    <SongSelectView
      v-if="screen === 'select'"
      :songs="allSongs"
      :selected-song-id="activeSong.id"
      :selected-difficulty-id="activeDifficulty.id"
      :settings="settings"
      :mods="mods"
      :scores="scores"
      :session-start-ms="sessionStartMs"
      @select-song="handleSelectSong"
      @start-play="startPlay"
      @open-settings="settingsOpen = true"
      @import-midi-files="handleImportMidiFiles"
      @delete-imported-song="handleDeleteImportedSong"
      @update:mods="mods = $event"
      @update-approach-ms="handleUpdateApproachMs"
    />

    <GameplayView
      v-else-if="screen === 'playing'"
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
}

.toast-banner.error {
  background: rgba(244, 63, 94, 0.94);
  color: #fff;
}
</style>
