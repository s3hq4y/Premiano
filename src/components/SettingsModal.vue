<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { RotateCcw, Volume2, X, Keyboard, Gauge, Trash2 } from 'lucide-vue-next'
import { GAME_MODE_CONFIG, SCROLL_CONFIG } from '@/config/gameConfig'
import { audioEngine } from '@/engine/audioEngine'
import type { GameMode, GameSettings, LaneIndex } from '@/types/game'
import {
  approachMsToSpeedRating,
  formatKeyLabel,
  getModeColumnFallbackMidi,
  getModeColumnPitchClass,
  getModeKeyboardLayout
} from '@/utils/musicTheory'

const props = defineProps<{
  settings: GameSettings
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'update:settings', next: GameSettings): void
  (e: 'clearData'): void
}>()

const confirmClear = ref(false)

function requestClearData() {
  if (!confirmClear.value) {
    confirmClear.value = true
    return
  }
  confirmClear.value = false
  emit('clearData')
}

const listeningLane = ref<LaneIndex | null>(null)
const conflictMessage = ref<string>('')

const gameMode = computed<GameMode>(() => props.settings.gameMode)
const modeLayout = computed(() => getModeKeyboardLayout(gameMode.value, false))
const whiteLanes = computed(() => modeLayout.value.filter((l) => !l.isBlack))
const blackLanesWithOffset = computed(() => {
  // Position black keys over the gaps between adjacent white keys.
  const offsetMap: Record<number, number> = {
    1: 1,
    3: 2,
    6: 4,
    8: 5,
    10: 6
  }
  return modeLayout.value
    .filter((l) => l.isBlack)
    .map((lane) => ({
      ...lane,
      leftPercent: (offsetMap[lane.lane] / 7) * 100
    }))
})
const modeColumnCount = computed(() => modeLayout.value.length)
const effectiveBindings = computed(() => {
  const bindings = props.settings.keyBindings
  return bindings.length === modeColumnCount.value
    ? bindings
    : [...GAME_MODE_CONFIG[gameMode.value].defaultKeys]
})

const speedRating = computed(() => approachMsToSpeedRating(props.settings.approachTimeMs))
const scrollPxPerSec = computed(() =>
  Math.round((SCROLL_CONFIG.REFERENCE_DISTANCE_PX / props.settings.approachTimeMs) * 1000)
)

const speedPresets = [
  { label: '慢速', ms: 1100 },
  { label: '舒适', ms: 850 },
  { label: '标准', ms: 750 },
  { label: '进阶', ms: 550 },
  { label: '高速', ms: 380 }
]

function updateField<K extends keyof GameSettings>(key: K, value: GameSettings[K]) {
  emit('update:settings', {
    ...props.settings,
    keyBindings: [...props.settings.keyBindings],
    [key]: value
  })
}

function startListening(lane: LaneIndex) {
  listeningLane.value = lane
  conflictMessage.value = ''
  void audioEngine.unlock().then(() => {
    audioEngine.playNotes([getModeColumnFallbackMidi(gameMode.value, lane)], 0.75, 360)
  })
}

function handleKeyDown(e: KeyboardEvent) {
  if (listeningLane.value === null) {
    if (e.key === 'Escape') {
      emit('close')
    }
    return
  }
  e.preventDefault()
  e.stopPropagation()

  if (e.key === 'Escape') {
    listeningLane.value = null
    return
  }

  const normalized = e.key === ' ' ? 'space' : e.key.toLowerCase()
  if (['shift', 'control', 'alt', 'meta', 'capslock'].includes(normalized)) {
    return
  }

  const nextBindings = [...props.settings.keyBindings]
  const existingIdx = nextBindings.findIndex((k, idx) => k === normalized && idx !== listeningLane.value)
  if (existingIdx !== -1) {
    // Swap keys cleanly so no duplicate bindings remain
    const oldKey = nextBindings[listeningLane.value]
    nextBindings[existingIdx] = oldKey
    conflictMessage.value = `按键 ${formatKeyLabel(normalized)} 原先绑定于 ${getModeColumnPitchClass(gameMode.value, existingIdx)}，已自动互换键位。`
  } else {
    conflictMessage.value = ''
  }

  nextBindings[listeningLane.value] = normalized
  updateField('keyBindings', nextBindings)
  listeningLane.value = null
}

function resetKeyBindings() {
  listeningLane.value = null
  conflictMessage.value = `已恢复默认 ${gameMode.value} 键位。`
  updateField('keyBindings', [...GAME_MODE_CONFIG[gameMode.value].defaultKeys])
}

onMounted(() => {
  window.addEventListener('keydown', handleKeyDown, true)
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeyDown, true)
})
</script>

<template>
  <div class="fixed-backdrop" @click.self="emit('close')">
    <div class="settings-modal">
      <header class="modal-header">
        <div class="title-group">
          <Keyboard :size="20" class="accent-icon" />
          <div>
            <h2>游戏与 {{ gameMode }} 键位设置</h2>
            <p>自定义键位映射、下落滚动速度及音频参数</p>
          </div>
        </div>
        <button class="close-btn" @click="emit('close')" title="关闭 (ESC)">
          <X :size="18" />
        </button>
      </header>

      <div class="modal-body">
        <!-- 12K Piano Keybinding Section -->
        <section class="section-card">
          <div class="section-head">
            <div>
              <h3>{{ gameMode }} 键位映射</h3>
              <p class="hint">
                点击任意琴键后按下键盘按键即可修改；当前模式默认键位 <code>{{ GAME_MODE_CONFIG[gameMode].defaultKeys.join(' ') }}</code>
              </p>
            </div>
            <button class="reset-btn" @click="resetKeyBindings">
              <RotateCcw :size="14" />
              恢复默认键位
            </button>
          </div>

          <div class="piano-editor">
            <div class="white-keys-row">
              <button
                v-for="lane in whiteLanes"
                :key="lane.lane"
                class="piano-white-key"
                :class="{ listening: listeningLane === lane.lane }"
                @click="startListening(lane.lane)"
              >
                <span class="pitch-tag">{{ lane.pitchClass }}</span>
                <span class="key-cap">
                  {{ listeningLane === lane.lane ? '请按键...' : formatKeyLabel(effectiveBindings[lane.lane]) }}
                </span>
              </button>
            </div>

            <div class="black-keys-layer">
              <button
                v-for="lane in blackLanesWithOffset"
                :key="lane.lane"
                class="piano-black-key"
                :class="{ listening: listeningLane === lane.lane }"
                :style="{ left: `${lane.leftPercent}%` }"
                @click="startListening(lane.lane)"
              >
                <span class="pitch-tag">{{ lane.pitchClass }}</span>
                <span class="key-cap">
                  {{ listeningLane === lane.lane ? '...' : formatKeyLabel(effectiveBindings[lane.lane]) }}
                </span>
              </button>
            </div>
          </div>

          <p v-if="conflictMessage" class="conflict-tip">{{ conflictMessage }}</p>
        </section>

        <!-- Scroll Speed Section -->
        <section class="section-card">
          <div class="section-head">
            <div class="title-inline">
              <Gauge :size="18" class="accent-icon" />
              <div>
                <h3>音符滚动速度与下落用时</h3>
                <p class="hint">数值越小音符下落越快；实时显示音符从顶部出现到抵达判定线的用时</p>
              </div>
            </div>
            <div class="speed-badge-group">
              <span class="speed-pill">滚动速度 {{ speedRating }}</span>
              <span class="time-pill">下落用时 {{ settings.approachTimeMs }} ms</span>
            </div>
          </div>

          <div class="slider-row">
            <span class="range-edge">极快 ({{ SCROLL_CONFIG.MIN_APPROACH_MS }}ms)</span>
            <input
              type="range"
              :min="SCROLL_CONFIG.MIN_APPROACH_MS"
              :max="SCROLL_CONFIG.MAX_APPROACH_MS"
              :step="SCROLL_CONFIG.STEP_MS"
              :value="settings.approachTimeMs"
              @input="updateField('approachTimeMs', Number(($event.target as HTMLInputElement).value))"
            />
            <span class="range-edge">慢速 ({{ SCROLL_CONFIG.MAX_APPROACH_MS }}ms)</span>
          </div>

          <div class="preset-row">
            <button
              v-for="preset in speedPresets"
              :key="preset.ms"
              class="preset-btn"
              :class="{ active: settings.approachTimeMs === preset.ms }"
              @click="updateField('approachTimeMs', preset.ms)"
            >
              {{ preset.label }} · {{ preset.ms }}ms
            </button>
            <span class="px-rate">参考流速约 {{ scrollPxPerSec }} px/s</span>
          </div>
        </section>

        <!-- Audio & Visual Section -->
        <section class="section-card two-col">
          <div class="control-block">
            <div class="label-row">
              <span class="icon-label"><Volume2 :size="15" /> 主音量</span>
              <strong>{{ Math.round(settings.masterVolume * 100) }}%</strong>
            </div>
            <input
              type="range"
              min="0"
              max="1"
              step="0.02"
              :value="settings.masterVolume"
              @input="updateField('masterVolume', Number(($event.target as HTMLInputElement).value))"
            />
          </div>

          <div class="control-block">
            <div class="label-row">
              <span>音频延迟校准 (Offset)</span>
              <strong>{{ settings.audioOffsetMs >= 0 ? `+${settings.audioOffsetMs}` : settings.audioOffsetMs }} ms</strong>
            </div>
            <input
              type="range"
              min="-200"
              max="200"
              step="5"
              :value="settings.audioOffsetMs"
              @input="updateField('audioOffsetMs', Number(($event.target as HTMLInputElement).value))"
            />
          </div>

          <label class="toggle-item">
            <input
              type="checkbox"
              :checked="settings.showKeyLabels"
              @change="updateField('showKeyLabels', ($event.target as HTMLInputElement).checked)"
            />
            <span>游玩时在钢琴底部显示键位提示</span>
          </label>

          <label class="toggle-item">
            <input
              type="checkbox"
              :checked="settings.showNotePitchTag"
              @change="updateField('showNotePitchTag', ($event.target as HTMLInputElement).checked)"
            />
            <span>在音符上标注原始 MIDI 音高 (如 C4 / D#5)</span>
          </label>
        </section>

        <!-- Data Management Section -->
        <section class="section-card danger-zone">
          <div class="section-head">
            <div>
              <h3>数据管理</h3>
              <p class="hint">清空本地全部数据：键位与速度设置、导入的 MIDI 曲目、排行榜成绩与游玩次数。此操作不可恢复。</p>
            </div>
            <button class="clear-btn" :class="{ confirming: confirmClear }" @click="requestClearData">
              <Trash2 :size="14" />
              {{ confirmClear ? '再次点击确认清空' : '清空全部数据' }}
            </button>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.fixed-backdrop {
  position: fixed;
  inset: 0;
  z-index: 60;
  background: rgba(4, 7, 15, 0.78);
  backdrop-filter: blur(10px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}

.settings-modal {
  width: min(860px, 100%);
  max-height: 90vh;
  background: linear-gradient(155deg, rgba(20, 26, 40, 0.98), rgba(11, 15, 25, 0.98));
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 16px;
  box-shadow: 0 28px 70px rgba(0, 0, 0, 0.75);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 18px 24px;
  border-bottom: 1px solid var(--border-subtle);
  background: rgba(255, 255, 255, 0.03);
}

.title-group,
.title-inline {
  display: flex;
  align-items: center;
  gap: 12px;
}

.modal-header h2 {
  margin: 0;
  font-size: 18px;
  font-weight: 700;
}

.modal-header p {
  margin: 2px 0 0;
  font-size: 12px;
  color: var(--text-muted);
}

.accent-icon {
  color: var(--accent-pink);
  flex-shrink: 0;
}

.close-btn {
  width: 34px;
  height: 34px;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.06);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.close-btn:hover {
  background: rgba(255, 102, 170, 0.25);
  border-color: var(--accent-pink);
}

.modal-body {
  padding: 18px 24px 24px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.section-card {
  background: rgba(255, 255, 255, 0.035);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 12px;
  padding: 16px;
}

.section-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}

.section-head h3 {
  margin: 0;
  font-size: 15px;
}

.hint {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--text-muted);
}

.hint code {
  background: rgba(56, 189, 248, 0.16);
  color: #7dd3fc;
  padding: 1px 6px;
  border-radius: 4px;
}

.reset-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 12px;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.07);
  color: #e2e8f0;
  font-size: 12px;
  cursor: pointer;
  white-space: nowrap;
}

.reset-btn:hover {
  border-color: var(--accent-cyan);
  color: #fff;
}

.piano-editor {
  position: relative;
  height: 156px;
  background: #090d16;
  border-radius: 10px;
  padding: 8px;
  border: 1px solid rgba(255, 255, 255, 0.12);
}

.white-keys-row {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 6px;
  height: 100%;
}

.piano-white-key {
  position: relative;
  background: linear-gradient(180deg, #f8fafc 0%, #dbe4f0 100%);
  color: #0f172a;
  border: 1px solid rgba(15, 23, 42, 0.25);
  border-radius: 0 0 8px 8px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  padding-bottom: 12px;
  gap: 4px;
  cursor: pointer;
  transition: transform 0.1s, box-shadow 0.15s;
}

.piano-white-key:hover {
  background: linear-gradient(180deg, #ffffff 0%, #bae6fd 100%);
}

.piano-white-key.listening {
  background: linear-gradient(180deg, #fde047 0%, #f59e0b 100%);
  box-shadow: 0 0 0 2px #fff, 0 0 18px rgba(250, 204, 21, 0.65);
}

.black-keys-layer {
  position: absolute;
  top: 8px;
  left: 8px;
  right: 8px;
  height: 86px;
  pointer-events: none;
}

.piano-black-key {
  pointer-events: auto;
  position: absolute;
  transform: translateX(-50%);
  width: 9.2%;
  height: 100%;
  background: linear-gradient(180deg, #1e293b 0%, #090d16 100%);
  color: #f8fafc;
  border: 1px solid rgba(255, 255, 255, 0.25);
  border-top: none;
  border-radius: 0 0 7px 7px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  padding-bottom: 9px;
  gap: 2px;
  cursor: pointer;
  box-shadow: 0 6px 14px rgba(0, 0, 0, 0.65);
}

.piano-black-key:hover {
  border-color: var(--accent-pink);
  background: linear-gradient(180deg, #3b1d4a 0%, #111827 100%);
}

.piano-black-key.listening {
  background: linear-gradient(180deg, #ec4899 0%, #be185d 100%);
  box-shadow: 0 0 18px rgba(236, 72, 153, 0.75);
}

.pitch-tag {
  font-size: 11px;
  opacity: 0.72;
  font-weight: 600;
}

.key-cap {
  font-size: 14px;
  font-weight: 800;
}

.conflict-tip {
  margin: 10px 0 0;
  font-size: 12px;
  color: #38bdf8;
}

.speed-badge-group {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.speed-pill,
.time-pill {
  padding: 5px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
}

.speed-pill {
  background: rgba(56, 189, 248, 0.16);
  color: #7dd3fc;
  border: 1px solid rgba(56, 189, 248, 0.35);
}

.time-pill {
  background: rgba(255, 102, 170, 0.18);
  color: #f9a8d4;
  border: 1px solid rgba(255, 102, 170, 0.4);
}

.slider-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.slider-row input[type='range'],
.control-block input[type='range'] {
  flex: 1;
  accent-color: var(--accent-pink);
  cursor: pointer;
}

.range-edge {
  font-size: 11px;
  color: var(--text-muted);
  white-space: nowrap;
}

.preset-row {
  margin-top: 12px;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.preset-btn {
  padding: 5px 11px;
  border-radius: 7px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.05);
  color: #cbd5e1;
  font-size: 12px;
  cursor: pointer;
}

.preset-btn.active {
  background: rgba(255, 102, 170, 0.25);
  border-color: var(--accent-pink);
  color: #fff;
  font-weight: 700;
}

.px-rate {
  margin-left: auto;
  font-size: 12px;
  color: var(--text-muted);
}

.two-col {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px 20px;
}

.control-block {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.label-row {
  display: flex;
  justify-content: space-between;
  font-size: 13px;
}

.icon-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.toggle-item {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: #e2e8f0;
  cursor: pointer;
}

.toggle-item input {
  accent-color: var(--accent-pink);
  width: 15px;
  height: 15px;
}

.danger-zone {
  border-color: rgba(244, 63, 94, 0.35);
}

.clear-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 14px;
  border-radius: 8px;
  border: 1px solid rgba(244, 63, 94, 0.5);
  background: rgba(244, 63, 94, 0.15);
  color: #fda4af;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
}

.clear-btn:hover {
  background: rgba(244, 63, 94, 0.3);
  color: #fff;
}

.clear-btn.confirming {
  background: #f43f5e;
  border-color: #fda4af;
  color: #fff;
}

</style>
