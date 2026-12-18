<script setup lang="ts">
import { computed } from 'vue'
import { ArrowLeft, RotateCcw, Trophy } from 'lucide-vue-next'
import { JUDGMENT_COLORS } from '@/config/gameConfig'
import type { GameplayResult, JudgmentType } from '@/types/game'

const props = defineProps<{
  result: GameplayResult
}>()

const accuracyChallenge = computed(() => props.result.mods.includes('AccuracyChallenge'))

const emit = defineEmits<{
  (e: 'retry'): void
  (e: 'back'): void
}>()

const judgmentOrder: JudgmentType[] = ['MAX', '300', '200', '100', '50', 'MISS']
</script>

<template>
  <div class="result-shell">
    <div class="result-bg" :style="{ backgroundImage: `url(${result.song.coverSvgDataUrl})` }" />
    <div class="result-overlay" />

    <div class="result-card">
      <header class="res-head">
        <div>
          <span class="res-tag">{{ result.difficulty.name }}</span>
          <span v-if="!result.passed" class="fail-tag">FAILED</span>
          <h1>{{ result.song.title }}</h1>
          <p>{{ result.song.artist }}</p>
        </div>
        <div class="grade-circle" :class="`g-${result.grade}`">
          {{ result.grade }}
        </div>
      </header>

      <div class="res-main">
        <div class="big-score">
          <span>{{ accuracyChallenge ? 'Accuracy Challenge · 仅准确率' : '最终分数' }}</span>
          <strong>{{ accuracyChallenge ? `${result.accuracy.toFixed(2)}%` : result.score.toLocaleString() }}</strong>
        </div>

        <div class="sub-metrics">
          <div class="metric-tile">
            <span>准确率</span>
            <strong>{{ result.accuracy.toFixed(2) }}%</strong>
          </div>
          <div class="metric-tile">
            <span>最大连击</span>
            <strong>{{ result.maxCombo }}x</strong>
          </div>
          <div class="metric-tile">
            <span>启用模组</span>
            <strong>{{ result.mods.length ? result.mods.join(' · ') : 'None' }}</strong>
          </div>
        </div>

        <div class="judge-grid">
          <div v-for="j in judgmentOrder" :key="j" class="judge-pill">
            <span class="j-name" :style="{ color: JUDGMENT_COLORS[j] }">{{ j }}</span>
            <strong>{{ result.judgments[j] }}</strong>
          </div>
        </div>
      </div>

      <footer class="res-foot">
        <button class="res-btn" @click="emit('back')">
          <ArrowLeft :size="16" />
          返回选歌界面
        </button>
        <div class="saved-tip">
          <Trophy :size="14" />
          <span>成绩已写入本地排行榜</span>
        </div>
        <button class="res-btn primary" @click="emit('retry')">
          <RotateCcw :size="16" />
          再次挑战
        </button>
      </footer>
    </div>
  </div>
</template>

<style scoped>
.result-shell {
  position: relative;
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}
.result-bg {
  position: absolute;
  inset: 0;
  background-size: cover;
  background-position: center;
  filter: blur(10px);
}
.result-overlay {
  position: absolute;
  inset: 0;
  background: rgba(7, 10, 18, 0.8);
}
.result-card {
  position: relative;
  z-index: 2;
  width: min(720px, 100%);
  background: rgba(15, 21, 34, 0.92);
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 18px;
  padding: 26px 28px;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.75);
}
.res-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding-bottom: 18px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);
}
.fail-tag {
  display: inline-block;
  margin-left: 8px;
  padding: 2px 10px;
  border-radius: 999px;
  background: rgba(244, 63, 94, 0.2);
  color: #fda4af;
  font-size: 12px;
  font-weight: 800;
}
.res-tag {
  display: inline-block;
  padding: 2px 10px;
  border-radius: 999px;
  background: rgba(56, 189, 248, 0.18);
  color: #7dd3fc;
  font-size: 12px;
  font-weight: 700;
  margin-bottom: 6px;
}
.res-head h1 { margin: 0; font-size: 24px; }
.res-head p { margin: 4px 0 0; color: var(--text-muted); font-size: 13px; }
.grade-circle {
  width: 82px;
  height: 82px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 36px;
  font-weight: 900;
  color: #090d16;
  background: #f472b6;
  box-shadow: 0 0 28px rgba(244, 114, 182, 0.55);
}
.grade-circle.g-SS { background: linear-gradient(135deg, #ff9ecd, #c084fc); box-shadow: 0 0 28px rgba(255, 102, 170, 0.55); color: #1e1033; }
.grade-circle.g-S { background: #fde047; box-shadow: 0 0 28px rgba(253, 224, 71, 0.55); }
.grade-circle.g-A { background: #a3e635; box-shadow: 0 0 28px rgba(163, 230, 53, 0.55); }
.grade-circle.g-B { background: #38bdf8; }
.grade-circle.g-C { background: #fb923c; }
.grade-circle.g-D { background: #f43f5e; color: #fff; }
.res-main { padding: 20px 0; display: flex; flex-direction: column; gap: 16px; }
.big-score {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  background: rgba(255, 255, 255, 0.04);
  border-radius: 12px;
  padding: 14px 18px;
}
.big-score span { font-size: 13px; color: var(--text-muted); }
.big-score strong { font-size: 38px; font-weight: 900; font-variant-numeric: tabular-nums; }
.sub-metrics { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
.metric-tile {
  background: rgba(255, 255, 255, 0.04);
  border-radius: 10px;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.metric-tile span { font-size: 11px; color: var(--text-muted); }
.metric-tile strong { font-size: 16px; }
.judge-grid { display: grid; grid-template-columns: repeat(6, 1fr); gap: 8px; }
.judge-pill {
  background: rgba(0, 0, 0, 0.3);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 10px;
  padding: 10px 6px;
  text-align: center;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.j-name { font-size: 12px; font-weight: 900; }
.judge-pill strong { font-size: 16px; }
.res-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-top: 16px;
  border-top: 1px solid rgba(255, 255, 255, 0.1);
}
.saved-tip { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: #bef264; }
.res-btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 40px;
  padding: 0 18px;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.08);
  color: #fff;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}
.res-btn.primary { background: linear-gradient(135deg, #ec4899, #db2777); border-color: #f472b6; }
</style>
