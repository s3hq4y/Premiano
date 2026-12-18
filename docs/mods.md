# 模组

模组状态由 `ModState` 承载，UI 在 `ModSelectView.vue`，效果在 `GameplayView.vue` 与 `buildRuntimeChart` 中实现。

## 页面结构

模组页由四个模组分类和一个**自定义**栏组成：

1. 难度削减
2. 难度提升
3. 自动化
4. 转换
5. 自定义（Custom Parameters）

布尔模组仍在各分类中点击开关，速度类模组互斥。可调参数统一放在「自定义」栏，只显示当前已启用的可调项；多压和短间隔自动演奏则作为「转换」中的开关卡片。`AppRangeSlider.vue` 提供统一的渐变轨道、圆形滑块、数值提示和禁用状态。

## 分类与列表

### 难度削减

| 名称 | 字段 | 效果 |
| --- | --- | --- |
| No Fail | `noFail` | 失误不中断；结算 `passed` 恒为 true |
| Half Time | `halfTime` | 曲速 ×0.75 |
| Daycore | `daycore` | 曲速 ×0.75 且音高 -3 |
| No Release | `noRelease` | 忽略长条尾判（释放时不做判定） |

### 难度提升

| 名称 | 字段 | 效果 |
| --- | --- | --- |
| Hard Rock | `hardRock` | 判定窗口 ×0.75 |
| Sudden Death | `suddenDeath` | 任一 MISS 立即失败 |
| Perfect | `perfect` | 任一非 MAX 立即失败 |
| Double Time | `doubleTime` | 曲速 ×1.5 |
| Nightcore | `nightcore` | 曲速 ×1.5 且音高 +3 |
| Fade In | `fadeIn` | 音符在 50% 进度后渐显 |
| Hidden | `hidden` | 音符 70% 进度后渐隐 |
| Cover | `cover` | 判定线附近覆盖遮挡 |
| Flashlight | `flashlight` | 仅 82% 进度后可见 |
| Accuracy Challenge | `accuracyChallenge` | 结算突出显示准确率 |

速度类模组互斥：`halfTime` / `daycore` / `doubleTime` / `nightcore` 同时只能开启一个（`ModSelectView.toggle` 自动关闭其它）。

### 自动化

| 名称 | 字段 | 效果 |
| --- | --- | --- |
| Auto | `autoPlay` | 全部音符自动命中并记 MAX，可试听 |
| Cinema | `cinema` | 同自动演奏，隐藏谱面元素 |

### 转换

| 名称 | 字段 | 效果 |
| --- | --- | --- |
| Mirror | `mirror` | 左右翻转轨道与键帽几何 |
| Difficulty Adjust | `difficultyAdjust` | 判定窗口乘以 `difficultyAdjustWindowScale`；最终窗口倍率钳制到 0.25..2 |
| Hold Off | `holdOff` | 运行时把长条变单点，音频时长保留 |
| Chord Reduction（CP） | `chordLimit` | 开启/关闭多压削减；数值在「自定义」中调整 |
| Auto Arpeggio（AR） | `arpeggioAutoMs` | 开启/关闭短间隔自动演奏；数值在「自定义」中调整 |

## 自定义参数与转换开关

### Difficulty Adjust

- `difficultyAdjustWindowScale`：默认 1，UI 范围 0.40..1.60，步进 0.05。
- 只有 `difficultyAdjust` 开启时，窗口倍率滑杆才显示在「自定义」。

### Chord Reduction（多压）

- 转换中的 CP 卡片控制是否启用；关闭时界面使用 `chordLimit = 0`。
- **多押上限** `chordLimit`：`-1` 取模式默认（12K 默认 2，7K / 4K-M / 4K-S 默认 0），`0` 不进行多压削减（与「不限」效果相同），1..4 为上限。
- 超限和弦按音高优先级保留：最低音（根音）→ 最高音（旋律）→ 力度 → 时长 → 时间；被削减音符转为自动演奏。
- 自定义滑杆范围为 -1..4。拖到 0 会关闭转换卡片；重新开启时恢复最近的非零参数（当前面板内）。

### Auto Arpeggio（短间隔）

- 转换中的 AR 卡片控制是否启用；关闭时 `arpeggioAutoMs = 0`。
- 默认 100ms，UI 范围 0..300，步进 10；0 关闭，大于 0 时相邻音符间隔小于阈值会触发自动演奏。
- 每 16 分音符（`beatMs/4`）保留一个玩家音，其余转为自动演奏；同一和弦窗口内的音符保留给玩家。
- 重新开启时恢复最近的非零阈值（当前面板内）。

`ModSelectView.activeCount` 统计所有已开启的布尔模组，以及两张转换开关；默认的多压和短间隔参数保持开启，因此初始数量包含这两项。`resetAll()`（按钮文案为「重置」）恢复全部默认值，不改变运行时的既有默认玩法。

## 与模式的交互

- 切换模式时 `App.handleUpdateGameMode` 会把 `keyBindings` 重置为新模式默认键位。
- `chordLimit = -1` 时不同模式的默认上限不同，因此切换模式会改变削减结果与重算星级。

## 自动演奏模组与自动填充音的差异

- `autoPlay` / `cinema` 为**全自动**：所有音符（含 `autoOnly`）记 MAX，仅点亮键盘绿色光效，不点亮轨道光效。
- 难度削减产生的 `autoOnly` 音符在非全自动时只发声并点亮**键盘绿色光效**，不记判定、不计入 `totalUnits`。
