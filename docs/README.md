# Premiano 文档

Premiano 是一款 12K 钢琴下落式音游：选歌页借鉴 osu!(lazer) 的美学，游玩手感对齐手机端钢琴音游，支持 4K-S / 4K-M / 7K / 12K 四种模式、MIDI 导入与丰富的模组系统。

## 文档地图

| 文档 | 内容 |
| --- | --- |
| [architecture.md](./architecture.md) | 技术栈、目录结构、运行时数据流、组件事件契约、模块依赖 |
| [domain-model.md](./domain-model.md) | 领域类型、运行时数据结构、几何与解析接口 |
| [configuration.md](./configuration.md) | 全部外置常量、判定与权重表、默认设置、存储键 |
| [gameplay.md](./gameplay.md) | 谱面运行时管线、模式映射、判定与计分、长条、自动演奏、视觉 |
| [mods.md](./mods.md) | 模组清单、转换开关与自定义参数 |
| [midi-import.md](./midi-import.md) | MIDI 解析管线、内置曲库懒加载、PM 转换脚本 |
| [audio.md](./audio.md) | 钢琴音色合成器与音频引擎 |
| [ui.md](./ui.md) | 各 Vue 组件的职责、props/emits 与交互 |
| [storage.md](./storage.md) | localStorage 数据结构与读写规则 |
| [testing.md](./testing.md) | 测试套件、常用命令与开发流程约定 |
| [changelog.md](./changelog.md) | 提交历史与功能演进 |
| [memory.md](./memory.md) | 项目维护记忆、UI 约定与验证流程 |

## 快速命令

~~~bash
bun install        # 安装依赖
bun run dev        # 启动开发服务器
bun run typecheck  # vue-tsc 类型检查
bun test           # 运行 Bun 单元测试
bun run build      # 类型检查 + 生产构建
bun run preview    # 预览构建产物
~~~

## 文档维护原则

- 文档只记录源码中可验证的事实；常量数值以 `src/config/gameConfig.ts` 为唯一事实来源。
- 行为变更时同步更新对应文档与 [changelog.md](./changelog.md)。
- 新增模组/模式时，按 `configuration.md` → `gameplay.md` / `mods.md` → `ui.md` 的顺序更新。
