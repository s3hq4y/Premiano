<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Disc3,
  Heart,
  Minus,
  Music,
  Play,
  Plus,
  Search,
  Settings,
  Shuffle,
  SlidersHorizontal,
  Trash2,
  Upload,
  Volume2
} from 'lucide-vue-next'
import {
  BUILTIN_LIBRARY_CONFIG,
  GAME_MODE_CONFIG,
  PLAYER_PROFILE,
  SCROLL_CONFIG,
  SONG_CAROUSEL_CONFIG
} from '@/config/gameConfig'
import { audioEngine } from '@/engine/audioEngine'
import type { GameSettings, ModState, ScoreRecord, SongDifficulty, SongItem } from '@/types/game'
import { ensureSongCover } from '@/utils/coverGenerator'
import { GAME_MODE_ORDER } from '@/config/gameConfig'
import { approachMsToSpeedRating, formatDurationMs, formatKeyLabel, getModeKeyboardLayout } from '@/utils/musicTheory'
import { buildRuntimeChart } from '@/utils/chartRuntime'

const props = defineProps<{
  songs: SongItem[]
  selectedSongId: string
  selectedDifficultyId: string
  settings: GameSettings
  mods: ModState
  scores: ScoreRecord[]
  sessionStartMs: number
  libraryReady: boolean
  libraryError: string | null
}>()

const emit = defineEmits<{
  (e: 'selectSong', songId: string, difficultyId?: string): void
  (e: 'startPlay'): void
  (e: 'openSettings'): void
  (e: 'openMods'): void
  (e: 'importMidiFiles', files: FileList): void
  (e: 'deleteImportedSong', songId: string): void
  (e: 'update:mods', mods: ModState): void
  (e: 'updateApproachMs', ms: number): void
  (e: 'updateGameMode', mode: GameSettings['gameMode']): void
}>()

const searchQuery = ref('')
const maxStarFilter = ref(10)
const sourceFilter = ref<'all' | 'builtin' | 'imported'>('all')
const sortBy = ref<'default' | 'star' | 'bpm' | 'title'>('default')
const activeTab = ref<'leaderboard' | 'details'>('leaderboard')
const isDraggingFile = ref(false)
const fileInputRef = ref<HTMLInputElement | null>(null)
const nowTick = ref(Date.now())
const page = ref(1)
const carouselEl = ref<HTMLElement | null>(null)

let clockTimer: number | null = null
let curveRaf = 0
let resizeObserver: ResizeObserver | null = null

onMounted(() => {
  clockTimer = window.setInterval(() => {
    nowTick.value = Date.now()
  }, 1000)

  void nextTick(() => {
    updateCardCurve()
    if (typeof ResizeObserver !== 'undefined' && carouselEl.value) {
      resizeObserver = new ResizeObserver(() => scheduleCurveUpdate())
      resizeObserver.observe(carouselEl.value)
    }
  })
})

onUnmounted(() => {
  if (clockTimer !== null) window.clearInterval(clockTimer)
  if (curveRaf) {
    cancelAnimationFrame(curveRaf)
    curveRaf = 0
  }
  resizeObserver?.disconnect()
  resizeObserver = null
})

const currentTimeStr = computed(() => new Date(nowTick.value).toTimeString().slice(0, 8))

const uptimeStr = computed(() => {
  const elapsed = Math.max(0, nowTick.value - props.sessionStartMs)
  const totalSec = Math.floor(elapsed / 1000)
  const h = Math.floor(totalSec / 3600)
  const m = Math.floor((totalSec % 3600) / 60)
  const s = totalSec % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
})

const selectedSong = computed<SongItem | null>(() => {
  return props.songs.find((s) => s.id === props.selectedSongId) ?? props.songs[0] ?? null
})

const selectedDifficulty = computed<SongDifficulty | null>(() => {
  const song = selectedSong.value
  if (!song) return null
  return song.difficulties.find((d) => d.id === props.selectedDifficultyId) ?? song.difficulties[0] ?? null
})

const modeConfig = computed(() => GAME_MODE_CONFIG[props.settings.gameMode])

const runtimeChart = computed(() => {
  const song = selectedSong.value
  const diff = selectedDifficulty.value
  if (!song || !diff) return null
  return buildRuntimeChart(diff, song, props.settings.gameMode, props.mods)
})

const difficultyDisplays = computed(() => {
  const song = selectedSong.value
  const map = new Map<string, { name: string; starRating: number; noteCount: number }>()
  if (!song) return map
  for (const diff of song.difficulties) {
    const chart = buildRuntimeChart(diff, song, props.settings.gameMode, props.mods)
    map.set(diff.id, {
      name: chart.difficultyName,
      starRating: chart.starRating,
      noteCount: chart.tapCount + chart.holdCount
    })
  }
  return map
})

const modeDescription = computed(() => {
  if (props.settings.gameMode === '12K') {
    return '12K 跨八度钢琴映射谱面：同音名归入同一按键轨道，击打保留原 MIDI 音高。'
  }
  if (props.settings.gameMode === '7K') {
    return '7K 白键映射：黑键并入相邻白键，同音名跨八度合并到同一轨道。'
  }
  if (props.settings.gameMode === '4K-S') {
    return '4K-S 楼梯映射：12 音按音高类轮流落入 4 轨（C E G# / C# F A / D F# A# / D# G B），同列音名合并到同一轨道。'
  }
  return '4K-M 分组映射：12 音均分为 4 轨，同组音名合并到同一轨道。'
})

const filteredSongs = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  const list = props.songs.filter((song) => {
    if (sourceFilter.value !== 'all' && song.sourceType !== sourceFilter.value) return false
    if (q) {
      const hit =
        song.title.toLowerCase().includes(q) ||
        song.artist.toLowerCase().includes(q) ||
        song.difficulties.some((d) => d.name.toLowerCase().includes(q))
      if (!hit) return false
    }
    if (maxStarFilter.value < 10) {
      const minDiffStar = Math.min(...song.difficulties.map((d) => d.starRating))
      if (minDiffStar > maxStarFilter.value) return false
    }
    return true
  })

  if (sortBy.value === 'star') {
    return [...list].sort(
      (a, b) => Math.max(...a.difficulties.map((d) => d.starRating)) - Math.max(...b.difficulties.map((d) => d.starRating))
    )
  }
  if (sortBy.value === 'bpm') return [...list].sort((a, b) => a.bpm - b.bpm)
  if (sortBy.value === 'title') return [...list].sort((a, b) => a.title.localeCompare(b.title))
  return list
})

const pageSize = BUILTIN_LIBRARY_CONFIG.SONG_PAGE_SIZE
const totalPages = computed(() => Math.max(1, Math.ceil(filteredSongs.value.length / pageSize)))

watch([searchQuery, maxStarFilter, sourceFilter, sortBy], () => {
  page.value = 1
})

watch(totalPages, (tp) => {
  if (page.value > tp) page.value = tp
})

const pagedSongs = computed(() => {
  const start = (page.value - 1) * pageSize
  return filteredSongs.value.slice(start, start + pageSize)
})

function goPage(next: number) {
  page.value = Math.max(1, Math.min(totalPages.value, next))
}

function updateCardCurve() {
  const container = carouselEl.value
  if (!container) return

  const containerRect = container.getBoundingClientRect()
  const viewportCenter = containerRect.top + containerRect.height / 2
  const halfViewport = Math.max(1, containerRect.height / 2)
  const wraps = container.querySelectorAll<HTMLElement>('.song-card-wrap')

  wraps.forEach((wrap) => {
    const card = wrap.querySelector<HTMLElement>('.song-card')
    const cardRect = (card ?? wrap).getBoundingClientRect()
    const cardCenter = cardRect.top + cardRect.height / 2
    const distance = Math.min(1, Math.abs(cardCenter - viewportCenter) / halfViewport)
    const curveInset =
      SONG_CAROUSEL_CONFIG.MAX_CURVE_INSET_PX *
      Math.pow(distance, SONG_CAROUSEL_CONFIG.CURVE_DISTANCE_EXPONENT)
    const isSelected = wrap.dataset.selected === 'true'
    const inset = isSelected
      ? Math.max(0, curveInset - SONG_CAROUSEL_CONFIG.SELECTED_INSET_REDUCTION_PX)
      : curveInset
    wrap.style.setProperty('--curve-offset', `${inset.toFixed(1)}px`)
  })
}

function scheduleCurveUpdate() {
  if (curveRaf) return
  curveRaf = requestAnimationFrame(() => {
    curveRaf = 0
    updateCardCurve()
  })
}

watch(
  [pagedSongs, () => props.selectedSongId, () => props.selectedDifficultyId],
  () => {
    void nextTick(updateCardCurve)
  },
  { flush: 'post' }
)

const difficultyScores = computed(() => {
  const song = selectedSong.value
  const diff = selectedDifficulty.value
  if (!song || !diff) return []
  return props.scores
    .filter((s) => s.songId === song.id && s.difficultyId === diff.id)
    .sort((a, b) => b.score - a.score)
})

const personalBest = computed(() => difficultyScores.value[0] ?? null)

const personalBestRank = computed(() => (personalBest.value ? 1 : null))

const bestGradeByDiff = computed(() => {
  const map = new Map<string, string>()
  const song = selectedSong.value
  if (!song) return map
  for (const s of props.scores) {
    if (s.songId !== song.id) continue
    if (!map.has(s.difficultyId)) map.set(s.difficultyId, s.grade)
  }
  return map
})

const speedRating = computed(() => approachMsToSpeedRating(props.settings.approachTimeMs))

const activeModLabels = computed(() => {
  const list: string[] = []
  if (props.mods.autoPlay) list.push('AUTO')
  if (props.mods.cinema) list.push('CINEMA')
  if (props.mods.noFail) list.push('NF')
  if (props.mods.mirror) list.push('MR')
  if (props.mods.holdOff) list.push('HOLD OFF')
  if (props.mods.halfTime) list.push('HT')
  if (props.mods.daycore) list.push('DC')
  if (props.mods.doubleTime) list.push('DT')
  if (props.mods.nightcore) list.push('NC')
  if (props.mods.noRelease) list.push('NR')
  if (props.mods.hardRock) list.push('HR')
  if (props.mods.suddenDeath) list.push('SD')
  if (props.mods.perfect) list.push('PF')
  if (props.mods.fadeIn) list.push('FI')
  if (props.mods.hidden) list.push('HD')
  if (props.mods.cover) list.push('COVER')
  if (props.mods.flashlight) list.push('FL')
  if (props.mods.accuracyChallenge) list.push('ACC')
  if (props.mods.difficultyAdjust) list.push('DA')
  return list
})

const modeKeyPreview = computed(() =>
  getModeKeyboardLayout(props.settings.gameMode, false).map((geo) => ({
    geo,
    key: props.settings.keyBindings[geo.lane] ?? ''
  }))
)

const whiteBindingPreview = computed(() =>
  modeKeyPreview.value
    .filter((item) => !item.geo.isBlack)
    .map((item) => formatKeyLabel(item.key))
    .join(' ')
)

const blackBindingPreview = computed(() =>
  modeKeyPreview.value
    .filter((item) => item.geo.isBlack)
    .map((item) => formatKeyLabel(item.key))
    .join(' ')
)

const selectedSongCover = computed(() => {
  const song = selectedSong.value
  return song ? ensureSongCover(song) : ''
})

function starColor(star: number): string {
  if (star < 2.2) return '#4ade80'
  if (star < 3.4) return '#a3e635'
  if (star < 4.8) return '#facc15'
  if (star < 6.2) return '#fb923c'
  return '#f472b6'
}

function selectSongCard(song: SongItem) {
  void audioEngine.unlock()
  audioEngine.playUiClick()
  emit('selectSong', song.id, song.difficulties[0]?.id)
}

function selectDiffCard(song: SongItem, diff: SongDifficulty) {
  void audioEngine.unlock()
  audioEngine.playUiClick()
  emit('selectSong', song.id, diff.id)
}

function pickRandomSong() {
  const pool = filteredSongs.value.length > 0 ? filteredSongs.value : props.songs
  if (pool.length === 0) return
  const pick = pool[Math.floor(Math.random() * pool.length)]
  const diff = pick.difficulties[Math.floor(Math.random() * pick.difficulties.length)]
  audioEngine.playUiClick()
  emit('selectSong', pick.id, diff?.id)
}

function triggerFilePicker() {
  fileInputRef.value?.click()
}

function handleFileInput(e: Event) {
  const input = e.target as HTMLInputElement
  if (input.files && input.files.length > 0) {
    emit('importMidiFiles', input.files)
    input.value = ''
  }
}

function handleDrop(e: DragEvent) {
  e.preventDefault()
  isDraggingFile.value = false
  if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
    emit('importMidiFiles', e.dataTransfer.files)
  }
}

function stepApproachTime(deltaMs: number) {
  const next = Math.max(
    SCROLL_CONFIG.MIN_APPROACH_MS,
    Math.min(SCROLL_CONFIG.MAX_APPROACH_MS, props.settings.approachTimeMs + deltaMs)
  )
  emit('updateApproachMs', next)
}

function resetFilters() {
  searchQuery.value = ''
  maxStarFilter.value = 10
  sourceFilter.value = 'all'
  sortBy.value = 'default'
  page.value = 1
}

</script>
<template>
  <div
    class="song-select-shell"
    @dragover.prevent="isDraggingFile = true"
    @dragleave.self="isDraggingFile = false"
    @drop="handleDrop"
  >
    <div class="bg-layer" :style="{ backgroundImage: `url(${selectedSongCover})` }" />
    <div class="bg-vignette" />

    <header class="top-bar">
      <div class="top-left">
        <button class="top-icon-btn" title="设置" @click="emit('openSettings')">
          <Settings :size="17" />
        </button>
        <div class="mode-strip">
          <div class="mode-switch" role="group" aria-label="游戏模式">
            <button
              v-for="m in GAME_MODE_ORDER"
              :key="m"
              class="mode-pill"
              :class="{ active: settings.gameMode === m }"
              :title="`${m} 模式`"
              @click="emit('updateGameMode', m)"
            >
              <Music :size="13" />
              <span>{{ m }}</span>
            </button>
          </div>
          <button class="top-text-btn" @click="triggerFilePicker">
            <Upload :size="14" />
            导入 MIDI
          </button>
        </div>
      </div>

      <div class="top-right">
        <div class="stat-chip">
          <Volume2 :size="14" />
          <span>{{ Math.round(settings.masterVolume * 100) }}%</span>
        </div>
        <div class="user-badge">
          <span class="avatar-dot">P</span>
          <span>{{ PLAYER_PROFILE.name }}</span>
        </div>
        <div class="clock-box">
          <Clock :size="13" />
          <div>
            <div class="clock-time">{{ currentTimeStr }}</div>
            <div class="clock-up">已运行 {{ uptimeStr }}</div>
          </div>
        </div>
      </div>
    </header>

    <main class="arena-grid">
      <section class="left-panel">
        <div v-if="!selectedSong || !selectedDifficulty" class="empty-ranks">
          <p>曲库载入中…</p>
          <span v-if="libraryError">{{ libraryError }}</span>
        </div>

        <template v-else>
          <div class="song-hero">
            <div class="hero-tags">
              <span class="status-badge" :class="selectedSong.sourceType">{{ selectedSong.statusLabel }}</span>
              <button
                v-if="selectedSong.sourceType === 'imported'"
                class="delete-song-btn"
                title="移除此导入曲目"
                @click="emit('deleteImportedSong', selectedSong.id)"
              >
                <Trash2 :size="13" />
                删除
              </button>
            </div>

            <h1 class="song-title">{{ selectedSong.title }}</h1>
            <p class="song-artist">{{ selectedSong.artist }}</p>

            <div class="meta-strip">
              <span><Play :size="13" /> {{ selectedSong.playCount }}</span>
              <span><Heart :size="13" /> {{ selectedSong.favoriteCount }}</span>
              <span><Clock :size="13" /> {{ formatDurationMs(selectedSong.durationMs) }}</span>
              <span><Disc3 :size="13" /> {{ selectedSong.bpm }} BPM</span>
            </div>

            <div class="diff-banner">
              <span class="star-pill" :style="{ backgroundColor: starColor(runtimeChart?.starRating ?? selectedDifficulty.starRating) }">
                ★ {{ (runtimeChart?.starRating ?? selectedDifficulty.starRating).toFixed(2) }}
              </span>
              <span class="diff-name">{{ runtimeChart?.difficultyName ?? selectedDifficulty.name }}</span>
              <span class="mapper-by">mapped by <strong>{{ selectedDifficulty.mapper }}</strong></span>
            </div>

            <div class="stats-grid">
              <div class="count-stat">
                <span class="lbl">单点</span>
                <strong>{{ runtimeChart?.tapCount ?? selectedDifficulty.tapCount }}</strong>
              </div>
              <div class="count-stat">
                <span class="lbl">长条</span>
                <strong>{{ runtimeChart?.holdCount ?? selectedDifficulty.holdCount }}</strong>
              </div>

              <div class="bar-stat">
                <div class="bar-top"><span>按键数量</span><strong>{{ modeConfig.columnCount }}</strong></div>
                <div class="mini-bar"><div class="mini-fill" style="width: 100%; background: #38bdf8" /></div>
              </div>

              <div class="bar-stat">
                <div class="bar-top"><span>准度要求</span><strong>{{ selectedDifficulty.od.toFixed(1) }}</strong></div>
                <div class="mini-bar">
                  <div class="mini-fill" :style="{ width: `${selectedDifficulty.od * 10}%`, background: '#a3e635' }" />
                </div>
              </div>

              <div class="bar-stat speed-stat">
                <div class="bar-top">
                  <span>掉落速度 ({{ settings.approachTimeMs }}ms)</span>
                  <div class="speed-inline-ctrl">
                    <button @click="stepApproachTime(50)" title="减慢 (+50ms)"><Minus :size="11" /></button>
                    <strong>{{ speedRating }}</strong>
                    <button @click="stepApproachTime(-50)" title="加快 (-50ms)"><Plus :size="11" /></button>
                  </div>
                </div>
                <div class="mini-bar">
                  <div
                    class="mini-fill"
                    :style="{ width: `${Math.min(100, (speedRating / 36) * 100)}%`, background: '#ff66aa' }"
                  />
                </div>
              </div>
            </div>
          </div>

          <div class="panel-tabs">
            <button :class="{ active: activeTab === 'details' }" @click="activeTab = 'details'">详情</button>
            <button :class="{ active: activeTab === 'leaderboard' }" @click="activeTab = 'leaderboard'">排行榜</button>
            <div class="tab-filters">
              <span class="filter-chip">范围: 本地</span>
              <span class="filter-chip" v-if="activeModLabels.length > 0">模组: {{ activeModLabels.join('+') }}</span>
            </div>
          </div>

          <div class="tab-content">
            <template v-if="activeTab === 'leaderboard'">
              <div v-if="difficultyScores.length === 0" class="empty-ranks">
                <p>当前难度暂无本地成绩记录</p>
                <span>点击右下角启动按钮开始演奏，或开启「模组 → AutoPlay」预览演示。</span>
              </div>
              <div v-else class="rank-list">
                <div v-for="(rec, idx) in difficultyScores" :key="rec.id" class="rank-row">
                  <span class="rank-idx">#{{ idx + 1 }}</span>
                  <div class="rank-avatar">{{ rec.playerName[0] }}</div>
                  <div class="rank-player">
                    <div class="p-name">{{ rec.playerName }}</div>
                    <div class="p-sub">{{ rec.mods.length ? rec.mods.join(' · ') : 'Standard' }}</div>
                  </div>
                  <div class="rank-metric"><span>最大连击</span><strong>{{ rec.maxCombo }}x</strong></div>
                  <div class="rank-metric"><span>准确率</span><strong>{{ rec.accuracy.toFixed(2) }}%</strong></div>
                  <div class="rank-score">{{ rec.score.toLocaleString() }}</div>
                  <div class="grade-badge" :class="`grade-${rec.grade}`">{{ rec.grade }}</div>
                </div>
              </div>

              <div class="pb-wrap">
                <div class="pb-heading">
                  个人最佳 ({{ personalBestRank ?? '—' }} / {{ Math.max(difficultyScores.length, 1) }})
                </div>
                <div class="personal-best-bar">
                  <template v-if="personalBest">
                    <span class="pb-rank">#{{ personalBestRank }}</span>
                    <div class="rank-avatar pb-avatar">{{ personalBest.playerName[0] }}</div>
                    <div class="rank-player">
                      <div class="p-name">{{ personalBest.playerName }}</div>
                      <div class="p-sub">{{ personalBest.mods.length ? personalBest.mods.join(' · ') : 'Standard' }}</div>
                    </div>
                    <div class="rank-metric"><span>最大连击</span><strong>{{ personalBest.maxCombo }}x</strong></div>
                    <div class="rank-metric"><span>准确率</span><strong>{{ personalBest.accuracy.toFixed(2) }}%</strong></div>
                    <strong class="pb-score">{{ personalBest.score.toLocaleString() }}</strong>
                    <span class="grade-badge" :class="`grade-${personalBest.grade}`">{{ personalBest.grade }}</span>
                  </template>
                  <template v-else>
                    <span class="pb-none">暂无记录 — 等待首战刷新</span>
                  </template>
                </div>
              </div>
            </template>

            <template v-else>
              <div class="details-box">
                <div class="detail-card">
                  <h4>谱面说明</h4>
                  <p>{{ selectedSong.description || modeDescription }}</p>
                </div>
                <div class="detail-card">
                  <h4>当前 {{ settings.gameMode }} 键位与速度</h4>
                  <div class="key-summary-row"><span>白键:</span><code>{{ whiteBindingPreview }}</code></div>
                  <div v-if="blackBindingPreview" class="key-summary-row"><span>黑键:</span><code>{{ blackBindingPreview }}</code></div>
                  <div class="key-summary-row">
                    <span>音符下落到判定线用时:</span>
                    <code>{{ settings.approachTimeMs }} ms (速度 {{ speedRating }})</code>
                  </div>
                </div>
              </div>
            </template>
          </div>
        </template>
      </section>

      <section class="right-panel">
        <div class="search-panel">
          <div class="search-box">
            <input v-model="searchQuery" type="text" placeholder="搜索曲名 / 艺术家 / 难度......" />
            <Search :size="16" class="search-ico" />
          </div>
          <div class="match-count">
            {{ filteredSongs.length }} 个匹配项
            <span v-if="!libraryReady" class="loading-tag">· 内置曲库载入中…</span>
            <span v-else-if="libraryError" class="error-tag">· {{ libraryError }}</span>
          </div>

          <div class="star-filter-block">
            <span class="filter-lbl">难度星级</span>
            <div class="star-filter-row">
              <span class="star-num">0.0</span>
              <input v-model.number="maxStarFilter" type="range" min="1" max="10" step="0.5" class="rainbow-slider" />
              <span class="star-num">{{ maxStarFilter >= 10 ? '∞' : maxStarFilter.toFixed(1) }}</span>
              <button class="reset-filter-btn" @click="resetFilters">重置筛选</button>
            </div>
          </div>

          <div class="dropdown-row">
            <label>
              <span>排序</span>
              <select v-model="sortBy">
                <option value="default">默认顺序</option>
                <option value="star">难度星级</option>
                <option value="bpm">曲速 BPM</option>
                <option value="title">曲名 A-Z</option>
              </select>
            </label>
            <label>
              <span>来源</span>
              <select v-model="sourceFilter">
                <option value="all">全部谱面</option>
                <option value="builtin">仅内置曲目</option>
                <option value="imported">仅导入 MIDI</option>
              </select>
            </label>
          </div>
        </div>

        <div
          ref="carouselEl"
          class="song-carousel"
          :style="{ '--sub-diff-inset': `${SONG_CAROUSEL_CONFIG.SUB_DIFF_INSET_PX}px` }"
          @scroll.passive="scheduleCurveUpdate"
        >
          <div v-if="pagedSongs.length === 0" class="empty-ranks">
            <p>没有符合筛选条件的曲目</p>
            <span>尝试放宽星级筛选或清空搜索关键词。</span>
          </div>

          <div
            v-for="song in pagedSongs"
            :key="song.id"
            class="song-card-wrap"
            :data-selected="song.id === selectedSong?.id ? 'true' : 'false'"
          >
            <button class="song-card" :class="{ selected: song.id === selectedSong?.id }" @click="selectSongCard(song)">
              <div class="card-bg" :style="{ backgroundImage: `url(${ensureSongCover(song)})` }" />
              <div class="card-overlay" />
              <div class="card-content">
                <div class="card-title">{{ song.title }}</div>
                <div class="card-artist">{{ song.artist }}</div>
                <div class="card-footer">
                  <span class="mini-status" :class="song.sourceType">{{ song.statusLabel }}</span>
                  <div class="diff-dots">
                    <span
                      v-for="diff in song.difficulties"
                      :key="diff.id"
                      class="diff-dot"
                      :style="{ backgroundColor: starColor(diff.starRating) }"
                    />
                  </div>
                </div>
              </div>
            </button>

            <div v-if="song.id === selectedSong?.id" class="sub-diff-list">
              <button
                v-for="diff in song.difficulties"
                :key="diff.id"
                class="sub-diff-card"
                :class="{ active: diff.id === selectedDifficulty?.id }"
                @click="selectDiffCard(song, diff)"
              >
                <span class="sub-grade" v-if="bestGradeByDiff.get(diff.id)">{{ bestGradeByDiff.get(diff.id) }}</span>
                <span class="sub-grade empty" v-else>—</span>
                <div class="sub-info">
                  <div class="sub-name">{{ difficultyDisplays.get(diff.id)?.name ?? diff.name }}</div>
                  <div class="sub-meta">
                    <span
                      class="sub-star"
                      :style="{ color: starColor(difficultyDisplays.get(diff.id)?.starRating ?? diff.starRating) }"
                    >
                      ★ {{ (difficultyDisplays.get(diff.id)?.starRating ?? diff.starRating).toFixed(2) }}
                    </span>
                    <span>谱师: {{ diff.mapper }}</span>
                    <span>{{ difficultyDisplays.get(diff.id)?.noteCount ?? diff.tapCount + diff.holdCount }} Notes</span>
                  </div>
                </div>
              </button>
            </div>
          </div>
        </div>

        <div class="pagination-bar" v-if="totalPages > 1">
          <button class="page-btn" :disabled="page <= 1" @click="goPage(page - 1)">
            <ChevronLeft :size="14" />
          </button>
          <span class="page-indicator">第 {{ page }} / {{ totalPages }} 页</span>
          <button class="page-btn" :disabled="page >= totalPages" @click="goPage(page + 1)">
            <ChevronRight :size="14" />
          </button>
        </div>
      </section>
    </main>

    <footer class="bottom-dock">
      <div class="dock-left">
        <button class="dock-btn pink-primary" @click="triggerFilePicker">
          <Upload :size="16" />
          <span>导入 MIDI</span>
        </button>

        <div class="mod-anchor">
          <button class="dock-btn" :class="{ active: activeModLabels.length > 0 }" @click="emit('openMods')">
            <SlidersHorizontal :size="16" />
            <span>模组 {{ activeModLabels.length ? `(${activeModLabels.join(',')})` : '' }}</span>
          </button>

        </div>

        <button class="dock-btn" @click="pickRandomSong">
          <Shuffle :size="16" />
          <span>随机</span>
        </button>

        <button class="dock-btn" @click="emit('openSettings')">
          <Settings :size="16" />
          <span>设置 · {{ settings.approachTimeMs }}ms</span>
        </button>
      </div>

      <button class="play-orb" @click="emit('startPlay')">
        <span class="play-orb-sub">{{ settings.gameMode }} START</span>
        <span class="play-orb-main">PLAY!</span>
      </button>
    </footer>

    <input ref="fileInputRef" type="file" accept=".mid,.midi" multiple class="hidden-input" @change="handleFileInput" />

    <div v-if="isDraggingFile" class="drop-overlay">
      <div class="drop-box">
        <Upload :size="44" />
        <h3>松开鼠标导入 MIDI 文件</h3>
        <p>所有八度音符将自动映射到 {{ modeConfig.columnCount }} 个轨道，并保留真实音高</p>
      </div>
    </div>
  </div>
</template>
<style scoped>
.song-select-shell {
  position: relative;
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: #070a12;
}
.bg-layer {
  position: absolute;
  inset: 0;
  background-size: cover;
  background-position: center;
  transition: background-image 0.35s ease;
  filter: saturate(1.12);
}
.bg-vignette {
  position: absolute;
  inset: 0;
  background: linear-gradient(90deg, rgba(8, 11, 20, 0.88) 0%, rgba(8, 11, 20, 0.35) 50%, rgba(8, 11, 20, 0.78) 100%);
}
.top-bar {
  position: relative;
  z-index: 10;
  height: 48px;
  padding: 0 18px;
  background: rgba(8, 11, 18, 0.86);
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.top-left, .top-right, .mode-strip { display: flex; align-items: center; gap: 10px; }
.top-icon-btn {
  width: 32px; height: 32px; border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.06); color: #fff;
  display: flex; align-items: center; justify-content: center; cursor: pointer;
}
.mode-switch {
  display: inline-flex; align-items: center; gap: 4px;
  padding: 3px; border-radius: 999px;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.12);
}
.mode-pill {
  display: inline-flex; align-items: center; gap: 5px;
  padding: 4px 11px; border-radius: 999px; font-size: 12px; font-weight: 800;
  border: 1px solid transparent; background: transparent; color: #94a3b8;
  cursor: pointer; transition: background-color 0.12s ease, color 0.12s ease;
}
.mode-pill:hover { color: #e2e8f0; background: rgba(255, 255, 255, 0.08); }
.mode-pill.active {
  background: rgba(56, 189, 248, 0.2); border-color: #38bdf8; color: #7dd3fc;
}
.top-text-btn {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 5px 12px; border-radius: 999px;
  border: 1px solid rgba(255, 102, 170, 0.45);
  background: rgba(255, 102, 170, 0.15); color: #fbcfe8;
  font-size: 12px; font-weight: 600; cursor: pointer;
}
.top-text-btn:hover { background: rgba(255, 102, 170, 0.32); color: #fff; }
.stat-chip, .user-badge, .clock-box {
  display: flex; align-items: center; gap: 7px; padding: 4px 10px;
  border-radius: 8px; background: rgba(255, 255, 255, 0.06); font-size: 12px;
}
.avatar-dot {
  width: 20px; height: 20px; border-radius: 50%;
  background: linear-gradient(135deg, #ff66aa, #38bdf8);
  display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 11px;
}
.clock-time { font-weight: 700; font-size: 12px; line-height: 1.1; }
.clock-up { font-size: 10px; color: #4ade80; }
.arena-grid {
  position: relative; z-index: 5; flex: 1; min-height: 0;
  display: grid; grid-template-columns: minmax(380px, 41%) 1fr minmax(410px, 40%);
  gap: 12px; padding: 12px 16px 68px;
}
.left-panel {
  grid-column: 1; display: flex; flex-direction: column; min-height: 0;
  background: linear-gradient(145deg, rgba(16, 22, 34, 0.88), rgba(10, 14, 24, 0.82));
  border: 1px solid rgba(255, 255, 255, 0.1); border-radius: 14px;
  backdrop-filter: blur(12px); overflow: hidden;
}
.song-hero { padding: 14px 18px; border-bottom: 1px solid rgba(255, 255, 255, 0.08); }
.hero-tags { display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; }
.status-badge { padding: 2px 10px; border-radius: 999px; font-size: 11px; font-weight: 800; }
.status-badge.builtin { background: #a3e635; color: #0f172a; }
.status-badge.imported { background: #f472b6; color: #0f172a; }
.delete-song-btn {
  display: inline-flex; align-items: center; gap: 4px; padding: 3px 8px;
  border-radius: 6px; border: 1px solid rgba(244, 63, 94, 0.4);
  background: rgba(244, 63, 94, 0.15); color: #fda4af; font-size: 11px; cursor: pointer;
}
.song-title {
  margin: 0; font-size: 28px; font-weight: 800; line-height: 1.15;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.song-artist { margin: 3px 0 8px; font-size: 14px; color: #cbd5e1; }
.meta-strip { display: flex; flex-wrap: wrap; gap: 14px; font-size: 12px; color: #cbd5e1; margin-bottom: 10px; }
.meta-strip span { display: inline-flex; align-items: center; gap: 5px; }
.diff-banner { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
.star-pill { padding: 2px 9px; border-radius: 999px; color: #090d16; font-weight: 800; font-size: 12px; }
.diff-name { font-size: 13px; font-weight: 700; color: #fde047; }
.mapper-by { font-size: 12px; color: var(--text-muted); }
.stats-grid { display: grid; grid-template-columns: auto auto 1fr 1fr 1.3fr; gap: 10px; align-items: end; }
.count-stat { display: flex; flex-direction: column; }
.count-stat .lbl { font-size: 11px; color: var(--text-muted); }
.count-stat strong { font-size: 14px; }
.bar-stat { display: flex; flex-direction: column; gap: 4px; }
.bar-top { display: flex; justify-content: space-between; align-items: center; font-size: 11px; color: #cbd5e1; }
.speed-inline-ctrl { display: inline-flex; align-items: center; gap: 4px; }
.speed-inline-ctrl button {
  width: 17px; height: 17px; border-radius: 4px; border: 1px solid rgba(255, 255, 255, 0.18);
  background: rgba(255, 255, 255, 0.08); color: #fff; display: flex; align-items: center; justify-content: center; cursor: pointer; padding: 0;
}
.mini-bar { height: 5px; border-radius: 999px; background: rgba(255, 255, 255, 0.12); overflow: hidden; }
.mini-fill { height: 100%; border-radius: 999px; }
.panel-tabs {
  display: flex; align-items: center; gap: 12px; padding: 8px 18px;
  background: rgba(0, 0, 0, 0.25); border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}
.panel-tabs button {
  background: none; border: none; color: var(--text-muted); font-size: 13px; font-weight: 700;
  cursor: pointer; padding: 4px 2px; border-bottom: 2px solid transparent;
}
.panel-tabs button.active { color: #fff; border-bottom-color: var(--accent-pink); }
.tab-filters { margin-left: auto; display: flex; gap: 6px; }
.filter-chip { font-size: 11px; padding: 2px 8px; border-radius: 6px; background: rgba(255, 255, 255, 0.08); color: #cbd5e1; }
.tab-content { flex: 1; min-height: 0; display: flex; flex-direction: column; padding: 10px 14px; }
.rank-list { flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 6px; padding-right: 4px; }
.rank-row {
  display: grid; grid-template-columns: 32px 30px 1fr auto auto auto 36px; align-items: center; gap: 10px;
  padding: 7px 10px; border-radius: 8px; background: rgba(255, 255, 255, 0.055); border: 1px solid rgba(255, 255, 255, 0.06);
}
.rank-row:first-child { background: rgba(255, 255, 255, 0.14); border-color: rgba(255, 255, 255, 0.24); }
.rank-idx { font-size: 13px; font-weight: 800; color: #cbd5e1; }
.rank-avatar {
  width: 28px; height: 28px; border-radius: 6px; background: linear-gradient(135deg, #38bdf8, #818cf8);
  display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 12px;
}
.p-name { font-size: 13px; font-weight: 700; }
.p-sub { font-size: 10px; color: var(--text-muted); }
.rank-metric { display: flex; flex-direction: column; align-items: flex-end; font-size: 11px; }
.rank-metric span { color: var(--text-muted); font-size: 10px; }
.rank-score { font-size: 15px; font-weight: 800; font-variant-numeric: tabular-nums; }
.grade-badge {
  width: 34px; height: 24px; border-radius: 6px; display: flex; align-items: center; justify-content: center;
  font-weight: 900; font-size: 12px; color: #1e1033; background: linear-gradient(135deg, #ff9ecd, #c084fc);
}
.grade-SS { background: linear-gradient(135deg, #ff9ecd, #c084fc); color: #1e1033; }
.grade-S { background: #fde047; color: #090d16; }
.grade-A { background: #a3e635; color: #090d16; }
.grade-B { background: #38bdf8; color: #090d16; }
.grade-C { background: #fb923c; color: #090d16; }
.grade-D { background: #f43f5e; color: #fff; }
.pb-wrap { margin-top: 8px; }
.pb-heading { font-size: 11px; font-weight: 700; color: #cbd5e1; margin-bottom: 4px; padding-left: 2px; }
.personal-best-bar {
  padding: 9px 12px; border-radius: 10px;
  background: rgba(163, 230, 53, 0.16);
  border: 1px solid rgba(163, 230, 53, 0.45); display: flex; align-items: center; gap: 12px; font-size: 13px;
}
.pb-rank { font-size: 13px; font-weight: 900; color: #bef264; }
.pb-avatar { width: 26px; height: 26px; border-radius: 6px; }
.pb-score { margin-left: auto; font-size: 18px; font-variant-numeric: tabular-nums; }
.pb-none { color: #cbd5e1; font-size: 12px; }
.empty-ranks {
  flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center;
  text-align: center; color: var(--text-muted); gap: 6px;
}
.empty-ranks p { margin: 0; color: #e2e8f0; font-weight: 600; }
.empty-ranks span { font-size: 12px; }
.details-box { display: flex; flex-direction: column; gap: 10px; overflow-y: auto; }
.detail-card { background: rgba(255, 255, 255, 0.045); border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 10px; padding: 12px; }
.detail-card h4 { margin: 0 0 6px; font-size: 13px; color: var(--accent-cyan); }
.detail-card p { margin: 0; font-size: 12px; line-height: 1.5; color: #cbd5e1; }
.key-summary-row { display: flex; justify-content: space-between; align-items: center; font-size: 12px; padding: 4px 0; }
.key-summary-row code { background: rgba(15, 23, 42, 0.8); padding: 2px 8px; border-radius: 5px; color: #fde047; font-weight: 700; }
.right-panel { grid-column: 3; display: flex; flex-direction: column; min-height: 0; gap: 10px; }
.search-panel {
  background: rgba(12, 16, 26, 0.88); border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 12px; padding: 10px 12px; backdrop-filter: blur(10px); display: flex; flex-direction: column; gap: 8px;
}
.search-box {
  display: flex; align-items: center; gap: 8px; background: rgba(8, 11, 18, 0.72);
  border: 1px solid rgba(255, 255, 255, 0.16); border-radius: 10px; padding: 9px 12px;
}
.search-ico { color: #e2e8f0; order: 2; }
.search-box input { flex: 1; background: none; border: none; color: #fff; outline: none; font-size: 14px; order: 1; }
.search-box input::placeholder { color: #94a3b8; }
.match-count { font-size: 11px; color: #facc15; margin-top: -4px; padding-left: 2px; }
.loading-tag { color: #7dd3fc; }
.error-tag { color: #fda4af; }
.star-filter-block { display: flex; flex-direction: column; gap: 4px; }
.star-filter-row { display: flex; align-items: center; gap: 8px; font-size: 11px; background: rgba(255,255,255,0.06); border-radius: 8px; padding: 5px 8px; }
.filter-lbl { color: #cbd5e1; font-size: 11px; }
.star-num { font-variant-numeric: tabular-nums; font-weight: 700; }
.reset-filter-btn {
  flex-shrink: 0; padding: 3px 10px; border-radius: 6px; border: 1px solid #38bdf8;
  background: rgba(56, 189, 248, 0.22); color: #bae6fd; font-size: 11px; font-weight: 700; cursor: pointer;
}
.reset-filter-btn:hover { background: rgba(56, 189, 248, 0.38); color: #fff; }
.rainbow-slider {
  flex: 1; height: 7px; border-radius: 999px;
  background: linear-gradient(90deg, #38bdf8, #4ade80, #facc15, #fb923c, #ec4899, #a855f7);
  appearance: none; cursor: pointer;
}
.rainbow-slider::-webkit-slider-thumb {
  appearance: none; width: 14px; height: 14px; border-radius: 50%; background: #fff; border: 2px solid #090d16;
}
.dropdown-row { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.dropdown-row label {
  display: flex; align-items: center; justify-content: space-between; gap: 6px;
  font-size: 11px; color: var(--text-muted); background: rgba(255, 255, 255, 0.05); padding: 4px 8px; border-radius: 7px;
}
.dropdown-row select { background: #0f172a; color: #fff; border: none; outline: none; font-size: 11px; border-radius: 4px; padding: 2px 4px; }
.song-carousel {
  flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; display: flex; flex-direction: column; gap: 8px;
  padding-left: 16px; padding-right: 4px;
  scrollbar-gutter: stable;
  overscroll-behavior: contain;
}
.song-card-wrap {
  padding-left: var(--curve-offset, 0px);
  transition: padding-left 0.1s ease-out;
  min-width: 0;
}
.song-card {
  position: relative; width: 100%; text-align: left; border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.14); overflow: hidden; padding: 12px 16px;
  cursor: pointer; background: #111827; color: #fff;
  transition: border-color 0.16s ease, box-shadow 0.16s ease, background-color 0.16s ease;
}
.song-card:hover { border-color: rgba(255, 255, 255, 0.42); box-shadow: 0 4px 18px rgba(0, 0, 0, 0.22); }
.song-card.selected {
  border-color: #fff; background: #f8fafc; color: #0f172a;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.34);
}
.song-card.selected::before {
  content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: 4px; z-index: 3;
  background: #a3e635; border-radius: 12px 0 0 12px;
}
.card-bg { position: absolute; inset: 0; background-size: cover; background-position: center; opacity: 0.45; }
.song-card.selected .card-bg { opacity: 0.18; }
.card-overlay {
  position: absolute; inset: 0;
  background: linear-gradient(90deg, rgba(10, 14, 24, 0.88) 0%, rgba(10, 14, 24, 0.45) 100%);
}
.song-card.selected .card-overlay {
  background: linear-gradient(90deg, rgba(255, 255, 255, 0.92) 0%, rgba(255, 255, 255, 0.55) 100%);
}
.card-content { position: relative; z-index: 1; }
.card-title { font-size: 16px; font-weight: 800; }
.card-artist { font-size: 12px; opacity: 0.78; margin-top: 2px; }
.card-footer { display: flex; align-items: center; gap: 8px; margin-top: 8px; }
.mini-status { padding: 1px 8px; border-radius: 999px; font-size: 10px; font-weight: 800; }
.mini-status.builtin { background: #a3e635; color: #0f172a; }
.mini-status.imported { background: #f472b6; color: #0f172a; }
.diff-dots { display: flex; gap: 4px; }
.diff-dot { width: 8px; height: 8px; border-radius: 50%; }
.sub-diff-list {
  margin-top: 6px;
  margin-left: var(--sub-diff-inset, 28px);
  margin-right: 0;
  display: flex; flex-direction: column; gap: 5px;
}
.sub-diff-card {
  width: 100%;
  display: flex; align-items: center; gap: 10px; padding: 8px 12px; border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.14); background: rgba(15, 23, 42, 0.9);
  color: #e2e8f0; text-align: left; cursor: pointer;
}
.sub-diff-card.active {
  background: linear-gradient(90deg, rgba(163, 230, 53, 0.92), rgba(132, 204, 22, 0.85));
  color: #090d16; border-color: #fff;
}
.sub-grade {
  width: 26px; height: 26px; border-radius: 50%; background: rgba(0, 0, 0, 0.28);
  display: flex; align-items: center; justify-content: center; font-weight: 900; font-size: 12px;
}
.sub-name { font-size: 13px; font-weight: 800; }
.sub-meta { display: flex; gap: 10px; font-size: 11px; opacity: 0.85; }
.sub-diff-card.active .sub-star { color: #090d16 !important; font-weight: 800; }

.pagination-bar {
  display: flex; align-items: center; justify-content: center; gap: 12px;
  padding: 6px 12px; background: rgba(12, 16, 26, 0.86); border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 10px;
}
.page-btn {
  width: 30px; height: 30px; border-radius: 8px; border: 1px solid rgba(255, 255, 255, 0.18);
  background: rgba(255, 255, 255, 0.08); color: #fff;
  display: flex; align-items: center; justify-content: center; cursor: pointer;
}
.page-btn:disabled { opacity: 0.35; cursor: not-allowed; }
.page-indicator { font-size: 12px; font-weight: 700; color: #e2e8f0; font-variant-numeric: tabular-nums; }

.bottom-dock {
  position: fixed; left: 0; right: 0; bottom: 0; height: 54px; z-index: 20;
  background: rgba(10, 14, 22, 0.92); border-top: 1px solid rgba(255, 255, 255, 0.1);
  display: flex; align-items: center; padding: 0 20px;
}
.dock-left { display: flex; align-items: center; gap: 10px; }
.dock-btn {
  display: inline-flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; height: 46px; padding: 0 18px;
  border-radius: 10px; border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.08); color: #fff; font-size: 11px; font-weight: 700; cursor: pointer;
}
.dock-btn:hover { background: rgba(255, 255, 255, 0.15); }
.dock-btn.active { border-color: var(--accent-cyan); background: rgba(56, 189, 248, 0.22); }
.dock-btn.pink-primary { background: linear-gradient(135deg, #ec4899, #db2777); border-color: #f472b6; }
.mod-anchor { position: relative; }
.mod-popover {
  position: absolute; bottom: 48px; left: 0; width: 260px; background: #0f172a;
  border: 1px solid rgba(255, 255, 255, 0.16); border-radius: 12px; padding: 8px;
  box-shadow: 0 18px 40px rgba(0, 0, 0, 0.7); display: flex; flex-direction: column; gap: 6px;
}
.mod-option {
  text-align: left; padding: 8px 10px; border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.08); background: rgba(255, 255, 255, 0.04);
  color: #e2e8f0; cursor: pointer; display: flex; flex-direction: column; gap: 2px;
}
.mod-option strong { font-size: 12px; }
.mod-option span { font-size: 11px; color: var(--text-muted); }
.mod-option.on { background: rgba(56, 189, 248, 0.22); border-color: #38bdf8; color: #fff; }
.play-orb {
  position: fixed; right: 18px; bottom: 10px; width: 128px; height: 128px;
  border-radius: 50%; border: 5px solid #fff;
  background: radial-gradient(circle at 35% 30%, #ff7ec2 0%, #ee3f96 55%, #be185d 100%);
  color: #fff; box-shadow: 0 10px 35px rgba(236, 72, 153, 0.65);
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  cursor: pointer; z-index: 30; transition: transform 0.16s ease, box-shadow 0.16s ease;
}
.play-orb:hover { transform: scale(1.06); box-shadow: 0 14px 45px rgba(236, 72, 153, 0.85); }
.play-orb-sub { font-size: 10px; font-weight: 800; letter-spacing: 1px; opacity: 0.9; }
.play-orb-main { font-size: 26px; font-weight: 900; letter-spacing: 0.5px; }
.hidden-input { display: none; }
.drop-overlay {
  position: fixed; inset: 0; z-index: 80; background: rgba(9, 13, 22, 0.82);
  backdrop-filter: blur(8px); display: flex; align-items: center; justify-content: center;
}
.drop-box {
  border: 2px dashed #ff66aa; border-radius: 20px; padding: 46px 64px;
  text-align: center; background: rgba(255, 102, 170, 0.12);
}
.drop-box h3 { margin: 12px 0 6px; }
.drop-box p { margin: 0; font-size: 13px; color: #cbd5e1; }
</style>