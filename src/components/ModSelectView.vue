<script setup lang="ts">
import type { Component } from 'vue'
import { computed, ref, watch } from 'vue'
import {
  ArrowLeft,
  Check,
  Shield,
  Timer,
  Moon,
  Lock,
  Flame,
  Skull,
  Sparkles,
  Zap,
  Rocket,
  Waves,
  Eye,
  Layers,
  Sun,
  Target,
  Play,
  Disc3,
  FlipHorizontal,
  SlidersHorizontal,
  Minus,
  RefreshCw
} from 'lucide-vue-next'
import AppRangeSlider from '@/components/AppRangeSlider.vue'
import type { ModState } from '@/types/game'

type BoolModKey = Exclude<keyof ModState, 'difficultyAdjustWindowScale' | 'chordLimit' | 'arpeggioAutoMs'>

const props = defineProps<{
  mods: ModState
}>()

const emit = defineEmits<{
  (e: 'update:mods', mods: ModState): void
  (e: 'close'): void
}>()

interface ModDef {
  key: BoolModKey
  name: string
  desc: string
  icon: Component
  badge?: string
}

interface ModCategory {
  title: string
  subtitle: string
  color: string
  mods: ModDef[]
}

const categories: ModCategory[] = [
  {
    title: '难度削减',
    subtitle: 'Difficulty Reduction',
    color: '#86efac',
    mods: [
      { key: 'noFail', name: 'No Fail', desc: '失误不会中断演奏。', icon: Shield },
      { key: 'halfTime', name: 'Half Time', desc: '曲速降低 25%。', icon: Timer },
      { key: 'daycore', name: 'Daycore', desc: '曲速降低并下移音高。', icon: Moon },
      { key: 'noRelease', name: 'No Release', desc: '忽略长条尾判。', icon: Lock }
    ]
  },
  {
    title: '难度提升',
    subtitle: 'Difficulty Increase',
    color: '#fb7185',
    mods: [
      { key: 'hardRock', name: 'Hard Rock', desc: '判定窗口收紧 25%。', icon: Flame },
      { key: 'suddenDeath', name: 'Sudden Death', desc: '一次 MISS 即失败。', icon: Skull },
      { key: 'perfect', name: 'Perfect', desc: '非 MAX 判定即失败。', icon: Sparkles },
      { key: 'doubleTime', name: 'Double Time', desc: '曲速提升 50%。', icon: Zap, badge: 'DT' },
      { key: 'nightcore', name: 'Nightcore', desc: '曲速提升并上移音高。', icon: Rocket, badge: 'NC' },
      { key: 'fadeIn', name: 'Fade In', desc: '音符接近判定线时才显现。', icon: Waves },
      { key: 'hidden', name: 'Hidden', desc: '判定前隐藏音符。', icon: Eye },
      { key: 'cover', name: 'Cover', desc: '判定线附近覆盖遮挡。', icon: Layers },
      { key: 'flashlight', name: 'Flashlight', desc: '仅判定线附近可见。', icon: Sun },
      { key: 'accuracyChallenge', name: 'Accuracy Challenge', desc: '仅统计准确率。', icon: Target }
    ]
  },
  {
    title: '自动化',
    subtitle: 'Automation',
    color: '#67e8f9',
    mods: [
      { key: 'autoPlay', name: 'Auto', desc: '自动命中全部音符，可试听完整曲目。', icon: Play },
      { key: 'cinema', name: 'Cinema', desc: '去除谱面元素，仅保留演奏。', icon: Disc3 }
    ]
  },
  {
    title: '转换',
    subtitle: 'Conversion',
    color: '#c4b5fd',
    mods: [
      { key: 'mirror', name: 'Mirror', desc: '左右翻转轨道。', icon: FlipHorizontal },
      { key: 'difficultyAdjust', name: 'Difficulty Adjust', desc: '自定义判定窗口倍率。', icon: SlidersHorizontal, badge: 'DA' },
      { key: 'holdOff', name: 'Hold Off', desc: '长条变单点，演奏效果不变。', icon: Minus }
    ]
  }
]

const speedKeys: BoolModKey[] = ['halfTime', 'daycore', 'doubleTime', 'nightcore']

const activeCount = computed(() => {
  const keys: BoolModKey[] = [
    'autoPlay',
    'noFail',
    'mirror',
    'holdOff',
    'halfTime',
    'daycore',
    'noRelease',
    'hardRock',
    'suddenDeath',
    'perfect',
    'doubleTime',
    'nightcore',
    'fadeIn',
    'hidden',
    'cover',
    'flashlight',
    'accuracyChallenge',
    'cinema',
    'difficultyAdjust'
  ]
  const boolCount = keys.reduce((n, key) => n + (props.mods[key] ? 1 : 0), 0)
  // These two conversion cards are real switches too. Their existing numeric
  // values use 0 as off, so the count stays accurate without adding new state.
  const conversionCount =
    (props.mods.chordLimit !== 0 ? 1 : 0) + (props.mods.arpeggioAutoMs > 0 ? 1 : 0)
  return boolCount + conversionCount
})

const isChordReductionOn = computed(() => props.mods.chordLimit !== 0)
const isArpeggioOn = computed(() => props.mods.arpeggioAutoMs > 0)
const hasCustomControls = computed(() =>
  Boolean(props.mods.difficultyAdjust || isChordReductionOn.value || isArpeggioOn.value)
)

// Keep the last useful value while a conversion card is switched off. This
// avoids losing a custom setting merely because the user toggled the card.
const lastChordLimit = ref(props.mods.chordLimit === 0 ? -1 : props.mods.chordLimit)
const lastArpeggioAutoMs = ref(props.mods.arpeggioAutoMs <= 0 ? 100 : props.mods.arpeggioAutoMs)

watch(() => props.mods.chordLimit, (value) => {
  if (value !== 0) lastChordLimit.value = value
})
watch(() => props.mods.arpeggioAutoMs, (value) => {
  if (value > 0) lastArpeggioAutoMs.value = value
})

function isOn(def: ModDef): boolean {
  return Boolean(props.mods[def.key])
}

function updateMods(patch: Partial<ModState>) {
  emit('update:mods', { ...props.mods, ...patch })
}

function toggle(def: ModDef) {
  const next: ModState = { ...props.mods, [def.key]: !props.mods[def.key] }
  if (speedKeys.includes(def.key) && next[def.key]) {
    for (const k of speedKeys) {
      if (k !== def.key) next[k] = false
    }
  }
  emit('update:mods', next)
}

function toggleChordReduction() {
  const value = isChordReductionOn.value
    ? 0
    : (lastChordLimit.value === 0 ? -1 : lastChordLimit.value)
  updateMods({ chordLimit: value })
}

function toggleArpeggio() {
  const value = isArpeggioOn.value
    ? 0
    : (lastArpeggioAutoMs.value <= 0 ? 100 : lastArpeggioAutoMs.value)
  updateMods({ arpeggioAutoMs: value })
}

function setWindowScale(value: number) {
  updateMods({ difficultyAdjustWindowScale: value })
}

function setChordLimit(value: number) {
  updateMods({ chordLimit: value })
}

function setArpeggioAutoMs(value: number) {
  updateMods({ arpeggioAutoMs: value })
}

function chordLimitLabel(value: number): string {
  if (value === -1) return '按模式默认'
  if (value === 0) return '不限 / 关闭'
  return `${value} 押`
}

function arpeggioLabel(value: number): string {
  return value <= 0 ? '关闭' : `${value} ms`
}

function resetAll() {
  emit('update:mods', {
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
}
</script>

<template>
  <div class="mods-screen">
    <div class="mods-bg" />
    <header class="mods-header">
      <button class="back-btn" @click="emit('close')">
        <ArrowLeft :size="18" />
        <span>返回选歌</span>
      </button>
      <div class="mods-title">
        <span class="t-main">游戏模组</span>
        <span class="t-sub">MOD SELECT</span>
      </div>
      <div class="mods-actions">
        <span class="mod-count">已启用 {{ activeCount }}</span>
        <button class="reset-btn" @click="resetAll">
          <RefreshCw :size="14" />
          <span>重置</span>
        </button>
      </div>
    </header>

    <div class="mods-columns">
      <section
        v-for="cat in categories"
        :key="cat.title"
        class="mods-column"
        :style="{ '--cat-color': cat.color }"
      >
        <div class="cat-head">
          <div class="cat-title">{{ cat.title }}</div>
          <div class="cat-sub">{{ cat.subtitle }}</div>
        </div>
        <div class="cat-body">
          <button
            v-for="def in cat.mods"
            :key="def.key"
            class="mod-card"
            :class="{ on: isOn(def) }"
            @click="toggle(def)"
          >
            <span class="mod-icon"><component :is="def.icon" :size="18" /></span>
            <span class="mod-text">
              <span class="mod-name">
                {{ def.name }}
                <span v-if="def.badge" class="mod-badge">{{ def.badge }}</span>
              </span>
              <span class="mod-desc">{{ def.desc }}</span>
            </span>
            <span v-if="isOn(def)" class="mod-check"><Check :size="14" /></span>
          </button>

          <template v-if="cat.title === '转换'">
            <button
              class="mod-card conversion-card"
              :class="{ on: isChordReductionOn }"
              @click="toggleChordReduction"
            >
              <span class="mod-icon"><Layers :size="18" /></span>
              <span class="mod-text">
                <span class="mod-name">Chord Reduction <span class="mod-badge">CP</span></span>
                <span class="mod-desc">多压上限；超限和弦转为自动演奏。</span>
              </span>
              <span v-if="isChordReductionOn" class="mod-check"><Check :size="14" /></span>
            </button>
            <button
              class="mod-card conversion-card"
              :class="{ on: isArpeggioOn }"
              @click="toggleArpeggio"
            >
              <span class="mod-icon"><Timer :size="18" /></span>
              <span class="mod-text">
                <span class="mod-name">Auto Arpeggio <span class="mod-badge">AR</span></span>
                <span class="mod-desc">短间隔自动演奏；参数在自定义中调整。</span>
              </span>
              <span v-if="isArpeggioOn" class="mod-check"><Check :size="14" /></span>
            </button>
          </template>
        </div>
      </section>

      <section class="mods-column custom-column" style="--cat-color: #a3e635">
        <div class="cat-head custom-head">
          <div>
            <div class="cat-title">自定义</div>
            <div class="cat-sub">CUSTOM PARAMETERS</div>
          </div>
          <SlidersHorizontal :size="19" />
        </div>
        <div class="cat-body custom-body">
          <p class="custom-hint">已启用模组的参数会显示在这里</p>
          <div v-if="!hasCustomControls" class="custom-empty">
            <SlidersHorizontal :size="22" />
            <span>在左侧开启可调模组后，参数会显示在这里。</span>
          </div>

          <div v-if="mods.difficultyAdjust" class="custom-control">
            <div class="custom-control-head">
              <div class="custom-control-title">
                <span class="custom-badge">DA</span>
                <div>
                  <strong>Difficulty Adjust</strong>
                  <span>判定窗口倍率</span>
                </div>
              </div>
              <span class="custom-value-pill">{{ mods.difficultyAdjustWindowScale.toFixed(2) }}×</span>
            </div>
            <AppRangeSlider
              :model-value="mods.difficultyAdjustWindowScale"
              :min="0.4"
              :max="1.6"
              :step="0.05"
              accent="#a3e635"
              aria-label="Difficulty Adjust 窗口倍率"
              min-label="0.40×"
              max-label="1.60×"
              @update:model-value="setWindowScale"
            />
          </div>

          <div v-if="isChordReductionOn" class="custom-control">
            <div class="custom-control-head">
              <div class="custom-control-title">
                <span class="custom-badge">CP</span>
                <div>
                  <strong>Chord Reduction</strong>
                  <span>多压上限</span>
                </div>
              </div>
              <span class="custom-value-pill">{{ chordLimitLabel(mods.chordLimit) }}</span>
            </div>
            <AppRangeSlider
              :model-value="mods.chordLimit"
              :min="-1"
              :max="4"
              :step="1"
              accent="#a3e635"
              aria-label="多压上限"
              min-label="-1 模式默认"
              max-label="4 押"
              @update:model-value="setChordLimit"
            />
          </div>

          <div v-if="isArpeggioOn" class="custom-control">
            <div class="custom-control-head">
              <div class="custom-control-title">
                <span class="custom-badge">AR</span>
                <div>
                  <strong>Auto Arpeggio</strong>
                  <span>短间隔自动演奏</span>
                </div>
              </div>
              <span class="custom-value-pill">{{ arpeggioLabel(mods.arpeggioAutoMs) }}</span>
            </div>
            <AppRangeSlider
              :model-value="mods.arpeggioAutoMs"
              :min="0"
              :max="300"
              :step="10"
              accent="#a3e635"
              aria-label="短间隔自动演奏阈值"
              min-label="关闭"
              max-label="300 ms"
              @update:model-value="setArpeggioAutoMs"
            />
          </div>
        </div>
      </section>
    </div>

    <footer class="mods-footer">
      <span>参数集中在「自定义」；多压与间隔在「转换」中开关 · 速度类模组四选一</span>
      <button class="done-btn" @click="emit('close')">完成</button>
    </footer>
  </div>
</template>

<style scoped>
.mods-screen {
  position: fixed;
  inset: 0;
  z-index: 70;
  display: flex;
  flex-direction: column;
  background: #0a0d16;
  overflow: hidden;
}
.mods-bg {
  position: absolute;
  inset: 0;
  background:
    radial-gradient(circle at 20% 0%, rgba(103, 232, 249, 0.12), transparent 45%),
    radial-gradient(circle at 80% 100%, rgba(196, 181, 253, 0.12), transparent 45%);
  pointer-events: none;
}
.mods-header {
  position: relative;
  z-index: 2;
  height: 62px;
  padding: 0 22px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(8, 11, 18, 0.9);
}
.back-btn,
.reset-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.06);
  color: #fff;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}
.back-btn:hover,
.reset-btn:hover {
  background: rgba(255, 255, 255, 0.14);
}
.mods-title {
  display: flex;
  flex-direction: column;
  align-items: center;
  line-height: 1.15;
}
.t-main {
  font-size: 18px;
  font-weight: 900;
  letter-spacing: 1px;
}
.t-sub {
  font-size: 10px;
  color: #94a3b8;
  letter-spacing: 2px;
}
.mods-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}
.mod-count {
  font-size: 12px;
  font-weight: 700;
  color: #7dd3fc;
}
.mods-columns {
  position: relative;
  z-index: 2;
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: repeat(4, minmax(220px, 1fr)) minmax(260px, 1.15fr);
  gap: 14px;
  padding: 16px 20px;
  overflow-x: auto;
}
.mods-column {
  display: flex;
  flex-direction: column;
  min-height: 0;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(12, 16, 26, 0.82);
  overflow: hidden;
}
.cat-head {
  padding: 9px 12px;
  background: var(--cat-color);
  color: #0b1020;
}
.cat-title {
  font-size: 13px;
  font-weight: 900;
}
.cat-sub {
  font-size: 9px;
  font-weight: 700;
  opacity: 0.7;
  letter-spacing: 0.5px;
}
.cat-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.mod-card {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 10px;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.07);
  background: rgba(255, 255, 255, 0.045);
  color: #e2e8f0;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.12s ease, border-color 0.12s ease;
}
.mod-card:hover {
  background: rgba(255, 255, 255, 0.1);
  border-color: rgba(255, 255, 255, 0.24);
}
.mod-card.on {
  border-color: var(--cat-color);
  background: rgba(255, 255, 255, 0.12);
  box-shadow: inset 0 0 0 1px var(--cat-color);
}
.mod-icon {
  flex-shrink: 0;
  width: 32px;
  height: 32px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.1);
  color: var(--cat-color);
  display: flex;
  align-items: center;
  justify-content: center;
}
.mod-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1;
}
.mod-name {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 800;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.mod-desc {
  font-size: 10px;
  color: #94a3b8;
  line-height: 1.3;
}
.mod-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 25px;
  padding: 2px 5px;
  border-radius: 5px;
  background: var(--cat-color);
  color: #0b1020;
  font-size: 9px;
  font-weight: 900;
  letter-spacing: 0.4px;
}
.mod-check {
  color: var(--cat-color);
  flex-shrink: 0;
}
.conversion-card.on {
  background: rgba(196, 181, 253, 0.13);
}
.custom-column {
  border-color: rgba(163, 230, 53, 0.35);
  background: linear-gradient(180deg, rgba(30, 41, 22, 0.92), rgba(12, 16, 26, 0.94));
  box-shadow: 0 12px 36px rgba(0, 0, 0, 0.2);
}
.custom-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: linear-gradient(135deg, #a3e635, #86efac);
  color: #102010;
}
.custom-body {
  gap: 10px;
  padding: 12px;
}
.custom-hint {
  margin: 0;
  color: #a3e635;
  font-size: 10px;
  line-height: 1.4;
}
.custom-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  min-height: 160px;
  padding: 20px;
  border: 1px dashed rgba(163, 230, 53, 0.28);
  border-radius: 12px;
  color: #94a3b8;
  font-size: 12px;
  line-height: 1.6;
  text-align: center;
}
.custom-control {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 12px;
  border: 1px solid rgba(163, 230, 53, 0.18);
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.045);
}
.custom-control-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}
.custom-control-title {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.custom-control-title > div {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.custom-control-title strong {
  color: #f1f5f9;
  font-size: 12px;
  white-space: nowrap;
}
.custom-control-title span:not(.custom-badge) {
  color: #94a3b8;
  font-size: 10px;
}
.custom-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  min-width: 29px;
  padding: 4px 6px;
  border-radius: 6px;
  background: #a3e635;
  color: #102010;
  font-size: 10px;
  font-weight: 900;
}
.custom-value-pill {
  flex-shrink: 0;
  max-width: 105px;
  padding: 4px 7px;
  border-radius: 999px;
  background: rgba(163, 230, 53, 0.13);
  color: #bef264;
  font-size: 10px;
  font-weight: 800;
  text-align: right;
}
.mods-footer {
  position: relative;
  z-index: 2;
  padding: 12px 22px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  border-top: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(8, 11, 18, 0.9);
  font-size: 12px;
  color: #94a3b8;
}
.done-btn {
  flex-shrink: 0;
  padding: 8px 22px;
  border-radius: 10px;
  border: 1px solid #f472b6;
  background: linear-gradient(135deg, #ec4899, #db2777);
  color: #fff;
  font-size: 13px;
  font-weight: 800;
  cursor: pointer;
}
@media (max-width: 900px) {
  .mods-header {
    padding: 0 12px;
  }
  .mods-title {
    display: none;
  }
  .mods-columns {
    grid-template-columns: repeat(4, minmax(210px, 1fr)) minmax(250px, 1fr);
    padding: 12px;
  }
  .mods-footer {
    padding: 10px 12px;
    font-size: 10px;
  }
}
</style>
