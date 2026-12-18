import { synthesizePianoNoteSamples } from './pianoSynth'

interface SynthRequest {
  id: number
  midi: number
  sampleRate: number
}

interface SynthResponse {
  id: number
  samples?: ArrayBuffer
  error?: string
}

// Keep all PCM synthesis off the UI thread. The buffer is transferred rather than copied.
const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<SynthRequest>) => void) | null
  postMessage: (message: SynthResponse, transfer: Transferable[]) => void
}

workerScope.onmessage = (event: MessageEvent<SynthRequest>) => {
  const { id, midi, sampleRate } = event.data
  try {
    const samples = synthesizePianoNoteSamples(midi, sampleRate)
    const buffer = samples.buffer as ArrayBuffer
    workerScope.postMessage({ id, samples: buffer }, [buffer])
  } catch (error) {
    workerScope.postMessage(
      { id, error: error instanceof Error ? error.message : String(error) },
      []
    )
  }
}
