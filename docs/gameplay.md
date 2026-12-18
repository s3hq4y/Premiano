# 游玩引擎

## 谱面运行时管线

`buildRuntimeChart(difficulty, song, mode, mods)`（`src/utils/chartRuntime.ts`）：

1. **模式映射** `mapNotesToMode`：`12K` 直接返回；`4K-S`/`4K-M`/`7K` 用 `mapPitchClassToColumn(mode, lane)` 改写 `lane`（`lane` 即音高类）。返回新数组，不修改源。映射规则：`7K` 黑键并入相邻白键；`4K-M` 相邻三音一列（`floor(pc/3)`）；`4K-S` 楼梯式轮流落列（`pc % 4`，列为 C E G# / C# F A / D F# A# / D# G B）。
2. **同列和弦合并** `mergeColumnChords(mapped, CHORD_MERGE_WINDOW_MS)`（仅非 12K）：4K-S / 4K-M / 7K 把多个音高类压到同一列后，同一列内落在和弦窗口内的音符会合并为一个多音高音符（`midiNotes` 合并排序、力度与时长取最大），使一次按键覆盖整个和弦；12K 不做此步。
3. **同列重叠截断** `normalizeColumnOverlaps(mapped, CHORD_MERGE_WINDOW_MS, 55, HOLD_NOTE_MIN_DURATION_MS)`：
   - 先克隆全部音符再按时间排序，避免污染源谱面。
   - 按列记录上一个音符；若其 `durationMs > 0` 且新音符落在 `prev.timeMs + prev.durationMs + gapMs` 内，则把前一个长条截短为 `cut = n.timeMs - prev.timeMs - gapMs`；`cut < minHoldMs` 时退化为 `durationMs = 0`（单点），**不删除音符**。
4. **难度削减** `applyChartModifiers(normalized, { chordLimit, chordWindowMs, arpeggioThresholdMs, beatMs })`：
   - `chordLimit`：模组为 `-1` 时取 `GAME_MODE_CONFIG[mode].defaultChordLimit`；`0` 表示不限/关闭多压，`arpeggioThresholdMs = 0` 表示关闭短间隔自动演奏。
   - `beatMs = 60000 / max(20, song.bpm)`。
   - 内部先 `reduceChords`（多押削减），再 `extractAutoArpeggios`（短间隔自动演奏，`ARPEGGIO_SUBDIVISION = 4`，即每 16 分音符保留一个玩家音；`chordToleranceMs` 传入和弦窗口以保留同和弦音符）。
   - 被削减的音符进入 `autoNotes`。
5. **统计**：仅对 `playerNotes` 统计 `tapCount`（`durationMs === 0`）、`holdCount`、`totalUnits`（长条 2，`holdOff` 时 1）。
6. **星级**：`estimateStarRating(playerNotes, max(4000, song.durationMs))`，公式 `clamp(1.0, 9.9, 0.9 + avgNps*0.42 + peakNps*0.18)`；`avgNps = notes.length / max(4, totalMs/1000)`，`peakNps` 为任意 1 秒滑动窗口内音符数最大值。
7. **难度名**：`formatDifficultyName(name, mode)` → `[模式] ${stripModePrefix(name)}`，`stripModePrefix` 去除 `[12K]`、`[4K-S]` 等前缀。

> 自动演奏音符（`autoNotes`）不计入 `judgmentCounts` 与 `totalUnits`，因此不计入准确率与分数。

## 游玩初始化

`GameplayView.initRun()`：

- 调用 `buildRuntimeChart`，把 `difficultyName`、`starRating`、`totalUnits` 写入 `runtimeDifficultyName / runtimeStarRating / runtimeUnits`。
- 速度倍率 `speedRate`：`DoubleTime`/`Nightcore` → 1.5；`HalfTime`/`Daycore` → 0.75；否则 1。所有音符时间与音频时长按 `1/speedRate` 缩放。
- 音高偏移 `pitchShift`：`Nightcore` +3、`Daycore` -3，`shiftMidis` 钳制到 21..108。
- `holdOff`：运行时 `durationMs` 置 0，但 `audioDurationMs` 保留原长条时长。
- 玩家音符 `autoOnly=false`，自动音符 `autoOnly=true`，合并后按时间排序。
- `backgroundNotes` 取 `difficulty.backgroundNotes`，同样按时间缩放与移调。

## 判定

- 按键按下 `handleLanePress`：在 `MISS` 窗口内（乘 `windowScale`）寻找同列、未命中、非 `autoOnly` 的最近音符；命中则按 `judgeDelta(abs)` 判定，播放音符（长条播放 `audioDurationMs + 180ms`，单点 `DEFAULT_TAP_DURATION_MS`），若为长条且判定非 MISS 则进入 `holding`。无候选时播放 `getModeColumnFallbackMidi + pitchShift` 的空白音。
- `windowScale`：`HardRock` ×0.75，`DifficultyAdjust` ×`difficultyAdjustWindowScale`，最终钳制到 0.25..2。
- 长条释放 `handleLaneRelease`：若 `NoRelease` 则直接返回；否则对处于 `holding` 的长条计算剩余时间 `remaining = endMs - now`：
  - `remaining <= w('200')`：`remaining <= w('300')` 记 MAX，否则 300
  - `remaining <= w('MISS') + 90`：记 100
  - 否则记 MISS
- 自动 MISS：`tick` 中玩家音符超过 `MISS` 窗口未击打即记 MISS；长条未完成在 `finalizeRemainingNotes` 中补记 MISS。
- 长条到点自动完成：`tick` 中 `holding` 且 `judgeTime >= timeMs + durationMs` 记 MAX。

## 计分与准确率

- `totalJudged` = 六种判定计数之和（仅玩家判定）。
- `accuracy = 100 * Σ(count * ACC_WEIGHT) / totalJudged`，无判定时为 100%。
- `score = round(Σ(count * SCORE_WEIGHT) / max(1, totalUnits) * 1,000,000)`。
- 长条在 `totalUnits` 中占 2，对应两次判定（按下时的头判与释放/到点完成时的尾判），分子分母口径一致；`holdOff` 时长条退化为单点，`totalUnits` 计 1。

## 自动演奏

- **AutoPlay / Cinema 模组**（`effectiveAuto`）：全部音符（含 `autoNotes`）按时间自动击打，记 MAX；与自动填充音一致，仅点亮键盘绿色光效 `autoFlashLanes`，**不点亮轨道光效**（`pressedLanes` 仅由玩家按键控制），长条到点记第二次 MAX。
- **自动填充音**（`autoOnly && !effectiveAuto`）：
  - 到点时播放声音，力度 × `BACKGROUND_PLAYBACK_CONFIG.VOLUME_SCALE`，`voiceKey` 前缀 `arp_`。
  - 仅点亮键盘绿色光效 `autoFlashLanes[lane]`（单点 140ms 后熄灭；长条持续到结束），**不点亮轨道光效**，**不调用 `recordJudgment`**。
  - 长条到点仅 `releaseVoice`，不记判定。
- `visibleNotes` 跳过 `autoOnly`，因此自动音符不显示下落。

## 失败与中止

- `SuddenDeath`：MISS 即 `finishGame(false, true)`。
- `Perfect`：非 MAX 即 `finishGame(false, true)`。
- `NoFail`：`recordJudgment` 中不触发中止，最终 `passed` 强制为 true。
- `finishGame` 用 `finalizing` 标志允许 `finalizeRemainingNotes` 内的 `recordJudgment` 生效，结束后 `finishedEmitted = true`，`tick` 立即返回。

## 结算对象

`finishGame` 传入 `ResultView` 的 `difficulty` 为浅拷贝：模式化 `name`、重算 `starRating`、`tapCount`、`holdCount`。

## 视觉

- `noteOpacity`：`Flashlight` 仅 82% 之后显现；`Hidden` 70% 后渐隐；`FadeIn` 50% 后渐显；否则恒 1。
- `Mirror` 通过 `getModeKeyboardLayout(mode, true)` 翻转轨道与键帽几何。
- `Cover` 在判定线附近渲染 `.cover-overlay`。
- `Cinema` 给根元素加 `.cinema` 类。
- 和弦/长条显示 `midiToNoteName` 拼接的 `pitchTag`（受 `showNotePitchTag` 控制）。

## 暂停与重试

- `ESC` 或按钮暂停：`audioEngine.stopAll()`，清空 `pressedLanes`，把未来 `backgroundNotes.played` 与未来 `autoOnly` 音符状态重置。
- `retry()` 重新 `initRun()`。
