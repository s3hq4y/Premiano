# 变更日志

按时间倒序记录主要功能演进。完整提交见 `git log`。

## 未发布 — 模组自定义参数栏与统一滑杆

- `ModSelectView.vue` 扩展为五个区域：难度削减 / 难度提升 / 自动化 / 转换 / **自定义（Custom Parameters）**。
- 所有可调模组滑杆集中到「自定义」；Difficulty Adjust 窗口倍率、多压上限和短间隔自动演奏阈值按已启用状态显示。
- 多压（Chord Reduction / CP）与短间隔自动演奏（Auto Arpeggio / AR）在「转换」中改为开关卡片，复用现有 `chordLimit` / `arpeggioAutoMs` 数值，不新增状态字段或改变默认玩法。
- 新增 `AppRangeSlider.vue`：渐变进度轨道、圆形滑块、数值标签、禁用与键盘焦点状态，兼容 WebKit / Firefox。
- 设置页的下落速度、主音量和音频延迟也接入统一滑杆；选歌页彩虹星级筛选保留独立样式。
- 同步更新 `docs/mods.md`、`docs/ui.md`、`docs/configuration.md`、`docs/domain-model.md`、`docs/architecture.md`、`docs/gameplay.md`、`docs/memory.md` 与 README。
- 远端 `bun run build` 通过；`bun test` 为 22 pass / 0 fail。

## 未发布 — 4K-S 楼梯映射模式与 4K 更名

- 新增 `4K-S` 模式：12 个音高类按 `pc % 4` 轮流落入 4 列（C E G# / C# F A / D F# A# / D# G B），与现有 `4K-M` 相邻三音分组的映射并存。
- 原 `4K` 分组模式更名为 `4K-M`；模式切换顺序调整为 `4K-S`、`4K-M`、`7K`、`12K`，旧存档中的 `4K` / `4K-STAIR` 自动迁移。
- `GameMode`、`GAME_MODE_ORDER`、`GAME_MODE_CONFIG` 增加 `4K-S`（4 列、默认键位 `d f j k`、`layoutStyle: 'flat4'`、`defaultChordLimit: 0`）。
- `mapPitchClassToColumn` 支持 `4K-S`；`getModeColumnPitchClass` 返回 C/C#/D/D#；`stripModePrefix` 兼容 `[4K-S]` 前缀。
- 选歌页模式说明补充楼梯映射描述。
- 新增 3 项测试（映射、难度名前缀、同列和弦合并），共 22 项通过。

## 未发布 — 自动演奏光效统一

- AutoPlay / Cinema 全自动分支不再点亮轨道光效（`pressedLanes` 仅由玩家按键控制），改为与自动填充音一致的键盘绿色光效 `autoFlashLanes`。
- 自动填充音长条在持续期间保持键盘绿光，到点后熄灭；单点仍 140ms 后熄灭。
- 删除重复的 `.piano-black-key.auto` 规则。

## 7f8e80f — 4K-M/7K 同列和弦合并

- 修复 4K-M/7K 模式多个音高类压入同一列后未重新合并、导致一次按键只能命中其中一个其余判 MISS（观感上像自动演奏抢判定）的问题。
- `chartModifier.ts` 新增 `mergeColumnChords(notes, chordWindowMs)`：同列和弦窗口内的音符合并为多音高音符，不修改源数据。
- `buildRuntimeChart` 在非 12K 模式先执行 `mergeColumnChords` 再执行 `normalizeColumnOverlaps`。
- 新增两项测试（19 项通过）。

## 9f56dd6 — 文档系统

- 新增 `docs/` 文档体系：架构、领域模型、配置、游玩引擎、模组、MIDI 导入、音频、UI、存储、测试、变更日志。
- 根 README 同步标题、特性、项目结构与文档入口。

## 950db30 — 模式化难度重算与自动演奏视觉收尾

- 新增 `src/utils/chartRuntime.ts`：
  - `buildRuntimeChart(difficulty, song, mode, mods)` 统一产出运行时谱面：模式映射 → 同列重叠截断 → 和弦削减与密集琶音自动演奏 → 仅基于玩家音符统计 `tapCount/holdCount/totalUnits` → 重算星级 → 模式化难度名。
  - `estimateStarRating`、`stripModePrefix`、`formatDifficultyName`、`mapNotesToMode`。
- `src/utils/chartModifier.ts`：
  - 新增 `normalizeColumnOverlaps(notes, chordWindowMs, gapMs, minHoldMs)`：保守截断同列重叠长条，不足最小长条时长时退化为单点；克隆音符，不污染源数据。
  - `extractAutoArpeggios` 支持 `chordToleranceMs` 以保留同和弦音符。
- `GameplayView.vue`：
  - 改用 `buildRuntimeChart`；`autoOnly` 音符在非全自动时只发声并点亮键盘绿色光效 `autoFlashLanes`，不记判定、不点亮轨道、不计入 `totalUnits`。
  - `initRun` 记录 `runtimeDifficultyName / runtimeStarRating / runtimeUnits`。
  - 结算传入模式化 `difficulty`（名称、星级、单点/长条计数）。
  - 键盘键帽新增 `.auto` 绿色样式（含 7K/4K-M 覆写）。
- `SongSelectView.vue`：
  - 难度名、星级、单点/长条计数、子难度卡片、`按键数量`、`PLAY` 文案、详情键位预览与说明均按 `settings.gameMode` 与模组实时重算。
  - 移除 `LANES_12K` 直接引用，改用 `GAME_MODE_CONFIG` 与 `getModeKeyboardLayout`。
- 测试新增 `normalizeColumnOverlaps` 与 `buildRuntimeChart` 用例，共 17 项通过。

## 0135c97 — 节拍密度基准

- `ARPEGGIO_SUBDIVISION` 改为 4：短间隔自动演奏每 16 分音符保留一个玩家音。

## 193be17 — 多模式与谱面削减

- 新增 4K-S / 7K / 12K 模式，选曲页左上角切换并持久化；切换时重置键位为新模式默认。
- 12K 默认最多双押（`defaultChordLimit = 2`），超限音符转自动演奏。
- 短间隔连续音符自动演奏（默认 100ms，模组可调）。
- 7K（黑键映射到中间五个白键）、4K-M（12 音分 4 组）独立键盘样式与键位。
- 新增 `chartModifier.ts`：`reduceChords`、`extractAutoArpeggios`、`applyChartModifiers`。
- `musicTheory.ts` 新增 `mapPitchClassToColumn`、`getModeColumnPitchClass`、`getModeColumnFallbackMidi`、`getModeKeyboardLayout`、`getModeKeyBindings`。
- `ModSelectView` 新增多押上限与短间隔自动演奏滑杆；`SettingsModal` 随模式切换键位编辑；`storage.ts` 按模式校验键位长度。

## 84fae7f — 模组套件收尾

- 修复 No Release 立即完成长条缺陷。
- 修复 Sudden Death / Perfect 中断后继续判定（`finalizing` 标志、`finishedEmitted` 门控）。
- 移调预热、Accuracy Challenge 结算显示。
- 扩展模组：HoldOff、HalfTime、Daycore、NoRelease、HardRock、SuddenDeath、Perfect、DoubleTime、Nightcore、FadeIn、Hidden、Cover、Flashlight、AccuracyChallenge、Cinema、DifficultyAdjust。

## 更早

- 初始实现：12K 钢琴下落式玩法、osu!(lazer) 选歌大厅、MIDI 导入与跨八度映射、Web Audio 钢琴音色合成、本地排行榜与设置存储。
- 内置"极品钢琴"曲库：APK 资产批量转换为 MIDI 与 `builtin_manifest.json`（4801 首）。
