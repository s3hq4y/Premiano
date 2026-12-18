<script setup lang="ts">
import type { Component } from 'vue'
import { computed } from 'vue'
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
      { key: 'doubleTime', name: 'Double Time', desc: '曲速提升 50%。', icon: Zap },
      { key: 'nightcore', name: 'Nightcore', desc: '曲速提升并上移音高。', icon: Rocket },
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
      { key: 'difficultyAdjust', name: 'Difficulty Adjust', desc: '自定义判定窗口倍率。', icon: SlidersHorizontal },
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
  const tweakCount =
    (props.mods.chordLimit !== -1 ? 1 : 0) + (props.mods.arpeggioAutoMs !== 100 ? 1 : 0)
  return boolCount + tweakCount
})

function isOn(def: ModDef): boolean {
  return Boolean(props.mods[def.key])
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

function setWindowScale(e: Event) {
  const value = Number((e.target as HTMLInputElement).value)
  emit('update:mods', { ...props.mods, difficultyAdjustWindowScale: value })
}

function setChordLimit(e: Event) {
  const value = Number((e.target as HTMLInputElement).value)
  emit('update:mods', { ...props.mods, chordLimit: value })
}

function setArpeggioAutoMs(e: Event) {
  const value = Number((e.target as HTMLInputElement).value)
  emit('update:mods', { ...props.mods, arpeggioAutoMs: value })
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
          <span>清空</span>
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
              <span class="mod-name">{{ def.name }}</span>
              <span class="mod-desc">{{ def.desc }}</span>
            </span>
            <span v-if="isOn(def)" class="mod-check"><Check :size="14" /></span>
          </button>

          <div v-if="cat.title === '转换'" class="diff-adjust-control" :class="{ disabled: !mods.difficultyAdjust }">
            <span>窗口倍率 {{ mods.difficultyAdjustWindowScale.toFixed(2) }}x</span>
            <input
              type="range"
              min="0.4"
              max="1.6"
              step="0.05"
              :value="mods.difficultyAdjustWindowScale"
              :disabled="!mods.difficultyAdjust"
              @input="setWindowScale"
            />
          </div>

          <div v-if="cat.title === '难度削减'" class="diff-adjust-control">
            <span>多押上限：{{ mods.chordLimit === -1 ? '按模式默认' : mods.chordLimit === 0 ? '不限' : `${mods.chordLimit} 押` }}</span>
            <input
              type="range"
              min="-1"
              max="4"
              step="1"
              :value="mods.chordLimit"
              @input="setChordLimit"
            />
          </div>

          <div v-if="cat.title === '难度削减'" class="diff-adjust-control">
            <span>短间隔自动演奏：{{ mods.arpeggioAutoMs <= 0 ? '关闭' : `${mods.arpeggioAutoMs}ms` }}</span>
            <input
              type="range"
              min="0"
              max="300"
              step="10"
              :value="mods.arpeggioAutoMs"
              @input="setArpeggioAutoMs"
            />
          </div>
        </div>
      </section>
    </div>

    <footer class="mods-footer">
      <span>速度类模组互斥：Half Time / Daycore / Double Time / Nightcore 四选一</span>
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
  grid-template-columns: repeat(4, minmax(240px, 1fr));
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
  padding: 8px 12px;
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
.mod-check {
  color: var(--cat-color);
  flex-shrink: 0;
}
.diff-adjust-control {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px 10px;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.04);
  font-size: 11px;
  color: #cbd5e1;
}
.diff-adjust-control.disabled {
  opacity: 0.45;
}
.diff-adjust-control input {
  width: 100%;
}
.mods-footer {
  position: relative;
  z-index: 2;
  padding: 12px 22px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-top: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(8, 11, 18, 0.9);
  font-size: 12px;
  color: #94a3b8;
}
.done-btn {
  padding: 8px 22px;
  border-radius: 10px;
  border: 1px solid #f472b6;
  background: linear-gradient(135deg, #ec4899, #db2777);
  color: #fff;
  font-size: 13px;
  font-weight: 800;
  cursor: pointer;
}
</style>