import { AUDIO_CONFIG, MIDI_IMPORT_CONFIG } from '@/config/gameConfig'
import { midiToFrequency } from '@/utils/musicTheory'

function createDeterministicRng(seed: number): () => number {
  let state = (seed >>> 0) || 1
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return state / 4294967296
  }
}

function addDampedPhasor(
  target: Float32Array,
  sampleRate: number,
  freqHz: number,
  amplitude: number,
  decayRate: number,
  initialPhase: number
): void {
  if (amplitude <= 1e-6 || freqHz <= 0 || freqHz >= sampleRate * 0.44) return

  const dt = 1 / sampleRate
  const omega = 2 * Math.PI * freqHz
  const r = Math.exp(-decayRate * dt)
  const cosStep = Math.cos(omega * dt)
  const sinStep = Math.sin(omega * dt)

  // Stop adding once damped below ~-92 dB
  const maxUsefulSamples = decayRate > 0 ? Math.ceil((10.6 / decayRate) * sampleRate) : target.length
  const limit = Math.min(target.length, maxUsefulSamples)

  let x = amplitude * Math.sin(initialPhase)
  let y = amplitude * Math.cos(initialPhase)

  for (let i = 0; i < limit; i++) {
    target[i] += x
    const nextX = r * (x * cosStep + y * sinStep)
    const nextY = r * (y * cosStep - x * sinStep)
    x = nextX
    y = nextY
  }
}

/**
 * Generates mono floating-point PCM samples for a single acoustic grand piano note
 * using string stiffness inharmonicity, strike-point comb shaping, two-stage coupled decay,
 * unison string detuning, and felt hammer / soundboard attack transients.
 */
export function synthesizePianoNoteSamples(
  midiNote: number,
  sampleRate: number = AUDIO_CONFIG.DEFAULT_SAMPLE_RATE
): Float32Array {
  const clampedMidi = Math.max(
    MIDI_IMPORT_CONFIG.MIN_MIDI_NOTE,
    Math.min(MIDI_IMPORT_CONFIG.MAX_MIDI_NOTE, Math.round(midiNote))
  )
  const register = (clampedMidi - MIDI_IMPORT_CONFIG.MIN_MIDI_NOTE) /
    (MIDI_IMPORT_CONFIG.MAX_MIDI_NOTE - MIDI_IMPORT_CONFIG.MIN_MIDI_NOTE)

  const f0 = midiToFrequency(clampedMidi)
  const durationSec =
    AUDIO_CONFIG.MAX_SYNTH_DURATION_SEC -
    (AUDIO_CONFIG.MAX_SYNTH_DURATION_SEC - AUDIO_CONFIG.MIN_SYNTH_DURATION_SEC) *
      Math.pow(register, 0.78)

  const totalSamples = Math.max(1024, Math.round(durationSec * sampleRate))
  const samples = new Float32Array(totalSamples)

  // Piano steel string bending stiffness coefficient B
  const stiffnessB = 0.00008 + 0.00018 * Math.pow(2, (clampedMidi - 48) / 10.5)
  const baseDecay = 0.95 + 3.6 * Math.pow(register, 1.35)
  const rolloff = 1.12 + 1.05 * register

  for (let k = 1; k <= AUDIO_CONFIG.HARMONIC_COUNT; k++) {
    const partialFreq = k * f0 * Math.sqrt(1 + stiffnessB * k * k)
    if (partialFreq >= sampleRate * 0.44) break

    const x = Math.PI * k * AUDIO_CONFIG.STRIKE_POINT_RATIO
    const sinc = Math.abs(Math.sin(x) / x)
    const strikeComb = 0.18 + 0.82 * sinc

    let harmonicAmp = Math.pow(k, -rolloff) * strikeComb
    if (clampedMidi < 54) {
      const bassWeight = (54 - clampedMidi) / 33
      if (k === 1) {
        harmonicAmp *= 1 - 0.34 * bassWeight
      } else if (k >= 2 && k <= 5) {
        harmonicAmp *= 1 + 0.25 * bassWeight
      }
    }

    const harmonicDecayScale = 1 + 0.22 * (k - 1) * (0.65 + 0.85 * register)
    const promptDecay = baseDecay * harmonicDecayScale * 2.75
    const afterDecay = baseDecay * (1 + 0.1 * (k - 1)) * 0.68
    const phase = k <= 2 ? 0 : ((k * 1.17 + clampedMidi * 0.37) % (Math.PI * 2))

    // Prompt sound (vertical polarization) + Aftersound (horizontal polarization / body coupling)
    const hasUnison = clampedMidi >= 33 && k <= 5
    const mainShare = hasUnison ? 0.56 : 1.0

    addDampedPhasor(samples, sampleRate, partialFreq, harmonicAmp * 0.46 * mainShare, promptDecay, phase)
    addDampedPhasor(samples, sampleRate, partialFreq, harmonicAmp * 0.54 * mainShare, afterDecay, phase + 0.15)

    // Unison coupled strings (2nd and subtle 3rd string detuning for rich beating)
    if (hasUnison) {
      const detuneRatioUp = Math.pow(2, (0.85 + 0.45 * register) / 1200)
      addDampedPhasor(
        samples,
        sampleRate,
        partialFreq * detuneRatioUp,
        harmonicAmp * 0.28,
        afterDecay * 0.94,
        phase + 0.72
      )

      if (clampedMidi >= 45) {
        const detuneRatioDown = Math.pow(2, -(0.65 + 0.35 * register) / 1200)
        addDampedPhasor(
          samples,
          sampleRate,
          partialFreq * detuneRatioDown,
          harmonicAmp * 0.16,
          afterDecay * 1.05,
          phase + 1.41
        )
      }
    }
  }

  // Hammer felt strike noise transient + wood keybed thump (first ~28 ms)
  const rng = createDeterministicRng(clampedMidi * 7919 + 17)
  const hammerSamples = Math.min(totalSamples, Math.round(0.028 * sampleRate))
  const hammerCutoff = Math.min(3400, 340 + f0 * 1.85)
  const lpAlpha = Math.exp((-2 * Math.PI * hammerCutoff) / sampleRate)
  const thumpFreq = 76 + 56 * register
  const hammerGain = 0.13 * (0.72 + 0.28 * register)
  const thumpGain = 0.12 * (1 - 0.35 * register)

  let lpState = 0
  let prevRaw = 0
  for (let i = 0; i < hammerSamples; i++) {
    const t = i / sampleRate
    const white = rng() * 2 - 1
    // Gentle high-pass differentiation followed by felt low-pass smoothing
    const hp = white - 0.65 * prevRaw
    prevRaw = white
    lpState = lpAlpha * lpState + (1 - lpAlpha) * hp

    const feltEnv = Math.exp(-t * 210)
    const thumpEnv = Math.exp(-t * 105)
    const thump = Math.sin(2 * Math.PI * thumpFreq * t) * thumpEnv * thumpGain

    samples[i] += lpState * feltEnv * hammerGain + thump
  }

  // Smooth attack ramp (~3.5 ms) to guarantee click-free onset
  const attackSamples = Math.min(totalSamples, Math.max(16, Math.round(AUDIO_CONFIG.ATTACK_SEC * sampleRate)))
  for (let i = 0; i < attackSamples; i++) {
    const w = 0.5 * (1 - Math.cos((Math.PI * i) / attackSamples))
    samples[i] *= w
  }

  // Smooth tail fade-out (~45 ms) to guarantee zero-crossing end
  const fadeOutSamples = Math.min(totalSamples, Math.round(0.045 * sampleRate))
  const fadeStart = totalSamples - fadeOutSamples
  for (let i = 0; i < fadeOutSamples; i++) {
    const w = 0.5 * (1 + Math.cos((Math.PI * i) / fadeOutSamples))
    samples[fadeStart + i] *= w
  }

  // Peak normalization with subtle register loudness balancing
  let peak = 0
  for (let i = 0; i < totalSamples; i++) {
    const abs = Math.abs(samples[i])
    if (abs > peak) peak = abs
  }
  if (peak > 0) {
    const targetPeak = 0.78 * (1 - 0.14 * register)
    const scale = targetPeak / peak
    for (let i = 0; i < totalSamples; i++) {
      samples[i] *= scale
    }
  }

  return samples
}

/**
 * Generates stereo uncorrelated concert hall impulse response channels
 * for ConvolverNode room resonance.
 */
export function generateHallImpulseChannels(
  sampleRate: number = AUDIO_CONFIG.DEFAULT_SAMPLE_RATE
): [Float32Array, Float32Array] {
  const length = Math.max(1024, Math.round(AUDIO_CONFIG.REVERB_DECAY_SEC * sampleRate))
  const preDelaySamples = Math.round(AUDIO_CONFIG.REVERB_PRE_DELAY_SEC * sampleRate)
  const left = new Float32Array(length)
  const right = new Float32Array(length)

  const rngL = createDeterministicRng(13371)
  const rngR = createDeterministicRng(94213)
  const lpAlpha = Math.exp((-2 * Math.PI * 3400) / sampleRate)

  let lpL = 0
  let lpR = 0
  const fadeSamples = Math.max(16, Math.round(0.012 * sampleRate))

  for (let i = preDelaySamples; i < length; i++) {
    const t = (i - preDelaySamples) / sampleRate
    const env = Math.exp(-t * 4.1) * Math.min(1, (i - preDelaySamples) / fadeSamples)

    lpL = lpAlpha * lpL + (1 - lpAlpha) * (rngL() * 2 - 1)
    lpR = lpAlpha * lpR + (1 - lpAlpha) * (rngR() * 2 - 1)

    left[i] = lpL * env * 0.45
    right[i] = lpR * env * 0.45
  }

  // Subtle early reflections for stereo depth
  const earlyTaps = [0.022, 0.035, 0.049, 0.068]
  for (let idx = 0; idx < earlyTaps.length; idx++) {
    const pos = Math.round(earlyTaps[idx] * sampleRate)
    if (pos < length) {
      const tapGain = 0.22 * Math.pow(0.72, idx)
      if (idx % 2 === 0) {
        left[pos] += tapGain
        if (pos + 17 < length) right[pos + 17] += tapGain * 0.75
      } else {
        right[pos] += tapGain
        if (pos + 19 < length) left[pos + 19] += tapGain * 0.75
      }
    }
  }

  return [left, right]
}