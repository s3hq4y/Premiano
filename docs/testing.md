# 测试与开发流程

## 命令

| 命令 | 说明 |
| --- | --- |
| `bun install` | 安装依赖 |
| `bun run dev` | 启动 Vite 开发服务器 |
| `bun run typecheck` | `vue-tsc --noEmit` |
| `bun test` | 运行 `tests/premiano.test.ts` |
| `bun run build` | 类型检查 + 生产构建 |
| `bun run preview` | 预览构建产物 |

## 测试套件

`tests/premiano.test.ts` 当前分组与用例：

### Premiano 12K core logic
- 内置曲包含 12K 校准曲与致爱丽丝。
- MIDI 跨八度映射到同一 12K 轨道并保留真实 MIDI 音高。
- 钢琴键盘布局 0..100% 连续铺满（正常与镜像）。
- 钢琴合成器波形无爆音且归一化。
- 立体声大厅脉冲响应不相关。

### Premiano 内置曲库（极品钢琴全量导入）
- `builtin_manifest.json` 索引 4801 首并含曲名/作者/星级。
- 导出的内置 MIDI 可解析为 12K 谱面并保留真实音高。

### Premiano multi-mode mapping and chart modifiers
- 7K：白键映射自身，黑键映射到中间白键。
- 4K-M：12 音分 4 组且布局铺满 0..100%；4K-S：`pc % 4` 楼梯映射。
- 键位长度不匹配时回退模式默认键位。
- `reduceChords`：超限时保留低音与次低音。
- `reduceChords`：`limit <= 0` 或未超限时无操作。
- `extractAutoArpeggios`：密集音符每 16 分音符保留一个玩家音。
- `extractAutoArpeggios`：阈值为 0 时关闭。
- `applyChartModifiers`：削减与琶音音符进入 `autoNotes`。
- `normalizeColumnOverlaps`：保守截断且不修改输入。
- `buildRuntimeChart`：重算名称、星级与排除自动音的计数。

## 开发约定

- 常量、路径、超时外置到 `src/config/gameConfig.ts`。
- 不硬编码易变数值；以配置为事实来源。
- 新建文件用终端写入；`multi_edit` 只改既有文件。
- 复杂任务先立 `PLAN.md`（已 gitignore），完成后删除。
- 不遍历 `node_modules`、`dist` 等目录。
- PowerShell 写文件用单引号 here-string，避免 `$` 插值。
- 中文交流，输出简洁、准确、有效。

## 校验清单（提交前）

1. `bun run typecheck` 通过。
2. `bun test` 全绿。
3. `bun run build` 成功。
4. 文档中引用的函数/字段名与源码一致。
5. `PLAN.md` 已删除。
