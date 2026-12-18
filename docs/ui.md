# UI 组件

## App.vue

- 屏幕路由：`select` / `playing` / `result`。
- 全局状态：`settings`、`mods`、`importedSongs`、`builtinSongs`、`scores`、`playCounts`、`selectedSongId`、`selectedDifficultyId`、`lastResult`、`toastMessage`。
- 关键方法：`handleSelectSong`（含内置曲懒加载）、`startPlay`、`handleFinishGameplay`（保存成绩）、`handleUpdateSettings`、`handleUpdateApproachMs`、`handleUpdateGameMode`（重置键位并 toast）、`handleImportMidiFiles`、`handleDeleteImportedSong`、`handleClearAllData`、`loadFullBuiltinLibrary`。
- 覆盖层：`ModSelectView`（`modsOpen`）、`SettingsModal`（`settingsOpen`）。

## SongSelectView.vue

- props/emits 见 `architecture.md`。
- 顶部：设置按钮、模式切换按钮组（`GAME_MODE_ORDER`）、导入 MIDI。
- 左侧面板：曲目信息、模式化难度名、按 `buildRuntimeChart` 重算的星级/单点/长条、`按键数量 = GAME_MODE_CONFIG[mode].columnCount`、准度要求、掉落速度控制；标签页为排行榜与详情。
- 详情页：谱面说明（`selectedSong.description || modeDescription`）与当前模式键位预览（白键/黑键由 `getModeKeyboardLayout` 推出）。
- 右侧：搜索、星级筛选、排序/来源下拉、弧形曲目轮播（`updateCardCurve` 依滚动位置计算缩进）、子难度卡片（模式化名称/星级/音符数来自 `difficultyDisplays`）。
- 底部：导入、模组、随机、设置、PLAY 圆钮（`{{ settings.gameMode }} START`）。

## GameplayView.vue

- props：`song`、`difficulty`、`settings`、`mods`；emits：`finish`、`exit`。
- HUD：暂停按钮、曲名、模式徽章、模式化难度名、下落用时、进度条与时间、分数（Accuracy Challenge 时隐藏）、准确率。
- 舞台：轨道列（`keyboardLayout`）、下落音符（单点/长条）、判定反馈、钢琴键区（`whiteKeyItems` / `blackKeyItems`），键帽显示音名与键位标签。
- 键盘事件：`keydown`/`keyup` 映射到 `keyToLane`；空格映射为 `space`；`Escape` 暂停。
- 暂停覆盖层：继续、重试、返回选歌、音量显示。
- 自动填充音键帽使用 `.auto` 绿色样式（`.piano-white-key.auto`、`.piano-black-key.auto` 及模式覆写）。

## AppRangeSlider.vue

- 可复用滑杆组件，支持 `modelValue` / `update:modelValue`、最小最大值与步进、禁用状态、自定义强调色、标签、当前值和两端说明。
- 使用渐变进度轨道、圆形滑块和 focus-visible 样式；同时适配 WebKit 与 Firefox。
- 模组「自定义」参数、设置页速度、主音量和音频延迟均使用它。选歌页的彩虹星级筛选保留为独立特殊样式。

## ModSelectView.vue

- 五个区域：难度削减、难度提升、自动化、转换、自定义。
- 布尔模组点击切换；速度类互斥。
- 转换中的 Chord Reduction / Auto Arpeggio 是开关卡片，参数分别由 `chordLimit`（-1..4）和 `arpeggioAutoMs`（0..300 步进 10）承载。
- 自定义栏只显示已启用的可调项：Difficulty Adjust 窗口倍率、多压上限和短间隔阈值。
- `resetAll()` 恢复全部默认值；按钮文案为「重置」。

## SettingsModal.vue

- 键位编辑器随 `settings.gameMode` 变化：`modeLayout = getModeKeyboardLayout(mode, false)`；12K 为钢琴黑白键布局（黑键按 `offsetMap` 定位在相邻白键间隙），7K / 4K-M / 4K-S 为等分白键。
- 点击键位进入监听，按任意键绑定；与已有键位冲突时自动互换并提示；`Escape` 取消监听或关闭面板。
- 恢复默认键位：`GAME_MODE_CONFIG[gameMode].defaultKeys`。
- 速度设置：滑块（`approachTimeMs`）与预设（1100/850/750/550/380ms），实时显示速度评分与像素速度。
- 主音量、音频偏移、`showKeyLabels`、`showNotePitchTag`。
- 数据管理：二次确认后 `emit('clearData')`。

## ResultView.vue

- 显示模式化难度标签、曲名、评级圆环、最终分数（Accuracy Challenge 时显示准确率）、准确率、最大连击、启用模组、六项判定统计。
- 按钮：返回选歌、再次挑战。
