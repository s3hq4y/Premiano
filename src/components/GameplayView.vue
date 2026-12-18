<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue'
import { Pause, Play, RotateCcw, ArrowLeft, Volume2 } from 'lucide-vue-next'
import {
  AUDIO_CONFIG,
  BACKGROUND_PLAYBACK_CONFIG,
  GAME_MODE_CONFIG,
  JUDGMENT_ACC_WEIGHT,
  JUDGMENT_COLORS,
  JUDGMENT_SCORE_WEIGHT,
  JUDGMENT_WINDOWS_MS
} from '@/config/gameConfig'
import { audioEngine } from '@/engine/audioEngine'
import type {
  ChartNote,
  GameMode,
  GameSettings,
  GameplayResult,
  JudgmentType,
  LaneIndex,
  ModState,
  SongDifficulty,
  SongItem
} from '@/types/game'
import { buildRuntimeChart, type RuntimeChart } from '@/utils/chartRuntime'
import {
  calculateGrade,
  formatDurationMs,
  formatKeyLabel,
  getModeColumnFallbackMidi,
  getModeKeyBindings,
  getModeKeyboardLayout,
  midiToNoteName
} from '@/utils/musicTheory'

interface RuntimeNote extends ChartNote {
  hit: boolean
  missed: boolean
  holding: boolean
  holdCompleted: boolean
  autoOnly: boolean
  voiceKey?: string
  audioDurationMs: number
  pitchTag: string
}

interface RuntimeBackgroundNote extends ChartNote {
  played: boolean
}


const props = defineProps<{
  song: SongItem
  difficulty: SongDifficulty
  settings: GameSettings
  mods: ModState
}>()

const emit = defineEmits<{
  (e: 'finish', result: GameplayResult): void
  (e: 'exit'): void
}>()

const speedRate = computed(() => {
  if (props.mods.doubleTime || props.mods.nightcore) return 1.5
  if (props.mods.halfTime || props.mods.daycore) return 0.75
  return 1
})

const pitchShift = computed(() => {
  if (props.mods.nightcore) return 3
  if (props.mods.daycore) return -3
  return 0
})

const windowScale = computed(() => {
  let scale = 1
  if (props.mods.hardRock) scale *= 0.75
  if (props.mods.difficultyAdjust) scale *= props.mods.difficultyAdjustWindowScale
  return Math.max(0.25, Math.min(2, scale))
})

const effectiveAuto = computed(() => props.mods.autoPlay || props.mods.cinema)
const effectiveNoRelease = computed(() => props.mods.noRelease)

const gameMode = computed<GameMode>(() => props.settings.gameMode)
const modeConfig = computed(() => GAME_MODE_CONFIG[gameMode.value])
const columnCount = computed(() => modeConfig.value.columnCount)
const keyBindings = computed(() => getModeKeyBindings(gameMode.value, props.settings.keyBindings))

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value))
}

function shiftMidis(notes: number[]): number[] {
  const shift = pitchShift.value
  if (shift === 0) return notes
  return notes.map((m) => Math.max(21, Math.min(108, m + shift)))
}

function noteOpacity(headProgress: number): number {
  if (props.mods.flashlight) return clamp01((headProgress - 0.82) / 0.18)
  if (props.mods.hidden) return clamp01(1 - (headProgress - 0.7) / 0.3)
  if (props.mods.fadeIn) return clamp01((headProgress - 0.5) / 0.4)
  return 1
}

const isPaused = ref(false)
const currentTimeMs = ref(0)
const combo = ref(0)
const maxCombo = ref(0)
const lastJudgment = ref<{ type: JudgmentType; deltaMs: number | null; seq: number } | null>(null)
const pressedLanes = reactive<boolean[]>(Array(12).fill(false))
const autoFlashLanes = reactive<boolean[]>(Array(12).fill(false))

const judgmentCounts = reactive<Record<JudgmentType, number>>({
  MAX: 0,
  '300': 0,
  '200': 0,
  '100': 0,
  '50': 0,
  MISS: 0
})

let runtimeNotes: RuntimeNote[] = []
let playerNotes: RuntimeNote[] = []
let autoNotes: RuntimeNote[] = []
let notesByLane: RuntimeNote[][] = []
let backgroundNotes: RuntimeBackgroundNote[] = []
let runtimeChart: RuntimeChart | null = null
const runtimeUnits = ref(0)
const runtimeDifficultyName = ref('')
const runtimeStarRating = ref(0)
let rafId: number | null = null
let startPerfMs = 0
let pausedAtMs = 0
let finishedEmitted = false
let finalizing = false
let seqCounter = 0
let playerCursor = 0
let autoCursor = 0
let autoModeCursor = 0
let backgroundCursor = 0
let playheadMs = 0
let lastHudUpdatePerf = -Infinity
const activeHolds = new Set<RuntimeNote>()
const activeHoldsByLane: Array<Set<RuntimeNote>> = Array.from(
  { length: 12 },
  () => new Set<RuntimeNote>()
)
const autoFlashTimers: Array<number | null> = Array.from(
  { length: 12 },
  () => null as number | null
)

const notesCanvas = ref<HTMLCanvasElement | null>(null)
let notesContext: CanvasRenderingContext2D | null = null
let notesWidth = 0
let notesHeight = 0
let notesResizeObserver: ResizeObserver | null = null

const totalUnits = computed(() => runtimeUnits.value)

const totalJudged = computed(() => {
  return (
    judgmentCounts.MAX +
    judgmentCounts['300'] +
    judgmentCounts['200'] +
    judgmentCounts['100'] +
    judgmentCounts['50'] +
    judgmentCounts.MISS
  )
})

const accWeightSum = computed(() => {
  return (
    judgmentCounts.MAX * JUDGMENT_ACC_WEIGHT.MAX +
    judgmentCounts['300'] * JUDGMENT_ACC_WEIGHT['300'] +
    judgmentCounts['200'] * JUDGMENT_ACC_WEIGHT['200'] +
    judgmentCounts['100'] * JUDGMENT_ACC_WEIGHT['100'] +
    judgmentCounts['50'] * JUDGMENT_ACC_WEIGHT['50'] +
    judgmentCounts.MISS * JUDGMENT_ACC_WEIGHT.MISS
  )
})

const rawScoreSum = computed(() => {
  return (
    judgmentCounts.MAX * JUDGMENT_SCORE_WEIGHT.MAX +
    judgmentCounts['300'] * JUDGMENT_SCORE_WEIGHT['300'] +
    judgmentCounts['200'] * JUDGMENT_SCORE_WEIGHT['200'] +
    judgmentCounts['100'] * JUDGMENT_SCORE_WEIGHT['100'] +
    judgmentCounts['50'] * JUDGMENT_SCORE_WEIGHT['50'] +
    judgmentCounts.MISS * JUDGMENT_SCORE_WEIGHT.MISS
  )
})

const accuracy = computed(() => {
  if (totalJudged.value === 0) return 100
  return Number(((accWeightSum.value / totalJudged.value) * 100).toFixed(2))
})

const score = computed(() => {
  const maxUnits = Math.max(1, totalUnits.value)
  return Math.round((rawScoreSum.value / maxUnits) * 1000000)
})

const songDurationMs = computed(() => Math.max(1, props.song.durationMs / speedRate.value))

const progressPercent = computed(() => {
  return Math.min(100, Math.max(0, (currentTimeMs.value / songDurationMs.value) * 100))
})

const keyboardLayout = computed(() => getModeKeyboardLayout(gameMode.value, props.mods.mirror))
const whiteKeyItems = computed(() => keyboardLayout.value.filter((k) => !k.isBlack))
const blackKeyItems = computed(() => keyboardLayout.value.filter((k) => k.isBlack))

const keyToLane = computed(() => {
  const map = new Map<string, LaneIndex>()
  const bindings = keyBindings.value
  for (let i = 0; i < columnCount.value; i++) {
    const key = bindings[i]
    if (key) map.set(key.toLowerCase(), i as LaneIndex)
  }
  return map
})


function initRun() {
  audioEngine.stopAll()
  const timeScale = 1 / speedRate.value
  const chart = buildRuntimeChart(props.difficulty, props.song, gameMode.value, props.mods)
  runtimeChart = chart
  runtimeUnits.value = chart.totalUnits
  runtimeDifficultyName.value = chart.difficultyName
  runtimeStarRating.value = chart.starRating

  const toRuntime = (n: ChartNote, autoOnly: boolean): RuntimeNote => {
    const midiNotes = shiftMidis(n.midiNotes)
    return {
      ...n,
      timeMs: n.timeMs * timeScale,
      midiNotes,
      pitchTag: midiNotes.map(midiToNoteName).join('+'),
      audioDurationMs: n.durationMs * timeScale,
      durationMs: props.mods.holdOff ? 0 : n.durationMs * timeScale,
      hit: false,
      missed: false,
      holding: false,
      holdCompleted: false,
      autoOnly
    }
  }

  playerNotes = chart.playerNotes.map((n) => toRuntime(n, false))
  autoNotes = chart.autoNotes.map((n) => toRuntime(n, true))
  playerNotes.sort((a, b) => a.timeMs - b.timeMs)
  autoNotes.sort((a, b) => a.timeMs - b.timeMs)
  runtimeNotes = [...playerNotes, ...autoNotes].sort((a, b) => a.timeMs - b.timeMs)

  // Per-lane indexes make input lookup O(log n + notes in the hit window),
  // instead of scanning every note in the chart for each key press.
  notesByLane = Array.from({ length: 12 }, () => [])
  for (const note of playerNotes) notesByLane[note.lane].push(note)
  for (const laneNotes of notesByLane) {
    laneNotes.sort((a, b) => a.timeMs - b.timeMs)
  }

  backgroundNotes = (props.difficulty.backgroundNotes ?? [])
    .map((n) => ({
      ...n,
      timeMs: n.timeMs * timeScale,
      durationMs: n.durationMs * timeScale,
      midiNotes: shiftMidis(n.midiNotes),
      played: false
    }))
    .sort((a, b) => a.timeMs - b.timeMs)

  playerCursor = 0
  autoCursor = 0
  autoModeCursor = 0
  backgroundCursor = 0
  activeHolds.clear()
  for (const holds of activeHoldsByLane) holds.clear()
  for (let lane = 0; lane < 12; lane++) clearAutoFlash(lane)

  combo.value = 0
  maxCombo.value = 0
  lastJudgment.value = null
  finishedEmitted = false
  finalizing = false
  judgmentCounts.MAX = 0
  judgmentCounts['300'] = 0
  judgmentCounts['200'] = 0
  judgmentCounts['100'] = 0
  judgmentCounts['50'] = 0
  judgmentCounts.MISS = 0
  pressedLanes.fill(false)
  autoFlashLanes.fill(false)
  playheadMs = 0
  lastHudUpdatePerf = -Infinity
  currentTimeMs.value = 0
  isPaused.value = false
  startPerfMs = performance.now()
}

function lowerBoundByTime<T extends { timeMs: number }>(notes: T[], timeMs: number): number {
  let low = 0
  let high = notes.length
  while (low < high) {
    const mid = (low + high) >> 1
    if (notes[mid].timeMs < timeMs) low = mid + 1
    else high = mid
  }
  return low
}

function clearAutoFlash(lane: number) {
  const timer = autoFlashTimers[lane]
  if (timer !== null) {
    window.clearTimeout(timer)
    autoFlashTimers[lane] = null
  }
  autoFlashLanes[lane] = false
}

function flashAutoLane(lane: number, persistent = false) {
  const timer = autoFlashTimers[lane]
  if (timer !== null) window.clearTimeout(timer)
  autoFlashTimers[lane] = null
  autoFlashLanes[lane] = true
  if (!persistent) {
    autoFlashTimers[lane] = window.setTimeout(() => {
      autoFlashLanes[lane] = false
      autoFlashTimers[lane] = null
    }, 140)
  }
}

function addHolding(note: RuntimeNote) {
  if (note.durationMs <= 0 || note.holdCompleted) return
  note.holding = true
  activeHolds.add(note)
  activeHoldsByLane[note.lane].add(note)
}

function removeHolding(note: RuntimeNote) {
  note.holding = false
  activeHolds.delete(note)
  activeHoldsByLane[note.lane]?.delete(note)
}

function playAutomaticNote(note: RuntimeNote, autoMode: boolean) {
  note.hit = true
  const playDur =
    note.audioDurationMs > 0
      ? note.audioDurationMs + 160
      : AUDIO_CONFIG.DEFAULT_TAP_DURATION_MS
  note.voiceKey = audioEngine.playNotes(
    note.midiNotes,
    note.velocity * (autoMode ? 1 : BACKGROUND_PLAYBACK_CONFIG.VOLUME_SCALE),
    playDur,
    `${autoMode ? 'auto' : 'arp'}_${note.id}`
  )
  if (note.durationMs > 0) {
    flashAutoLane(note.lane, true)
    addHolding(note)
  } else {
    flashAutoLane(note.lane)
  }
  if (autoMode) recordJudgment('MAX', 0)
}

function processActiveHolds(judgeTime: number) {
  // Only active holds are visited; completed chart history is never scanned.
  for (const note of activeHolds) {
    if (!note.holding || note.holdCompleted) {
      removeHolding(note)
      continue
    }
    if (judgeTime < note.timeMs + note.durationMs) continue

    removeHolding(note)
    note.holdCompleted = true
    if (effectiveAuto.value || note.autoOnly) {
      clearAutoFlash(note.lane)
      if (note.voiceKey) audioEngine.releaseVoice(note.voiceKey)
    }
    if (effectiveAuto.value || !note.autoOnly) recordJudgment('MAX', 0)
    if (finishedEmitted) return
  }
}

function processNoteHeads(judgeTime: number, missWindow: number) {
  if (effectiveAuto.value) {
    // AutoPlay/Cinema uses one global cursor to preserve judgment order.
    while (autoModeCursor < runtimeNotes.length) {
      const note = runtimeNotes[autoModeCursor]
      if (note.hit || note.missed || note.holdCompleted) {
        autoModeCursor++
        continue
      }
      if (judgeTime < note.timeMs) break
      autoModeCursor++
      playAutomaticNote(note, true)
      if (finishedEmitted) return
    }
    return
  }

  // Player misses and automatic fill-in notes have independent cursors. A
  // player note inside its hit window must not block a due auto note later in
  // the chart.
  while (playerCursor < playerNotes.length) {
    const note = playerNotes[playerCursor]
    if (note.hit || note.missed || note.holdCompleted) {
      playerCursor++
      continue
    }
    if (judgeTime - note.timeMs <= missWindow) break
    note.missed = true
    if (note.durationMs > 0) note.holdCompleted = true
    playerCursor++
    recordJudgment('MISS')
    if (note.durationMs > 0) recordJudgment('MISS')
    if (finishedEmitted) return
  }

  while (autoCursor < autoNotes.length) {
    const note = autoNotes[autoCursor]
    if (note.hit || note.missed || note.holdCompleted) {
      autoCursor++
      continue
    }
    if (judgeTime < note.timeMs) break
    autoCursor++
    playAutomaticNote(note, false)
  }
}

function processBackgroundNotes(judgeTime: number) {
  while (backgroundCursor < backgroundNotes.length) {
    const bg = backgroundNotes[backgroundCursor]
    if (bg.timeMs > judgeTime + BACKGROUND_PLAYBACK_CONFIG.LOOKAHEAD_MS) break
    backgroundCursor++
    if (bg.played) continue
    bg.played = true
    const delaySec = Math.max(0, (bg.timeMs - judgeTime) / 1000)
    const playDur =
      bg.durationMs > 0 ? bg.durationMs + 180 : AUDIO_CONFIG.DEFAULT_TAP_DURATION_MS
    audioEngine.playNotes(
      bg.midiNotes,
      bg.velocity * BACKGROUND_PLAYBACK_CONFIG.VOLUME_SCALE,
      playDur,
      `bg_${bg.id}`,
      delaySec
    )
  }
}

function resetBackgroundForPause(judgeTime: number) {
  const oldCursor = backgroundCursor
  let firstFuture = lowerBoundByTime(backgroundNotes, judgeTime)
  while (
    firstFuture < backgroundNotes.length &&
    backgroundNotes[firstFuture].timeMs <= judgeTime
  ) {
    firstFuture++
  }
  // Only notes already scheduled inside the lookahead window need to be rewound.
  if (firstFuture < oldCursor) {
    for (let index = firstFuture; index < oldCursor; index++) {
      backgroundNotes[index].played = false
    }
    backgroundCursor = firstFuture
  }
}

function prewarmCurrentChart() {
  const midis: number[] = []
  for (const note of runtimeNotes) midis.push(...note.midiNotes)
  for (const note of backgroundNotes) midis.push(...note.midiNotes)
  const fallbackMidis = shiftMidis(
    Array.from({ length: columnCount.value }, (_, lane) =>
      getModeColumnFallbackMidi(gameMode.value, lane)
    )
  )
  // Runtime and background notes already contain the active pitch shift.
  audioEngine.prewarmNotes([...midis, ...fallbackMidis])
}

function resizeNotesCanvas() {
  const canvas = notesCanvas.value
  if (!canvas) return
  const rect = canvas.getBoundingClientRect()
  notesWidth = rect.width
  notesHeight = rect.height
  if (notesWidth <= 0 || notesHeight <= 0) return

  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  canvas.width = Math.max(1, Math.round(notesWidth * dpr))
  canvas.height = Math.max(1, Math.round(notesHeight * dpr))
  const context = canvas.getContext('2d')
  if (!context) return
  context.setTransform(dpr, 0, 0, dpr, 0, 0)
  notesContext = context
  drawNotes(playheadMs - props.settings.audioOffsetMs)
}

function drawRuntimeNote(
  note: RuntimeNote,
  judgeTime: number,
  layout: ReturnType<typeof getModeKeyboardLayout>
) {
  const context = notesContext
  if (!context || notesWidth <= 0 || notesHeight <= 0) return
  const geom = layout[note.lane]
  if (!geom) return

  const approach = props.settings.approachTimeMs
  const headProgress = note.holding ? 1 : 1 - (note.timeMs - judgeTime) / approach
  const opacity = noteOpacity(headProgress)
  if (opacity <= 0) return
  const tailProgress = 1 - (note.timeMs + note.durationMs - judgeTime) / approach
  const x = (geom.laneLeftPct / 100) * notesWidth
  const width = (geom.laneWidthPct / 100) * notesWidth
  const headY = headProgress * notesHeight

  context.save()
  context.globalAlpha = opacity
  if (note.durationMs > 0) {
    const bodyTop = Math.max(-0.05, Math.min(1.02, tailProgress)) * notesHeight
    const bodyBottom = Math.max(0, Math.min(1.02, headProgress)) * notesHeight
    const bodyHeight = Math.max(0, bodyBottom - bodyTop)
    if (bodyHeight > 0) {
      context.fillStyle = geom.isBlack
        ? 'rgba(251, 146, 60, 0.68)'
        : 'rgba(56, 189, 248, 0.68)'
      context.fillRect(x + 2, bodyTop, Math.max(0, width - 4), bodyHeight)
    }
  }

  context.fillStyle = geom.isBlack ? '#fb923c' : '#38bdf8'
  context.fillRect(x + 3, headY - 12, Math.max(0, width - 6), 24)
  context.strokeStyle = geom.isBlack ? '#fed7aa' : '#bae6fd'
  context.lineWidth = 1
  context.strokeRect(x + 3.5, headY - 11.5, Math.max(0, width - 7), 23)
  if (props.settings.showNotePitchTag && width > 28) {
    context.fillStyle = geom.isBlack ? '#431407' : '#082f49'
    context.fillText(note.pitchTag, x + width / 2, headY)
  }
  context.restore()
}

function drawNotes(judgeTime: number) {
  const context = notesContext
  if (!context || notesWidth <= 0 || notesHeight <= 0) return
  context.clearRect(0, 0, notesWidth, notesHeight)
  context.font = '900 10px sans-serif'
  context.textAlign = 'center'
  context.textBaseline = 'middle'

  const layout = keyboardLayout.value
  const approach = props.settings.approachTimeMs
  const startTime = judgeTime - 240
  const endTime = judgeTime + approach
  const laneCount = Math.min(columnCount.value, notesByLane.length)

  // Binary-search each lane's time window; no full-chart scan is needed to
  // produce the falling-note frame.
  for (let lane = 0; lane < laneCount; lane++) {
    const notes = notesByLane[lane]
    let index = lowerBoundByTime(notes, startTime)
    for (; index < notes.length; index++) {
      const note = notes[index]
      if (note.timeMs > endTime) break
      if (note.missed || note.holdCompleted || (note.hit && note.durationMs === 0)) continue
      drawRuntimeNote(note, judgeTime, layout)
    }
  }

  // A held note can have its head far above the normal time window.
  for (const note of activeHolds) {
    if (note.autoOnly || note.missed || note.holdCompleted || note.timeMs >= startTime) continue
    drawRuntimeNote(note, judgeTime, layout)
  }
}

function recordJudgment(type: JudgmentType, deltaMs: number | null = null) {
  if (finishedEmitted && !finalizing) return
  judgmentCounts[type] += 1

  if (type === 'MISS') {
    combo.value = 0
  } else {
    combo.value += 1
    if (combo.value > maxCombo.value) maxCombo.value = combo.value
  }

  lastJudgment.value = { type, deltaMs, seq: ++seqCounter }

  if (finishedEmitted || finalizing || props.mods.noFail) return
  if (props.mods.suddenDeath && type === 'MISS') {
    finishGame(false, true)
  } else if (props.mods.perfect && type !== 'MAX') {
    finishGame(false, true)
  }
}

function judgeDelta(absDelta: number): JudgmentType {
  const w = (type: JudgmentType) => JUDGMENT_WINDOWS_MS[type] * windowScale.value
  if (absDelta <= w('MAX')) return 'MAX'
  if (absDelta <= w('300')) return '300'
  if (absDelta <= w('200')) return '200'
  if (absDelta <= w('100')) return '100'
  if (absDelta <= w('50')) return '50'
  return 'MISS'
}

function handleLanePress(lane: LaneIndex) {
  if (isPaused.value || effectiveAuto.value) return
  pressedLanes[lane] = true

  const nowSongMs = playheadMs - props.settings.audioOffsetMs
  const missWindow = JUDGMENT_WINDOWS_MS.MISS * windowScale.value
  const laneNotes = notesByLane[lane] ?? []
  let candidate: RuntimeNote | null = null
  let bestAbs = Infinity
  const start = lowerBoundByTime(laneNotes, nowSongMs - missWindow)

  for (let index = start; index < laneNotes.length; index++) {
    const note = laneNotes[index]
    const delta = note.timeMs - nowSongMs
    if (delta > missWindow) break
    if (note.hit || note.missed) continue
    const abs = Math.abs(delta)
    if (abs <= missWindow && abs < bestAbs) {
      bestAbs = abs
      candidate = note
    }
  }

  if (candidate) {
    const deltaMs = Math.round(nowSongMs - candidate.timeMs)
    const j = judgeDelta(bestAbs)
    candidate.hit = true
    const playDur =
      candidate.audioDurationMs > 0
        ? candidate.audioDurationMs + 180
        : AUDIO_CONFIG.DEFAULT_TAP_DURATION_MS
    candidate.voiceKey = audioEngine.playNotes(
      candidate.midiNotes,
      candidate.velocity,
      playDur,
      `note_${candidate.id}`
    )

    if (j !== 'MISS' && candidate.durationMs > 0) addHolding(candidate)
    recordJudgment(j, deltaMs)
  } else {
    audioEngine.playNotes(
      [Math.max(21, Math.min(108, getModeColumnFallbackMidi(gameMode.value, lane) + pitchShift.value))],
      0.55,
      280,
      `free_${lane}`
    )
  }
}

function handleLaneRelease(lane: LaneIndex) {
  pressedLanes[lane] = false
  if (isPaused.value || effectiveAuto.value || effectiveNoRelease.value) return

  const nowSongMs = playheadMs - props.settings.audioOffsetMs
  const w = (type: JudgmentType) => JUDGMENT_WINDOWS_MS[type] * windowScale.value
  const holds = activeHoldsByLane[lane]
  if (!holds) return

  // Deleting the current Set entry during iteration is safe and avoids an
  // allocation or a scan of the complete chart.
  for (const note of holds) {
    if (note.autoOnly || note.holdCompleted || !note.holding) continue
    removeHolding(note)
    note.holdCompleted = true

    const endMs = note.timeMs + note.durationMs
    const remaining = endMs - nowSongMs
    if (note.voiceKey) audioEngine.releaseVoice(note.voiceKey)
    if (remaining <= w('200')) {
      recordJudgment(remaining <= w('300') ? 'MAX' : '300', Math.round(-remaining))
    } else if (remaining <= w('MISS') + 90) {
      recordJudgment('100', Math.round(-remaining))
    } else {
      recordJudgment('MISS', null)
    }
    if (finishedEmitted) break
  }
}

function finalizeRemainingNotes() {
  for (const note of runtimeNotes) {
    if (note.autoOnly) continue
    if (!note.hit && !note.missed) {
      note.missed = true
      recordJudgment('MISS', null)
      if (note.durationMs > 0) {
        note.holdCompleted = true
        recordJudgment('MISS', null)
      }
    } else if (note.hit && note.holding && !note.holdCompleted) {
      note.holding = false
      note.holdCompleted = true
      recordJudgment('MISS', null)
    }
  }
  activeHolds.clear()
  for (const holds of activeHoldsByLane) holds.clear()
}

function finishGame(passed = true, aborted = false) {
  if (finishedEmitted) return
  if (!aborted) {
    finalizing = true
    finalizeRemainingNotes()
    finalizing = false
  }
  finishedEmitted = true
  audioEngine.stopAll()
  const activeMods: string[] = []
  if (props.mods.autoPlay) activeMods.push('AutoPlay')
  if (props.mods.noFail) activeMods.push('NoFail')
  if (props.mods.mirror) activeMods.push('Mirror')
  if (props.mods.holdOff) activeMods.push('HoldOff')
  if (props.mods.halfTime) activeMods.push('HalfTime')
  if (props.mods.daycore) activeMods.push('Daycore')
  if (props.mods.noRelease) activeMods.push('NoRelease')
  if (props.mods.hardRock) activeMods.push('HardRock')
  if (props.mods.suddenDeath) activeMods.push('SuddenDeath')
  if (props.mods.perfect) activeMods.push('Perfect')
  if (props.mods.doubleTime) activeMods.push('DoubleTime')
  if (props.mods.nightcore) activeMods.push('Nightcore')
  if (props.mods.fadeIn) activeMods.push('FadeIn')
  if (props.mods.hidden) activeMods.push('Hidden')
  if (props.mods.cover) activeMods.push('Cover')
  if (props.mods.flashlight) activeMods.push('Flashlight')
  if (props.mods.accuracyChallenge) activeMods.push('AccuracyChallenge')
  if (props.mods.cinema) activeMods.push('Cinema')
  if (props.mods.difficultyAdjust) activeMods.push('DifficultyAdjust')

  const runtimeDifficulty: SongDifficulty = {
    ...props.difficulty,
    name: runtimeDifficultyName.value || props.difficulty.name,
    starRating: runtimeStarRating.value || props.difficulty.starRating,
    tapCount: runtimeChart?.tapCount ?? props.difficulty.tapCount,
    holdCount: runtimeChart?.holdCount ?? props.difficulty.holdCount
  }

  emit('finish', {
    song: props.song,
    difficulty: runtimeDifficulty,
    score: score.value,
    accuracy: accuracy.value,
    maxCombo: maxCombo.value,
    grade: calculateGrade(accuracy.value, judgmentCounts.MISS > 0),
    judgments: { ...judgmentCounts },
    mods: activeMods,
    passed: props.mods.noFail ? true : passed
  })
}

function tick(nowPerf: number) {
  if (isPaused.value) {
    rafId = null
    return
  }

  const elapsed = nowPerf - startPerfMs
  playheadMs = elapsed
  // The playhead used for judgment/canvas remains 60fps; only the HUD ref is throttled.
  if (nowPerf - lastHudUpdatePerf >= 100) {
    currentTimeMs.value = elapsed
    lastHudUpdatePerf = nowPerf
  }
  const judgeTime = elapsed - props.settings.audioOffsetMs
  const missWindow = JUDGMENT_WINDOWS_MS.MISS * windowScale.value

  processNoteHeads(judgeTime, missWindow)
  if (finishedEmitted) return
  processActiveHolds(judgeTime)
  if (finishedEmitted) return
  processBackgroundNotes(judgeTime)
  drawNotes(judgeTime)

  if (elapsed >= songDurationMs.value) {
    finishGame()
    return
  }
  rafId = window.requestAnimationFrame(tick)
}

function togglePause() {
  if (isPaused.value) {
    startPerfMs += performance.now() - pausedAtMs
    isPaused.value = false
    lastHudUpdatePerf = -Infinity
    currentTimeMs.value = playheadMs
    void audioEngine.unlock().then(prewarmCurrentChart)
    if (rafId === null) rafId = window.requestAnimationFrame(tick)
  } else {
    pausedAtMs = performance.now()
    isPaused.value = true
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId)
      rafId = null
    }
    audioEngine.stopAll()
    pressedLanes.fill(false)
    resetBackgroundForPause(playheadMs - props.settings.audioOffsetMs)
  }
}

function retry() {
  initRun()
  resizeNotesCanvas()
  void audioEngine.unlock().then(prewarmCurrentChart)
  if (rafId === null) rafId = window.requestAnimationFrame(tick)
}

function onKeyDown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.preventDefault()
    togglePause()
    return
  }
  if (e.repeat) return
  const key = e.key === ' ' ? 'space' : e.key.toLowerCase()
  const lane = keyToLane.value.get(key)
  if (lane !== undefined) {
    e.preventDefault()
    handleLanePress(lane)
  }
}

function onKeyUp(e: KeyboardEvent) {
  const key = e.key === ' ' ? 'space' : e.key.toLowerCase()
  const lane = keyToLane.value.get(key)
  if (lane !== undefined) {
    e.preventDefault()
    handleLaneRelease(lane)
  }
}

onMounted(() => {
  initRun()
  resizeNotesCanvas()
  if (typeof ResizeObserver !== 'undefined' && notesCanvas.value) {
    notesResizeObserver = new ResizeObserver(() => resizeNotesCanvas())
    notesResizeObserver.observe(notesCanvas.value)
  }
  window.addEventListener('resize', resizeNotesCanvas)
  void audioEngine.unlock().then(prewarmCurrentChart)
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  rafId = window.requestAnimationFrame(tick)
})

onUnmounted(() => {
  if (rafId !== null) window.cancelAnimationFrame(rafId)
  notesResizeObserver?.disconnect()
  notesResizeObserver = null
  window.removeEventListener('resize', resizeNotesCanvas)
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('keyup', onKeyUp)
  for (let lane = 0; lane < 12; lane++) clearAutoFlash(lane)
  activeHolds.clear()
  for (const holds of activeHoldsByLane) holds.clear()
  notesContext = null
  audioEngine.stopAll()
})

</script>

<template>
  <div class="gameplay-root" :class="{ cinema: mods.cinema }">
    <div class="gp-bg" :style="{ backgroundImage: `url(${song.coverSvgDataUrl})` }" />
    <div class="gp-dim" />

    <header class="gp-hud">
      <div class="hud-left">
        <button class="hud-btn" @click="togglePause" title="暂停 (ESC)">
          <Pause :size="16" />
        </button>
        <div>
          <div class="hud-title">{{ song.title }}</div>
          <div class="hud-sub">
            <span class="mode-badge">{{ gameMode }}</span>
            {{ runtimeDifficultyName || difficulty.name }} · 下落用时 <strong>{{ settings.approachTimeMs }}ms</strong>
            <span v-if="effectiveAuto" class="auto-pill">AUTOPLAY</span>
          </div>
        </div>
      </div>

      <div class="hud-center">
        <div class="progress-track">
          <div class="progress-fill" :style="{ width: `${progressPercent}%` }" />
        </div>
        <div class="time-readout">
          {{ formatDurationMs(currentTimeMs) }} / {{ formatDurationMs(songDurationMs) }}
        </div>
      </div>

      <div class="hud-right">
        <div v-if="!mods.accuracyChallenge" class="score-box">{{ score.toString().padStart(7, '0') }}</div>
        <div class="acc-box">{{ accuracy.toFixed(2) }}%</div>
      </div>
    </header>

    <div class="stage-wrap">
      <div class="highway-frame">
        <!-- Falling Note Highway (Aligned 1:1 to Piano Keys) -->
        <div class="lanes-area">
          <div
            v-for="item in keyboardLayout"
            :key="item.lane"
            class="lane-col"
            :class="{
              black: item.isBlack,
              pressed: pressedLanes[item.lane]
            }"
            :style="{ left: `${item.laneLeftPct}%`, width: `${item.laneWidthPct}%` }"
          >
            <div class="lane-beam" v-if="pressedLanes[item.lane]" />
          </div>

          <div class="notes-layer">
            <canvas ref="notesCanvas" class="notes-canvas" aria-hidden="true" />
          </div>

          <div v-if="mods.cover" class="cover-overlay" />

          <div class="center-feedback" v-if="combo > 0 || lastJudgment">
            <div v-if="combo > 0" class="combo-num">{{ combo }}</div>
            <div
              v-if="lastJudgment"
              :key="lastJudgment.seq"
              class="judgment-word"
              :style="{ color: JUDGMENT_COLORS[lastJudgment.type] }"
            >
              {{ lastJudgment.type }}
              <span v-if="lastJudgment.deltaMs !== null" class="delta-ms">
                {{ lastJudgment.deltaMs >= 0 ? `+${lastJudgment.deltaMs}` : lastJudgment.deltaMs }}ms
              </span>
            </div>
          </div>
        </div>

        <!-- Piano Fallboard Felt & Strike Judgment Rail -->
        <div class="piano-rail" />

        <!-- Keyboard: 12K realistic piano, 7K all-white, 4K-M / 4K-S wide flat keys -->
        <div class="piano-keyboard" :class="`kb-${modeConfig.layoutStyle}`">
          <button
            v-for="wk in whiteKeyItems"
            :key="wk.lane"
            class="piano-white-key"
            :class="{ pressed: pressedLanes[wk.lane], auto: autoFlashLanes[wk.lane] }"
            :style="{ left: `${wk.keyLeftPct}%`, width: `${wk.keyWidthPct}%` }"
            @pointerdown.prevent="handleLanePress(wk.lane)"
            @pointerup.prevent="handleLaneRelease(wk.lane)"
            @pointerleave="pressedLanes[wk.lane] && handleLaneRelease(wk.lane)"
          >
            <span class="wk-pitch">{{ wk.pitchClass }}</span>
            <span v-if="settings.showKeyLabels" class="wk-keycap">
              {{ formatKeyLabel(keyBindings[wk.lane]) }}
            </span>
          </button>

          <button
            v-for="bk in blackKeyItems"
            :key="bk.lane"
            class="piano-black-key"
            :class="{ pressed: pressedLanes[bk.lane], auto: autoFlashLanes[bk.lane] }"
            :style="{ left: `${bk.keyLeftPct}%`, width: `${bk.keyWidthPct}%` }"
            @pointerdown.prevent="handleLanePress(bk.lane)"
            @pointerup.prevent="handleLaneRelease(bk.lane)"
            @pointerleave="pressedLanes[bk.lane] && handleLaneRelease(bk.lane)"
          >
            <span class="bk-lip" />
            <span class="bk-pitch">{{ bk.pitchClass }}</span>
            <span v-if="settings.showKeyLabels" class="bk-keycap">
              {{ formatKeyLabel(keyBindings[bk.lane]) }}
            </span>
          </button>
        </div>
      </div>
    </div>

    <div v-if="isPaused" class="pause-overlay">
      <div class="pause-card">
        <h2>已暂停</h2>
        <p>{{ song.title }} — {{ runtimeDifficultyName || difficulty.name }}</p>
        <div class="pause-actions">
          <button class="p-btn primary" @click="togglePause"><Play :size="16" /> 继续演奏</button>
          <button class="p-btn" @click="retry"><RotateCcw :size="16" /> 重新开始</button>
          <button class="p-btn danger" @click="emit('exit')"><ArrowLeft :size="16" /> 返回选歌</button>
        </div>
        <div class="pause-volume">
          <Volume2 :size="15" />
          <span>音量 {{ Math.round(settings.masterVolume * 100) }}%</span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.gameplay-root {
  position: relative;
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: #05070e;
}
.gp-bg {
  position: absolute;
  inset: 0;
  background-size: cover;
  background-position: center;
  opacity: 0.28;
  filter: blur(10px);
}
.gp-dim {
  position: absolute;
  inset: 0;
  background: radial-gradient(circle at 50% 45%, rgba(8, 12, 22, 0.55), rgba(4, 6, 12, 0.94));
}
.gp-hud {
  position: relative;
  z-index: 10;
  height: 54px;
  padding: 0 22px;
  display: grid;
  grid-template-columns: 1fr 280px 1fr;
  align-items: center;
  background: rgba(8, 12, 20, 0.88);
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);
}
.hud-left { display: flex; align-items: center; gap: 12px; }
.hud-btn {
  width: 34px; height: 34px; border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.08); color: #fff;
  display: flex; align-items: center; justify-content: center; cursor: pointer;
}
.hud-title { font-size: 15px; font-weight: 800; }
.hud-sub { font-size: 12px; color: var(--text-muted); display: flex; align-items: center; gap: 8px; }
.hud-sub strong { color: #f472b6; }
.auto-pill {
  background: #38bdf8; color: #090d16; padding: 1px 6px; border-radius: 4px;
  font-size: 10px; font-weight: 900;
}
.hud-center { display: flex; flex-direction: column; align-items: center; gap: 5px; }
.progress-track {
  width: 100%; height: 6px; border-radius: 999px; background: rgba(255, 255, 255, 0.14); overflow: hidden;
}
.progress-fill { height: 100%; background: linear-gradient(90deg, #38bdf8, #fb923c); }
.time-readout { font-size: 11px; color: #cbd5e1; font-variant-numeric: tabular-nums; }
.hud-right { display: flex; align-items: baseline; justify-content: flex-end; gap: 16px; }
.score-box { font-size: 28px; font-weight: 900; font-variant-numeric: tabular-nums; letter-spacing: 1px; }
.acc-box { font-size: 16px; font-weight: 700; color: #a3e635; font-variant-numeric: tabular-nums; }

.stage-wrap {
  position: relative;
  z-index: 5;
  flex: 1;
  min-height: 0;
  display: flex;
  justify-content: center;
  padding: 0 14px 10px;
}
.highway-frame {
  width: min(820px, 100%);
  height: 100%;
  display: flex;
  flex-direction: column;
  background: linear-gradient(180deg, #03060d 0%, #071022 100%);
  border-left: 3px solid #1e293b;
  border-right: 3px solid #1e293b;
  border-bottom: 4px solid #090d16;
  border-radius: 0 0 10px 10px;
  box-shadow: 0 0 60px rgba(0, 0, 0, 0.9);
  overflow: hidden;
}
.lanes-area {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow: hidden;
}
.lane-col {
  position: absolute;
  top: 0;
  bottom: 0;
  border-right: 1px solid rgba(148, 163, 184, 0.14);
  background: rgba(15, 23, 42, 0.18);
}
.lane-col.black {
  background: rgba(2, 6, 15, 0.62);
}
.lane-col.pressed {
  background: linear-gradient(180deg, rgba(56, 189, 248, 0.04) 0%, rgba(56, 189, 248, 0.24) 100%);
}
.lane-col.black.pressed {
  background: linear-gradient(180deg, rgba(251, 146, 60, 0.04) 0%, rgba(251, 146, 60, 0.26) 100%);
}
.lane-beam {
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, transparent 30%, rgba(255, 255, 255, 0.18) 100%);
  pointer-events: none;
}

.notes-layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.notes-canvas {
  display: block;
  width: 100%;
  height: 100%;
}
.cover-overlay {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 42%;
  background: linear-gradient(180deg, transparent 0%, rgba(2, 6, 15, 0.94) 48%, #02060f 100%);
  pointer-events: none;
  z-index: 6;
}
.gameplay-root.cinema .gp-hud,
.gameplay-root.cinema .notes-layer,
.gameplay-root.cinema .center-feedback {
  display: none;
}
.gameplay-root.cinema .stage-wrap {
  padding-top: 12px;
}
.note-head {
  position: absolute;
  height: 24px;
  transform: translateY(-50%);
  padding: 0 3px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.note-head::before {
  content: '';
  position: absolute;
  inset: 1px 3px;
  border-radius: 5px;
  background: linear-gradient(180deg, #bae6fd 0%, #38bdf8 45%, #0284c7 100%);
  border: 1px solid rgba(255, 255, 255, 0.85);
  box-shadow: 0 2px 12px rgba(56, 189, 248, 0.65), inset 0 2px 2px rgba(255, 255, 255, 0.6);
}
.note-head.black::before {
  background: linear-gradient(180deg, #fed7aa 0%, #fb923c 45%, #ea580c 100%);
  border-color: rgba(255, 237, 213, 0.9);
  box-shadow: 0 2px 12px rgba(251, 146, 60, 0.7), inset 0 2px 2px rgba(255, 255, 255, 0.55);
}
.note-head.holding::before {
  box-shadow: 0 0 18px #fde047;
  border-color: #fde047;
}
.note-pitch {
  position: relative;
  z-index: 2;
  font-size: 10px;
  font-weight: 900;
  color: #082f49;
  text-shadow: 0 1px 0 rgba(255, 255, 255, 0.5);
}
.note-head.black .note-pitch {
  color: #431407;
}

.hold-body {
  position: absolute;
  padding: 0 8px;
}
.hold-body::before {
  content: '';
  display: block;
  width: 100%;
  height: 100%;
  border-radius: 4px;
  background: linear-gradient(180deg, rgba(56, 189, 248, 0.35), rgba(14, 165, 233, 0.82));
  border-left: 1px solid rgba(255, 255, 255, 0.45);
  border-right: 1px solid rgba(255, 255, 255, 0.45);
}
.hold-body.black::before {
  background: linear-gradient(180deg, rgba(251, 146, 60, 0.35), rgba(234, 88, 12, 0.85));
}
.hold-body.holding::before {
  filter: brightness(1.28);
}

.center-feedback {
  position: absolute;
  left: 50%;
  top: 38%;
  transform: translate(-50%, -50%);
  text-align: center;
  pointer-events: none;
  z-index: 8;
}
.combo-num {
  font-size: 54px;
  font-weight: 900;
  line-height: 1;
  color: rgba(255, 255, 255, 0.92);
  text-shadow: 0 4px 20px rgba(0, 0, 0, 0.85);
}
.judgment-word {
  margin-top: 6px;
  font-size: 24px;
  font-weight: 900;
  letter-spacing: 1px;
  text-shadow: 0 2px 14px rgba(0, 0, 0, 0.9);
}
.delta-ms {
  display: block;
  font-size: 11px;
  color: #cbd5e1;
  font-weight: 600;
}

/* Piano Fallboard Strike Rail */
.piano-rail {
  height: 10px;
  background: linear-gradient(180deg, #475569 0%, #0f172a 45%, #7f1d1d 85%, #090d16 100%);
  border-top: 1px solid rgba(255, 255, 255, 0.4);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.85);
  position: relative;
  z-index: 5;
}

/* Realistic 3D Piano Keyboard */
.piano-keyboard {
  position: relative;
  height: 168px;
  background: #0b0e14;
  user-select: none;
}

.piano-white-key {
  position: absolute;
  top: 0;
  bottom: 0;
  z-index: 1;
  border: 1px solid #94a3b8;
  border-top: none;
  border-radius: 0 0 7px 7px;
  background: linear-gradient(180deg, #cbd5e1 0%, #f8fafc 8%, #ffffff 86%, #cbd5e1 96%, #94a3b8 100%);
  box-shadow: inset 0 6px 10px rgba(15, 23, 42, 0.16), inset 0 -4px 0 rgba(100, 116, 139, 0.45);
  color: #1e293b;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  padding-bottom: 10px;
  gap: 2px;
  cursor: pointer;
  transition: transform 0.04s ease, filter 0.06s ease;
}

.piano-white-key.pressed {
  transform: translateY(3px);
  background: linear-gradient(180deg, #bae6fd 0%, #e0f2fe 20%, #7dd3fc 90%, #38bdf8 100%);
  box-shadow: inset 0 8px 16px rgba(2, 132, 199, 0.35), 0 0 18px rgba(56, 189, 248, 0.65);
  color: #082f49;
}

.piano-white-key.auto,
.piano-keyboard.kb-white7 .piano-white-key.auto,
.piano-keyboard.kb-flat4 .piano-white-key.auto {
  background: linear-gradient(180deg, #bbf7d0 0%, #dcfce7 20%, #86efac 88%, #22c55e 100%);
  box-shadow: inset 0 8px 16px rgba(22, 163, 74, 0.35), 0 0 20px rgba(74, 222, 128, 0.85);
  color: #052e16;
}

.wk-pitch {
  font-size: 12px;
  font-weight: 800;
  opacity: 0.72;
}

.wk-keycap {
  font-size: 16px;
  font-weight: 900;
  padding: 1px 8px;
  border-radius: 4px;
  background: rgba(15, 23, 42, 0.08);
}

.mode-badge {
  display: inline-block;
  margin-right: 6px;
  padding: 1px 7px;
  border-radius: 5px;
  font-size: 10px;
  font-weight: 900;
  letter-spacing: 0.5px;
  color: #0b1020;
  background: linear-gradient(135deg, #7dd3fc, #a5b4fc);
  vertical-align: 1px;
}

/* 7K: all-white keyboard with a warmer tint */
.piano-keyboard.kb-white7 {
  background: #0b0e14;
}
.piano-keyboard.kb-white7 .piano-white-key {
  border-radius: 0 0 9px 9px;
  background: linear-gradient(180deg, #dbeafe 0%, #f8fafc 10%, #ffffff 84%, #e2e8f0 96%, #cbd5e1 100%);
  box-shadow: inset 0 6px 10px rgba(15, 23, 42, 0.14), inset 0 -5px 0 rgba(148, 163, 184, 0.5);
}
.piano-keyboard.kb-white7 .piano-white-key.pressed {
  background: linear-gradient(180deg, #bbf7d0 0%, #dcfce7 20%, #86efac 90%, #4ade80 100%);
  box-shadow: inset 0 8px 16px rgba(22, 163, 74, 0.32), 0 0 18px rgba(74, 222, 128, 0.6);
}

/* 4K-M / 4K-S: four wide flat keys with a violet accent */
.piano-keyboard.kb-flat4 .piano-white-key {
  border-radius: 0 0 12px 12px;
  background: linear-gradient(180deg, #ede9fe 0%, #faf5ff 10%, #ffffff 84%, #ede9fe 96%, #ddd6fe 100%);
  box-shadow: inset 0 6px 12px rgba(76, 29, 149, 0.14), inset 0 -6px 0 rgba(167, 139, 250, 0.55);
}
.piano-keyboard.kb-flat4 .piano-white-key.pressed {
  background: linear-gradient(180deg, #ddd6fe 0%, #f3e8ff 20%, #c084fc 90%, #a855f7 100%);
  box-shadow: inset 0 10px 18px rgba(126, 34, 206, 0.34), 0 0 20px rgba(192, 132, 252, 0.65);
}
.piano-keyboard.kb-flat4 .wk-pitch {
  font-size: 16px;
}
.piano-keyboard.kb-flat4 .wk-keycap {
  font-size: 20px;
  padding: 2px 12px;
}

.piano-black-key {
  position: absolute;
  top: 0;
  height: 62%;
  z-index: 3;
  border: 1px solid #09090b;
  border-top: none;
  border-radius: 0 0 6px 6px;
  background: linear-gradient(180deg, #18181b 0%, #27272a 18%, #09090b 82%, #1f2937 100%);
  box-shadow:
    0 6px 10px rgba(0, 0, 0, 0.62),
    inset 2px 0 2px rgba(255, 255, 255, 0.14),
    inset -2px 0 2px rgba(255, 255, 255, 0.1),
    inset 0 -9px 6px rgba(255, 255, 255, 0.14);
  color: #e2e8f0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  padding-bottom: 10px;
  gap: 1px;
  cursor: pointer;
  overflow: hidden;
  transition: transform 0.04s ease, box-shadow 0.06s ease;
}

.bk-lip {
  position: absolute;
  left: 4px;
  right: 4px;
  bottom: 3px;
  height: 8px;
  border-radius: 2px;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.22), rgba(0, 0, 0, 0.45));
  pointer-events: none;
}

.piano-black-key.pressed {
  transform: translateY(3px);
  background: linear-gradient(180deg, #9a3412 0%, #ea580c 25%, #fb923c 88%, #fed7aa 100%);
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.55), 0 0 18px rgba(251, 146, 60, 0.85);
  color: #fff;
}

.piano-black-key.auto {
  background: linear-gradient(180deg, #14532d 0%, #16a34a 25%, #4ade80 88%, #bbf7d0 100%);
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.55), 0 0 20px rgba(74, 222, 128, 0.9);
  color: #052e16;
}

.bk-pitch {
  position: relative;
  z-index: 1;
  font-size: 10px;
  font-weight: 700;
  opacity: 0.78;
}

.bk-keycap {
  position: relative;
  z-index: 1;
  font-size: 13px;
  font-weight: 900;
}

.pause-overlay {
  position: fixed;
  inset: 0;
  z-index: 40;
  background: rgba(5, 8, 16, 0.82);
  backdrop-filter: blur(8px);
  display: flex;
  align-items: center;
  justify-content: center;
}
.pause-card {
  width: min(380px, 90%);
  background: #111827;
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 16px;
  padding: 24px;
  text-align: center;
}
.pause-card h2 { margin: 0 0 6px; }
.pause-card p { margin: 0 0 18px; font-size: 13px; color: var(--text-muted); }
.pause-actions { display: flex; flex-direction: column; gap: 10px; }
.p-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 8px;
  height: 42px; border-radius: 10px; border: 1px solid rgba(255, 255, 255, 0.15);
  background: rgba(255, 255, 255, 0.08); color: #fff; font-size: 14px; font-weight: 700; cursor: pointer;
}
.p-btn.primary { background: linear-gradient(135deg, #38bdf8, #0284c7); border-color: #7dd3fc; }
.p-btn.danger { background: rgba(244, 63, 94, 0.18); border-color: rgba(244, 63, 94, 0.45); color: #fda4af; }
.pause-volume {
  margin-top: 16px; display: flex; align-items: center; justify-content: center; gap: 6px;
  font-size: 12px; color: var(--text-muted);
}
</style>
