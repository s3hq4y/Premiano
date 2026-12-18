# 架构

## 技术栈

- **运行时/包管理/测试**：Bun（`bun install` / `bun run dev` / `bun test` / `bun run build`）
- **框架**：Vue 3 `<script setup>` 单文件组件，TypeScript `strict`，Vite 6
- **MIDI 解析**：`@tonejs/midi`
- **图标**：`lucide-vue-next`
- **音频**：Web Audio API，自行合成钢琴音色（无外部采样）
- **路径别名**：`@/*` → `src/*`（`tsconfig.json` 与 `vite.config.ts` 均配置）

## 目录结构

~~~
Premiano/
├── index.html                  # 入口 HTML
├── package.json                # 脚本与依赖
├── vite.config.ts              # Vue 插件 + @ 别名
├── tsconfig.json               # strict、@/* 路径
├── public/
│   ├── builtin_manifest.json   # 内置曲库清单（约 4801 首）
│   └── builtin_midis/          # 由 PM 转换出的 MIDI 文件
├── scripts/
│   ├── buildBuiltinLibrary.ts  # 从 APK 资产批量生成清单与 MIDI
│   └── convertPmToMidi.ts      # .pm 解析与 MIDI 写出
├── reference/                  # 初始需求与参考素材（不入库）
├── src/
│   ├── main.ts                 # 挂载 App.vue
│   ├── App.vue                 # 屏幕路由（select/playing/result）与全局状态
│   ├── style.css               # 全局样式与 CSS 变量
│   ├── config/gameConfig.ts    # 全部外置常量
│   ├── data/builtinSongs.ts    # 仓库内置校准谱面
│   ├── engine/
│   │   ├── audioEngine.ts      # Web Audio 封装与复音管理
│   │   ├── pianoSynth.ts       # 钢琴波形与混响脉冲合成
│   │   ├── midiImporter.ts     # MIDI → SongItem
│   │   └── builtinLibrary.ts   # 曲库清单加载与懒加载
│   ├── types/game.ts           # 领域类型
│   ├── utils/
│   │   ├── musicTheory.ts      # 乐理、键盘几何、模式映射、键位
│   │   ├── chartModifier.ts    # 重叠截断、和弦削减、密集音符自动演奏
│   │   ├── chartRuntime.ts     # 运行时谱面构建与难度重算
│   │   ├── coverGenerator.ts   # SVG 封面生成与缓存
│   │   └── storage.ts          # localStorage 读写
│   └── components/
│       ├── SongSelectView.vue  # 选歌大厅
│       ├── GameplayView.vue    # 游玩引擎
│       ├── ModSelectView.vue   # 模组分类、转换开关与自定义参数
│       ├── AppRangeSlider.vue  # 统一滑杆组件
│       ├── SettingsModal.vue   # 设置与改键
│       └── ResultView.vue      # 结算
└── tests/premiano.test.ts      # Bun 单元测试
~~~

## 模块依赖

~~~
types ← config ← utils ← engine ← components ← App.vue
~~~

- `types/game.ts` 不依赖任何模块。
- `config/gameConfig.ts` 只依赖类型。
- `utils/*` 依赖 types/config；`engine/*` 依赖 types/config/utils；组件依赖全部下层。
- 组件之间不直接互相引用，统一由 `App.vue` 编排。

## 运行时数据流

1. `main.ts` 挂载 `App.vue`。
2. `App.vue` 初始化：
   - `settings = loadSettings()`、`importedSongs = loadImportedSongs()`、`scores = loadScores()`、`playCounts = loadPlayCounts()`
   - `builtinSongs = getBuiltinSongs()`（仓库内置校准谱）
   - `onMounted`：`audioEngine.setMasterVolume` + `loadFullBuiltinLibrary()`（读取清单并与内置谱按 id 去重合并）
3. 选歌阶段渲染 `SongSelectView`，`allSongs` 为内置 + 导入曲目，并叠加本地游玩次数。
4. `startPlay()`：
   - 若选中的是未载入的内置曲目，先 `hydrateBuiltinSong()` 拉取并解析 MIDI
   - `audioEngine.unlock()`，`incrementPlayCount(song.id)`
   - `screen = 'playing'`
5. `GameplayView` 挂载时 `initRun()` → `buildRuntimeChart(...)` 生成 `playerNotes/autoNotes/统计/星级/模式化名称`，随后以 `requestAnimationFrame` 驱动 `tick`。
6. 结束（曲终或 SuddenDeath/Perfect 中止）→ `emit('finish', GameplayResult)` → `App.handleFinishGameplay` 保存 `ScoreRecord` → `screen = 'result'`。
7. `ResultView` 提供 `retry`（重新 `startPlay`）与 `back`（返回选歌）。
8. `ModSelectView`、`SettingsModal` 为覆盖层，由 `modsOpen` / `settingsOpen` 控制。

## 组件事件契约

| 组件 | props | emits |
| --- | --- | --- |
| `SongSelectView` | songs, selectedSongId, selectedDifficultyId, settings, mods, scores, sessionStartMs, libraryReady, libraryError | selectSong, startPlay, openSettings, openMods, importMidiFiles, deleteImportedSong, update:mods, updateApproachMs, updateGameMode |
| `GameplayView` | song, difficulty, settings, mods | finish, exit |
| `ModSelectView` | mods | update:mods, close |
| `SettingsModal` | settings | update:settings, close, clearData |
| `ResultView` | result | retry, back |

## 状态归属

- **全局持久状态**：`settings`、`importedSongs`、`scores`、`playCounts`（均由 `storage.ts` 读写）。
- **全局会话状态**：`screen`、`selectedSongId`、`selectedDifficultyId`、`mods`、`lastResult`、`toastMessage`。
- **游玩局部状态**：`GameplayView` 内的判定计数、连击、`runtimeNotes`、`pressedLanes`、`autoFlashLanes` 等，随组件销毁释放。

## 开发约定

- 常量、路径、超时一律外置到 `src/config/gameConfig.ts`，不硬编码。
- `multi_edit` 仅修改既有文件；新建文件通过终端写入。
- 复杂任务先立 `PLAN.md`（已在 `.gitignore` 中），完成后删除。
- 不扫描 `node_modules`、`dist` 等依赖/产物目录。
- PowerShell 写文件使用单引号 here-string 避免插值。
