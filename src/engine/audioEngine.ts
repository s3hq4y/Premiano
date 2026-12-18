import { AUDIO_CONFIG, MIDI_IMPORT_CONFIG } from '@/config/gameConfig'
import { generateHallImpulseChannels } from '@/engine/pianoSynth'
import { midiToFrequency } from '@/utils/musicTheory'

interface ActiveVoice {
  stop: (immediate?: boolean) => void
}

interface VoiceNoteNodes {
  source: AudioBufferSourceNode
  filter: BiquadFilterNode
  panner: StereoPannerNode | null
  damperCutoffFloor: number
  isDamperless: boolean
}

interface SynthResponse {
  id: number
  samples?: ArrayBuffer
  error?: string
}

interface PendingSynthRequest {
  resolve: (samples: Float32Array) => void
  reject: (reason?: unknown) => void
}

class PianoAudioEngine {
  private ctx: AudioContext | null = null
  private soundboardInput: AudioNode | null = null
  private dryGain: GainNode | null = null
  private wetGain: GainNode | null = null
  private convolver: ConvolverNode | null = null
  private compressor: DynamicsCompressorNode | null = null
  private masterGain: GainNode | null = null

  private activeVoices = new Map<string, ActiveVoice>()
  private bufferCache = new Map<number, AudioBuffer>()
  private bufferPromises = new Map<number, Promise<AudioBuffer>>()
  private synthWorker: Worker | null = null
  private synthRequestId = 0
  private pendingSynthRequests = new Map<number, PendingSynthRequest>()
  private prewarmGeneration = 0

  private masterVolume = 0.78
  private voiceCounter = 0

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      this.ctx = new AudioCtx({ latencyHint: 'interactive' })

      // Soundboard resonance EQ chain
      const bodyWarmth = this.ctx.createBiquadFilter()
      bodyWarmth.type = 'lowshelf'
      bodyWarmth.frequency.value = 170
      bodyWarmth.gain.value = 2.4

      const bodyMid = this.ctx.createBiquadFilter()
      bodyMid.type = 'peaking'
      bodyMid.frequency.value = 340
      bodyMid.Q.value = 1.1
      bodyMid.gain.value = 1.8

      const hammerPresence = this.ctx.createBiquadFilter()
      hammerPresence.type = 'peaking'
      hammerPresence.frequency.value = 2350
      hammerPresence.Q.value = 1.35
      hammerPresence.gain.value = 1.4

      const airSoftener = this.ctx.createBiquadFilter()
      airSoftener.type = 'highshelf'
      airSoftener.frequency.value = 9200
      airSoftener.gain.value = -2.5

      bodyWarmth.connect(bodyMid)
      bodyMid.connect(hammerPresence)
      hammerPresence.connect(airSoftener)
      this.soundboardInput = bodyWarmth

      // Dry + Concert Hall Convolution Reverb Bus
      this.dryGain = this.ctx.createGain()
      this.dryGain.gain.value = 1 - AUDIO_CONFIG.REVERB_WET_MIX * 0.35

      this.wetGain = this.ctx.createGain()
      this.wetGain.gain.value = AUDIO_CONFIG.REVERB_WET_MIX

      this.convolver = this.ctx.createConvolver()
      const [irLeft, irRight] = generateHallImpulseChannels(this.ctx.sampleRate)
      const irBuffer = this.ctx.createBuffer(2, irLeft.length, this.ctx.sampleRate)
      irBuffer.copyToChannel(new Float32Array(irLeft), 0)
      irBuffer.copyToChannel(new Float32Array(irRight), 1)
      this.convolver.buffer = irBuffer

      // Dynamics protection for dense 12K chords
      this.compressor = this.ctx.createDynamicsCompressor()
      this.compressor.threshold.value = -12
      this.compressor.knee.value = 16
      this.compressor.ratio.value = 4
      this.compressor.attack.value = 0.003
      this.compressor.release.value = 0.16

      this.masterGain = this.ctx.createGain()
      this.masterGain.gain.value = this.masterVolume

      airSoftener.connect(this.dryGain)
      airSoftener.connect(this.convolver)
      this.convolver.connect(this.wetGain)

      this.dryGain.connect(this.compressor)
      this.wetGain.connect(this.compressor)
      this.compressor.connect(this.masterGain)
      this.masterGain.connect(this.ctx.destination)
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume()
    }
    return this.ctx
  }

  private clampMidi(midiNote: number): number {
    return Math.max(
      MIDI_IMPORT_CONFIG.MIN_MIDI_NOTE,
      Math.min(MIDI_IMPORT_CONFIG.MAX_MIDI_NOTE, Math.round(midiNote))
    )
  }

  private ensureSynthWorker(): Worker {
    if (this.synthWorker) return this.synthWorker

    const worker = new Worker(new URL('./audioSynthWorker.ts', import.meta.url), {
      type: 'module'
    })
    worker.onmessage = (event: MessageEvent<SynthResponse>) => {
      const data = event.data
      const pending = this.pendingSynthRequests.get(data.id)
      if (!pending) return
      this.pendingSynthRequests.delete(data.id)
      if (data.error || !data.samples) {
        pending.reject(new Error(data.error || 'Audio synthesis failed'))
      } else {
        pending.resolve(new Float32Array(data.samples))
      }
    }
    worker.onerror = (event) => {
      const error = new Error(event.message || 'Audio synthesis worker failed')
      for (const pending of this.pendingSynthRequests.values()) pending.reject(error)
      this.pendingSynthRequests.clear()
      worker.terminate()
      if (this.synthWorker === worker) this.synthWorker = null
    }
    this.synthWorker = worker
    return worker
  }

  private requestSynthSamples(midi: number, sampleRate: number): Promise<Float32Array> {
    let worker: Worker
    try {
      worker = this.ensureSynthWorker()
    } catch (error) {
      return Promise.reject(error)
    }

    return new Promise<Float32Array>((resolve, reject) => {
      const id = ++this.synthRequestId
      this.pendingSynthRequests.set(id, { resolve, reject })
      try {
        worker.postMessage({ id, midi, sampleRate })
      } catch (error) {
        this.pendingSynthRequests.delete(id)
        reject(error)
      }
    })
  }

  private async getOrCreateAudioBuffer(
    ctx: AudioContext,
    midiNote: number
  ): Promise<AudioBuffer> {
    const midi = this.clampMidi(midiNote)
    const cached = this.bufferCache.get(midi)
    if (cached && cached.sampleRate === ctx.sampleRate) return cached

    // Coalesce simultaneous requests for the same pitch (chords and prewarm often overlap).
    const pending = this.bufferPromises.get(midi)
    if (pending) return pending

    const promise = this.requestSynthSamples(midi, ctx.sampleRate)
      .then((samples) => {
        const audioBuffer = ctx.createBuffer(1, samples.length, ctx.sampleRate)
        audioBuffer.copyToChannel(new Float32Array(samples), 0)
        this.bufferCache.set(midi, audioBuffer)
        this.bufferPromises.delete(midi)
        return audioBuffer
      })
      .catch((error) => {
        this.bufferPromises.delete(midi)
        throw error
      })
    this.bufferPromises.set(midi, promise)
    return promise
  }

  public prewarmNotes(midiNotes: number[]): void {
    this.cancelPrewarm()
    const generation = this.prewarmGeneration
    const uniqueMidis = Array.from(new Set(midiNotes.map((m) => this.clampMidi(m)))).filter(
      (midi) => !this.bufferCache.has(midi)
    )
    if (uniqueMidis.length === 0) return

    // The worker does the expensive PCM work. Yield between requests so this loop
    // never becomes a long main-thread task, even for a large imported chart.
    void (async () => {
      const ctx = this.ensureContext()
      for (const midi of uniqueMidis) {
        if (generation !== this.prewarmGeneration) return
        try {
          await this.getOrCreateAudioBuffer(ctx, midi)
        } catch {
          // A later on-demand request can retry a failed buffer.
        }
        if (generation !== this.prewarmGeneration) return
        await new Promise<void>((resolve) => {
          window.setTimeout(resolve, AUDIO_CONFIG.PREWARM_INTERVAL_MS)
        })
      }
    })().catch(() => undefined)
  }

  public cancelPrewarm(): void {
    this.prewarmGeneration += 1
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
    voiceKey?: string,
    delaySec = 0
  ): string {
    const ctx = this.ensureContext()
    const soundboardInput = this.soundboardInput
    if (!soundboardInput || midiNotes.length === 0) return ''

    const key = voiceKey ?? `v_${++this.voiceCounter}`
    if (voiceKey && this.activeVoices.has(key)) {
      this.activeVoices.get(key)?.stop(true)
      this.activeVoices.delete(key)
    }

    if (this.activeVoices.size >= AUDIO_CONFIG.MAX_POLYPHONY) {
      const oldestKey = this.activeVoices.keys().next().value
      if (oldestKey) {
        this.activeVoices.get(oldestKey)?.stop(true)
        this.activeVoices.delete(oldestKey)
      }
    }

    const startTime = ctx.currentTime + Math.max(0, delaySec)
    const clampedVel = Math.max(0.12, Math.min(1, velocity))
    const noteCountFactor = 1 / Math.sqrt(Math.max(1, midiNotes.length))
    const holdSec = Math.max(0.18, durationMs / 1000)
    const targetGain = 0.78 * clampedVel * noteCountFactor

    // Register a lightweight voice immediately. If a buffer is still being
    // synthesized, stop()/releaseVoice() can cancel it without blocking the UI.
    let cancelled = false
    let stopVoice: ((immediate?: boolean) => void) | null = null
    let autoTimer: number | null = null
    const voice: ActiveVoice = {
      stop: (immediate = false) => {
        cancelled = true
        if (autoTimer !== null) {
          window.clearTimeout(autoTimer)
          autoTimer = null
        }
        if (this.activeVoices.get(key) === voice) this.activeVoices.delete(key)
        stopVoice?.(immediate)
      }
    }
    this.activeVoices.set(key, voice)

    const start = async () => {
      try {
        const buffers = await Promise.all(
          midiNotes.map((rawMidi) => this.getOrCreateAudioBuffer(ctx, rawMidi))
        )
        if (cancelled || this.activeVoices.get(key) !== voice) return

        const voiceGroupGain = ctx.createGain()
        voiceGroupGain.gain.setValueAtTime(0.0001, startTime)
        voiceGroupGain.gain.linearRampToValueAtTime(targetGain, startTime + 0.003)
        voiceGroupGain.connect(soundboardInput)

        const noteNodes: VoiceNoteNodes[] = []
        let maxBufferDuration = 0
        let allDamperless = true

        for (let index = 0; index < midiNotes.length; index++) {
          const midi = this.clampMidi(midiNotes[index])
          const buffer = buffers[index]
          maxBufferDuration = Math.max(maxBufferDuration, buffer.duration)

          const freq = midiToFrequency(midi)
          const register =
            (midi - MIDI_IMPORT_CONFIG.MIN_MIDI_NOTE) /
            (MIDI_IMPORT_CONFIG.MAX_MIDI_NOTE - MIDI_IMPORT_CONFIG.MIN_MIDI_NOTE)

          const isDamperless = midi >= AUDIO_CONFIG.HIGH_NOTE_DAMPERLESS_MIDI
          if (!isDamperless) allDamperless = false

          // Dynamic velocity-to-brightness lowpass filter
          const minCutoff = Math.max(700, freq * 2.1)
          const maxCutoff = Math.min(13500, Math.max(2200, freq * 12))
          const startCutoff = minCutoff + (maxCutoff - minCutoff) * Math.pow(clampedVel, 1.35)
          const sustainCutoff = Math.max(minCutoff * 0.85, startCutoff * 0.48)

          const filter = ctx.createBiquadFilter()
          filter.type = 'lowpass'
          filter.Q.value = 0.65
          filter.frequency.setValueAtTime(startCutoff, startTime)
          filter.frequency.exponentialRampToValueAtTime(
            sustainCutoff,
            startTime + Math.min(1.15, Math.max(0.15, holdSec * 0.85))
          )

          let panner: StereoPannerNode | null = null
          if (typeof ctx.createStereoPanner === 'function') {
            panner = ctx.createStereoPanner()
            panner.pan.value = (register * 2 - 1) * AUDIO_CONFIG.STEREO_SPREAD
          }

          const source = ctx.createBufferSource()
          source.buffer = buffer
          source.connect(filter)
          if (panner) {
            filter.connect(panner)
            panner.connect(voiceGroupGain)
          } else {
            filter.connect(voiceGroupGain)
          }
          source.start(startTime)

          noteNodes.push({
            source,
            filter,
            panner,
            damperCutoffFloor: Math.max(380, freq * 1.65),
            isDamperless
          })
        }

        let stopped = false
        const cleanup = (immediate = false) => {
          if (stopped) return
          stopped = true
          const t = ctx.currentTime
          const releaseSec = immediate
            ? AUDIO_CONFIG.RETRIGGER_FADE_SEC
            : allDamperless
              ? AUDIO_CONFIG.HIGH_NOTE_RELEASE_SEC
              : AUDIO_CONFIG.RELEASE_SEC

          try {
            voiceGroupGain.gain.cancelScheduledValues(t)
            const currentVal = Math.max(0.0001, voiceGroupGain.gain.value)
            voiceGroupGain.gain.setValueAtTime(currentVal, t)
            voiceGroupGain.gain.exponentialRampToValueAtTime(0.0001, t + releaseSec)

            if (!immediate) {
              for (const node of noteNodes) {
                if (!node.isDamperless) {
                  node.filter.frequency.cancelScheduledValues(t)
                  const currentFreq = Math.max(80, node.filter.frequency.value)
                  node.filter.frequency.setValueAtTime(currentFreq, t)
                  node.filter.frequency.exponentialRampToValueAtTime(
                    Math.min(currentFreq, node.damperCutoffFloor),
                    t + releaseSec * 0.72
                  )
                }
              }
            }
          } catch {
            // Ignore disposed context errors
          }

          const stopAt = t + releaseSec + 0.04
          for (const node of noteNodes) {
            try {
              node.source.stop(stopAt)
            } catch {
              // Ignore already stopped sources
            }
          }

          window.setTimeout(() => {
            voiceGroupGain.disconnect()
            for (const node of noteNodes) {
              node.source.disconnect()
              node.filter.disconnect()
              node.panner?.disconnect()
            }
          }, (releaseSec + 0.08) * 1000)
        }
        stopVoice = cleanup

        if (cancelled || this.activeVoices.get(key) !== voice) {
          cleanup(true)
          return
        }

        const effectiveHoldSec = Math.min(holdSec, Math.max(0.2, maxBufferDuration - 0.15))
        const autoDelayMs = Math.max(0, (startTime + effectiveHoldSec - ctx.currentTime) * 1000)
        autoTimer = window.setTimeout(() => {
          autoTimer = null
          if (this.activeVoices.get(key) === voice) this.activeVoices.delete(key)
          cleanup(false)
        }, autoDelayMs)
      } catch {
        if (this.activeVoices.get(key) === voice) this.activeVoices.delete(key)
        stopVoice?.(true)
      }
    }

    void start()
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
    osc.frequency.setValueAtTime(720, now)
    osc.frequency.exponentialRampToValueAtTime(1040, now + 0.04)
    gain.gain.setValueAtTime(0.06, now)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05)
    osc.connect(gain)
    gain.connect(this.compressor)
    osc.start(now)
    osc.stop(now + 0.06)
  }

  public stopAll(): void {
    this.cancelPrewarm()
    for (const voice of this.activeVoices.values()) {
      voice.stop(true)
    }
    this.activeVoices.clear()
  }
}

export const audioEngine = new PianoAudioEngine()
