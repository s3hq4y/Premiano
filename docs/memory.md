# 项目维护记忆

更新于 2026-12-19。

## 模组页面约定

- `ModSelectView.vue` 使用四个模组分类加一个「自定义」栏：难度削减、难度提升、自动化、转换、自定义。
- 所有可调模组参数集中在「自定义」；只显示已启用的可调项。
- 「转换」中的 Chord Reduction（CP）和 Auto Arpeggio（AR）是开关卡片，不是滑杆。
- 不新增模组状态字段：`chordLimit = 0` 表示不限/关闭多压，`arpeggioAutoMs = 0` 表示关闭短间隔自动演奏；默认的 `-1` 和 `100` 保持不变。
- `activeCount` 包括两张转换开关；「重置」恢复默认参数，不改变默认玩法。

## 滑杆组件约定

- 统一入口是 `src/components/AppRangeSlider.vue`，使用 `modelValue` / `update:modelValue`。
- 模组自定义参数以及设置页的下落速度、主音量、音频延迟都使用它。
- 样式为渐变进度轨道、圆形滑块、数值标签、禁用和键盘焦点状态；选歌页彩虹星级筛选仍保留独立样式。

## 维护流程

- 源码行为或 UI 结构变化后，同步 `docs/mods.md`、`docs/ui.md`、`docs/configuration.md`、`docs/domain-model.md` 和 `docs/changelog.md`。
- 本地验证使用 `bun run typecheck`、`bun test`、`bun run build`；临时验证副本若缺少 `public/builtin_manifest.json`，应区分环境导致的测试失败，不能直接判定代码回归。

## 2026-12-19 验证记录

- 远端 `bun run build` 通过（包含 `vue-tsc --noEmit` 与生产构建）。
- 远端 `bun test`：22 pass、0 fail。
