<script setup lang="ts">
import { computed } from 'vue'
import type { CSSProperties } from 'vue'

const props = withDefaults(defineProps<{
  modelValue: number
  min: number
  max: number
  step?: number
  disabled?: boolean
  accent?: string
  label?: string
  valueText?: string
  minLabel?: string
  maxLabel?: string
  ariaLabel?: string
}>(), {
  step: 1,
  disabled: false,
  accent: '#a3e635',
  label: '',
  valueText: '',
  minLabel: '',
  maxLabel: '',
  ariaLabel: '数值'
})

const emit = defineEmits<{
  (e: 'update:modelValue', value: number): void
}>()

const progress = computed(() => {
  const range = props.max - props.min
  if (range <= 0) return 0
  return Math.min(100, Math.max(0, ((props.modelValue - props.min) / range) * 100))
})

const sliderStyle = computed<CSSProperties>(() => ({
  '--range-progress': `${progress.value}%`,
  '--range-accent': props.accent
} as CSSProperties))

function handleInput(event: Event) {
  if (props.disabled) return
  emit('update:modelValue', Number((event.target as HTMLInputElement).value))
}
</script>

<template>
  <div class="range-control" :class="{ 'is-disabled': disabled }">
    <div v-if="label || valueText" class="range-control__header">
      <span v-if="label" class="range-control__label">{{ label }}</span>
      <span v-if="valueText" class="range-control__value">{{ valueText }}</span>
    </div>
    <input
      class="range-control__input"
      type="range"
      :min="min"
      :max="max"
      :step="step"
      :value="modelValue"
      :disabled="disabled"
      :aria-label="ariaLabel || label || '数值'"
      :style="sliderStyle"
      @input="handleInput"
    />
    <div v-if="minLabel || maxLabel" class="range-control__edges">
      <span>{{ minLabel }}</span>
      <span>{{ maxLabel }}</span>
    </div>
  </div>
</template>

<style scoped>
.range-control {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
  min-width: 0;
}

.range-control__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.range-control__label {
  color: #e2e8f0;
  font-size: 12px;
  font-weight: 700;
}

.range-control__value {
  flex-shrink: 0;
  color: var(--range-accent, #a3e635);
  font-size: 11px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}

.range-control__input {
  appearance: none;
  -webkit-appearance: none;
  width: 100%;
  height: 8px;
  margin: 0;
  border: 0;
  border-radius: 999px;
  outline: none;
  cursor: pointer;
  background: linear-gradient(
    90deg,
    var(--range-accent, #a3e635) 0%,
    var(--range-accent, #a3e635) var(--range-progress, 0%),
    rgba(255, 255, 255, 0.14) var(--range-progress, 0%),
    rgba(255, 255, 255, 0.14) 100%
  );
  box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.28);
  transition: filter 0.15s ease, box-shadow 0.15s ease;
}

.range-control__input:hover {
  filter: brightness(1.08);
}

.range-control__input:focus-visible {
  outline: 2px solid var(--range-accent, #a3e635);
  outline-offset: 5px;
}

.range-control__input::-webkit-slider-thumb {
  appearance: none;
  -webkit-appearance: none;
  width: 18px;
  height: 18px;
  border: 3px solid var(--range-accent, #a3e635);
  border-radius: 50%;
  background: #f8fafc;
  box-shadow:
    0 0 0 4px color-mix(in srgb, var(--range-accent, #a3e635) 20%, transparent),
    0 2px 8px rgba(0, 0, 0, 0.35);
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}

.range-control__input:hover::-webkit-slider-thumb {
  transform: scale(1.08);
}

.range-control__input::-moz-range-track {
  height: 8px;
  border-radius: 999px;
  background: transparent;
}

.range-control__input::-moz-range-thumb {
  width: 14px;
  height: 14px;
  border: 3px solid var(--range-accent, #a3e635);
  border-radius: 50%;
  background: #f8fafc;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.35);
}

.range-control__edges {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  color: #94a3b8;
  font-size: 10px;
  line-height: 1.3;
}

.range-control.is-disabled {
  opacity: 0.42;
}

.range-control.is-disabled .range-control__input {
  cursor: not-allowed;
  filter: grayscale(0.35);
}

@media (prefers-reduced-motion: reduce) {
  .range-control__input,
  .range-control__input::-webkit-slider-thumb {
    transition: none;
  }
}
</style>
