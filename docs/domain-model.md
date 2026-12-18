# 领域模型

类型集中定义于 `src/types/game.ts`，运行时扩展结构定义于对应工具/组件文件。

## 基础类型

- `LaneIndex = 0 | 1 | ... | 11`：12 轨固定索引，音名顺序 C, C#, D, D#, E, F, F#, G, G#, A, A#, B。
- `GameMode = '4K-S' | '4K-M' | '7K' | '12K'`（`4K-S` 为楼梯映射，`pc % 4` 落列；`4K-M` 为相邻三音分组）。
- `JudgmentType = 'MAX' | '300' | '200' | '100' | '50' | 'MISS'`。
- `GradeType = 'SS' | 'S' | 'A' | 'B' | 'C' | 'D'`。

## LaneDefinition

描述 12K 单轨：`index`、`pitchClass`、`isBlack`、`defaultKey`、`fallbackMidi`（60..71）、`accentColor`。`LANES_12K` 为 12 项固定表。

## ChartNote

谱面音符：

| 字段 | 说明 |
| --- | --- |
| `id` | 音符唯一标识 |
| `lane` | 轨道索引（导入时由 `midiToLane` 依音高类得出，多模式运行时再映射） |
| `timeMs` | 相对曲目起点的时间（含 `LEAD_IN_MS`） |
| `durationMs` | 长条时长；`0` 表示单点 |
| `midiNotes` | 真实 MIDI 音高数组，和弦合并后含多个音高；敲击按此发声 |
| `velocity` | 力度 0..1 |

## SongDifficulty

`id`、`name`（通常带 `[12K]` 前缀）、`mapper`、`starRating`、`od`、`notes`、`backgroundNotes?`（仅供自动播放的背景音轨，如分轨难度中其余轨道）、`tapCount`、`holdCount`。

## SongItem

`id`、`title`、`artist`、`sourceType`（`'builtin' | 'imported'`）、`statusLabel`、`bpm`、`durationMs`、`playCount`、`favoriteCount`、`coverSvgDataUrl`、`accentColor`、`description?`、`builtinMidiFile?`（内置曲库懒加载标记）、`officialStar?`、`difficulties`。

## ScoreRecord

`id`、`songId`、`difficultyId`、`playerName`、`countryCode`、`score`、`accuracy`、`maxCombo`、`grade`、`judgments`、`mods`（启用模组名称数组）、`playedAt`。

## ModState

布尔模组字段：`autoPlay`、`noFail`、`mirror`、`holdOff`、`halfTime`、`daycore`、`noRelease`、`hardRock`、`suddenDeath`、`perfect`、`doubleTime`、`nightcore`、`fadeIn`、`hidden`、`cover`、`flashlight`、`accuracyChallenge`、`cinema`、`difficultyAdjust`。
数值字段：`difficultyAdjustWindowScale`（默认 1）、`chordLimit`（默认 -1 = 按模式默认；界面用 0 表示不限/关闭多压）、`arpeggioAutoMs`（默认 100；0 = 关闭短间隔自动演奏）。

## GameSettings

`gameMode`（默认 `12K`）、`keyBindings`（长度随模式列数）、`approachTimeMs`（默认 750）、`masterVolume`（默认 0.78）、`audioOffsetMs`（默认 0）、`showKeyLabels`、`showNotePitchTag`。

## GameplayResult

`GameplayResult`：`song`、`difficulty`（结算时为模式化浅拷贝）、`score`、`accuracy`、`maxCombo`、`grade`、`judgments`、`mods`、`passed`。

## 运行时结构

### RuntimeChart（`src/utils/chartRuntime.ts`）

| 字段 | 说明 |
| --- | --- |
| `playerNotes` | 玩家需击打的音符 |
| `autoNotes` | 自动填充音符（和弦削减 + 密集琶音） |
| `tapCount` / `holdCount` | 仅统计 `playerNotes` |
| `totalUnits` | 计分单位数：单点 1，长条 2（`holdOff` 时 1） |
| `starRating` | 基于 `playerNotes` 重算 |
| `difficultyName` | `[模式] 名称` |

### RuntimeNote（`GameplayView.vue`）

`ChartNote` 扩展：`hit`、`missed`、`holding`、`holdCompleted`、`autoOnly`、`voiceKey?`、`audioDurationMs`（长条真实音频时长，`holdOff` 时仍保留）。

### RuntimeBackgroundNote

`ChartNote` 扩展 `played`，用于自动播放的背景音。

### PianoKeyGeometry（`src/utils/musicTheory.ts`）

`lane`、`isBlack`、`laneLeftPct`、`laneWidthPct`（轨道几何，连续铺满 0..100%）、`keyLeftPct`、`keyWidthPct`（键帽几何）、`pitchClass`。

### ChartModifierResult / ChartModifierOptions

选项：`chordLimit`、`chordWindowMs`、`arpeggioThresholdMs`、`beatMs`。
结果：`playerNotes`、`autoNotes`、`reducedChordCount`、`autoArpeggioCount`。

### chartModifier 导出函数

`normalizeColumnOverlaps`、`mergeColumnChords`（同列和弦合并，4K-M/7K 重映射后使用）、`reduceChords`、`extractAutoArpeggios`、`applyChartModifiers`。

### MidiSongOptions

`id`、`title`、`artist` 及可选 `sourceType`、`statusLabel`、`description`、`officialStar`、`playCount`、`favoriteCount`。

### BuiltinManifestEntry（`src/engine/builtinLibrary.ts`）

`id`、`title`、`artist`、`category`、`bpm`、`star`、`durationSec`、`noteCount`、`trackCount`、`file`。

### CoverOptions

`title`、`subtitle`、`primaryColor`、`secondaryColor`、`seed`。
