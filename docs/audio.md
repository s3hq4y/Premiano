# 音频

## 钢琴合成（`src/engine/pianoSynth.ts`）

- `synthesizePianoNoteSamples(midiNote, durationSec, sampleRate)`：按 `AUDIO_CONFIG` 合成钢琴单音波形，包含多个谐波（`HARMONIC_COUNT`）、击弦点比例（`STRIKE_POINT_RATIO`）、立体声扩展（`STEREO_SPREAD`）、高音无制音器释放（`HIGH_NOTE_DAMPERLESS_MIDI` / `HIGH_NOTE_RELEASE_SEC`）等参数。
- `generateHallImpulseChannels(sampleRate)`：生成双通道混响脉冲响应（`REVERB_DECAY_SEC`、`REVERB_PRE_DELAY_SEC`）。

## 音频引擎（`src/engine/audioEngine.ts`）

单例 `audioEngine = new PianoAudioEngine()`。主要方法：

| 方法 | 说明 |
| --- | --- |
| `unlock()` | 浏览器用户手势后恢复 `AudioContext` |
| `setMasterVolume(v)` | 设置主音量 |
| `playNotes(midiNotes, velocity, durationMs, voiceKey?, delaySec?)` | 播放一个或多个音高；返回 `voiceKey`；复音上限 `MAX_POLYPHONY`，超限时淘汰最旧声部；同一 `voiceKey` 会先停止旧声部 |
| `releaseVoice(voiceKey)` | 提前释放指定声部 |
| `prewarmNotes(midiNotes)` | 分批预合成/预热采样（`PREWARM_BATCH_SIZE`、`PREWARM_INTERVAL_MS`） |
| `cancelPrewarm()` | 取消预热任务 |
| `playUiClick()` | UI 点击音 |
| `stopAll()` | 停止全部声部 |
| `getCurrentTimeMs()` | 当前音频时钟 |

## 预热

`GameplayView` 挂载时调用 `audioEngine.unlock()` 后，把当前谱面全部音符音高与当前模式各列的 `fallbackMidi`（经移调）传入 `prewarmNotes`，减少首次击打延迟。

## 背景音调度

- `backgroundNotes` 在 `tick` 中按 `LOOKAHEAD_MS` 提前调度；延迟播放用 `delaySec`。
- 背景音与自动填充音的力度均乘以 `BACKGROUND_PLAYBACK_CONFIG.VOLUME_SCALE`（0.72）。

## 声音时长约定

- 单点：`AUDIO_CONFIG.DEFAULT_TAP_DURATION_MS`（520ms）。
- 玩家长条：`audioDurationMs + 180ms`。
- 自动音符长条：`audioDurationMs + 160ms`。
- 空白击打音：280ms。
