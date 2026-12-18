import { AUDIO_CONFIG } from '@/config/gameConfig'
import { midiToFrequency } from '@/utils/musicTheory'

interface ActiveVoice {
  stop: (immediate?: boolean) => void
}

class PianoAudioEngine {
  private ctx: AudioContext | null = null
  private masterGain: GainNode | null = null
  private compressor: DynamicsCompressorNode | null = null
  private activeVoices = new Map<string, ActiveVoice>()
  private masterVolume = 0.78
  private voiceCounter = 0

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      this.ctx = new AudioCtx({ latencyHint: 'interactive' })
      this.compressor = this.ctx.createDynamicsCompressor()
      this.compressor.threshold.value = -14
      this.compressor.knee.value = 18
      this.compressor.ratio.value = 4
      this.compressor.attack.value = 0.003
      this.compressor.release.value = 0.15

      this.masterGain = this.ctx.createGain()
      this.masterGain.gain.value = this.masterVolume

      this.compressor.connect(this.masterGain)
      this.masterGain.connect(this.ctx.destination)
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume()
    }
    return this.ctx
  }

  public async unlock(): Promise<void> {
    const ctx = this.ensureContext()
    if (ctx.state === 'suspended') {
      await ctx.resume()
    }
  }

  public setMasterVolume(volume: number): void {
    this.masterVolume = Math.max(0, Math.min(1, volume))
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.015)
    }
  }

  public getCurrentTimeMs(): number {
    if (!this.ctx) return performance.now()
    return this.ctx.currentTime * 1000
  }

  public playNotes(
    midiNotes: number[],
    velocity = 0.8,
    durationMs: number = AUDIO_CONFIG.DEFAULT_TAP_DURATION_MS,
    voiceKey?: string
  ): string {
    const ctx = this.ensureContext()
    if (!this.compressor) return ''

    const key = voiceKey ?? `v_${++this.voiceCounter}`
    if (voiceKey && this.activeVoices.has(voiceKey)) {
      this.activeVoices.get(voiceKey)?.stop(true)
      this.activeVoices.delete(voiceKey)
    }

    if (this.activeVoices.size >= AUDIO_CONFIG.MAX_POLYPHONY) {
      const oldestKey = this.activeVoices.keys().next().value
      if (oldestKey) {
        this.activeVoices.get(oldestKey)?.stop(true)
        this.activeVoices.delete(oldestKey)
      }
    }

    const now = ctx.currentTime
    const clampedVel = Math.max(0.12, Math.min(1, velocity))
    const noteCountFactor = 1 / Math.sqrt(Math.max(1, midiNotes.length))
    const holdSec = Math.max(0.16, durationMs / 1000)

    const voiceGroupGain = ctx.createGain()
    voiceGroupGain.gain.setValueAtTime(0.0001, now)
    voiceGroupGain.gain.linearRampToValueAtTime(0.42 * clampedVel * noteCountFactor, now + AUDIO_CONFIG.ATTACK_SEC)
    voiceGroupGain.gain.exponentialRampToValueAtTime(
      Math.max(0.02, AUDIO_CONFIG.SUSTAIN_LEVEL * 0.42 * clampedVel * noteCountFactor),
      now + AUDIO_CONFIG.ATTACK_SEC + AUDIO_CONFIG.DECAY_SEC
    )
    voiceGroupGain.connect(this.compressor)

    const oscNodes: OscillatorNode[] = []
    const filterNodes: BiquadFilterNode[] = []

    for (const midi of midiNotes) {
      const freq = midiToFrequency(midi)
      const cutoff = Math.min(9500, Math.max(900, freq * 5.2))

      const filter = ctx.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.setValueAtTime(cutoff * 1.4, now)
      filter.frequency.exponentialRampToValueAtTime(cutoff * 0.65, now + Math.min(1.2, holdSec))
      filter.Q.value = 0.8
      filter.connect(voiceGroupGain)
      filterNodes.push(filter)

      const osc1 = ctx.createOscillator()
      osc1.type = 'triangle'
      osc1.frequency.setValueAtTime(freq, now)

      const osc2 = ctx.createOscillator()
      osc2.type = 'sine'
      osc2.frequency.setValueAtTime(freq * 2, now)
      const osc2Gain = ctx.createGain()
      osc2Gain.gain.value = 0.28

      const osc3 = ctx.createOscillator()
      osc3.type = 'sine'
      osc3.frequency.setValueAtTime(freq * 3, now)
      const osc3Gain = ctx.createGain()
      osc3Gain.gain.setValueAtTime(0.12 * clampedVel, now)
      osc3Gain.gain.exponentialRampToValueAtTime(0.005, now + 0.14)

      osc1.connect(filter)
      osc2.connect(osc2Gain)
      osc2Gain.connect(filter)
      osc3.connect(osc3Gain)
      osc3Gain.connect(filter)

      osc1.start(now)
      osc2.start(now)
      osc3.start(now)
      oscNodes.push(osc1, osc2, osc3)
    }

    let stopped = false
    const cleanup = (releaseSec: number) => {
      if (stopped) return
      stopped = true
      const t = ctx.currentTime
      try {
        voiceGroupGain.gain.cancelScheduledValues(t)
        const currentVal = Math.max(0.0001, voiceGroupGain.gain.value)
        voiceGroupGain.gain.setValueAtTime(currentVal, t)
        voiceGroupGain.gain.exponentialRampToValueAtTime(0.0001, t + releaseSec)
      } catch {
        // Ignore disposed context errors
      }
      const stopAt = t + releaseSec + 0.03
      for (const osc of oscNodes) {
        try {
          osc.stop(stopAt)
        } catch {
          // Ignore already stopped oscillators
        }
      }
      window.setTimeout(() => {
        voiceGroupGain.disconnect()
        for (const f of filterNodes) f.disconnect()
      }, (releaseSec + 0.08) * 1000)
    }

    const autoTimer = window.setTimeout(() => {
      this.activeVoices.delete(key)
      cleanup(AUDIO_CONFIG.RELEASE_SEC)
    }, holdSec * 1000)

    this.activeVoices.set(key, {
      stop: (immediate = false) => {
        window.clearTimeout(autoTimer)
        cleanup(immediate ? 0.045 : AUDIO_CONFIG.RELEASE_SEC)
      }
    })

    return key
  }

  public releaseVoice(voiceKey: string): void {
    const voice = this.activeVoices.get(voiceKey)
    if (voice) {
      this.activeVoices.delete(voiceKey)
      voice.stop(false)
    }
  }

  public playUiClick(): void {
    const ctx = this.ensureContext()
    if (!this.compressor) return
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(660, now)
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.045)
    gain.gain.setValueAtTime(0.08, now)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055)
    osc.connect(gain)
    gain.connect(this.compressor)
    osc.start(now)
    osc.stop(now + 0.065)
  }

  public stopAll(): void {
    for (const voice of this.activeVoices.values()) {
      voice.stop(true)
    }
    this.activeVoices.clear()
  }
}

export const audioEngine = new PianoAudioEngine()

