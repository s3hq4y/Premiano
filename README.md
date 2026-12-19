# Premiano (钢琴下落式音游 · 4K-S / 4K-M / 7K / 12K)

<p align="center">
  <b>基于 Bun + Vue 3 + TypeScript 构建的 4K-S / 4K-M / 7K / 12K 下落式钢琴节奏游戏</b><br>
  融合 osu!(lazer) 选歌美学与经典手机端钢琴音游（如《极品钢琴》）手感
</p>

---

## ✨ 核心特性

- 🎹 **12K 拟真钢琴键盘**
  - 标准钢琴 7 白键 + 5 黑键错落立体排布与 1:1 垂直对齐落键轨道。
  - **默认键位**：白键为 `z x c v b n m`，黑键为 `s d g h j`。
  - 支持键盘可视化自由改键，内置按键互换防冲突机制，支持一键恢复默认。
- ⚡ **滚动速度与下落用时实时显示**
  - 自由调节音符掉落速度，实时呈现音符从出现到抵达判定线的精确用时（ms，如 `750ms`、`550ms`、`380ms`）。
- 🎼 **MIDI 智能导入与跨八度映射**
  - 支持直接拖拽或点击上传任意 `.mid` / `.midi` 谱面。
  - **跨八度映射机制**：所有八度音名自动映射到对应的 12 个音轨（C ~ B），相近时值的同音名音符自动合成和弦。
  - **真实音高保留**：敲击时基于 Web Audio 合成器播放 MIDI 原始音高与动态力度，跨八度敲击同一按键声音高度还原。
- 🎶 **内置谱面**
  - **《12K Chromatic & Octave Test》**：12 键可用性全校准曲，覆盖全半音阶、黑白键交替、同轨跨八度与长按和弦。
  - **《Für Elise (致爱丽丝)》**：含「Simple Piano 简易单音版」与「Two-Hand 双手伴奏版」两个难度。
- 🎨 **osu!(lazer) 选歌大厅**
  - 全屏背景自适应渲染、左侧谱面信息与本地排行榜切换、个人最佳高亮。
  - 右侧弧形曲目轮播列表、彩虹渐变难度星级滑块、曲名/BPM/星级实时排序与搜索。
- 🛠️ **模组与结算**
  - 支持 **AutoPlay**、**NoFail**、**Mirror** 等 19 项布尔模组，以及多压、短间隔自动演奏转换开关。
  - 新增「自定义」参数栏与统一 `AppRangeSlider` 样式，多压上限、短间隔阈值和判定窗口倍率集中调整。
  - 包含判定统计（MAX / 300 / 200 / 100 / 50 / MISS）、准确率、连击数、评级判定及本地成绩记录。
- 🕹️ **多模式与难度重算**
  - 4K-S（楼梯映射，`pc % 4` 落列）、4K-M（相邻三音分组）、7K、12K 四种模式随时切换，键位与键盘布局随模式切换并持久化。
  - 自动演奏音符（和弦削减 + 密集琶音）不计入击打数与难度星级；难度名、星级、单点/长条数按当前模式与模组实时重算。

---

## 🚀 快速上手

### 环境要求
- [Bun](https://bun.sh/) (推荐 `>= 1.1.0`)

### 安装与启动

```bash
# 1. 安装依赖
bun install

# 2. 启动开发服务器
bun run dev

# 3. 运行核心逻辑与几何布局单元测试
bun test

# 4. 构建生产产物
bun run build
```

---

### ☁️ 部署到 Cloudflare Workers

本项目为纯前端应用，采用 **Workers Static Assets** 托管（无 Worker 脚本），`dist/` 直传。

- 一键构建并部署：`bun run deploy`（需 Node ≥ 22.19；`scripts/deploy.ps1` 自动探测 nvm 中满足版本的 Node 并前置会话级 PATH，参数透传）
- 首次部署前登录（浏览器授权）：`bunx wrangler login`
- 配置文件：`wrangler.jsonc`（assets-only，SPA 回退）
- 线上地址：<https://premiano.s9y.workers.dev>

---

## 📂 项目结构

```text
Premiano/
├── docs/                 # 项目文档（架构、玩法、模组、导入、音频、UI、存储、测试、变更日志）
├── public/               # 内置曲库清单 builtin_manifest.json 与转换后的 MIDI
├── reference/            # 选歌参考图与初始需求规格（不入库）
├── scripts/              # 极品钢琴 .pm 解析与内置曲库批量生成脚本
├── src/
│   ├── config/           # 键位、判定窗口、模式、音频包络等外置配置
│   ├── data/             # 仓库内置校准谱面 (12K 测试曲 & 致爱丽丝)
│   ├── engine/           # Web Audio 钢琴音色合成器、MIDI 解析、内置曲库懒加载
│   ├── types/            # 领域类型定义
│   ├── utils/            # 乐理与键盘几何、谱面削减、运行时谱面、封面、存储
│   ├── components/
│   │   ├── SongSelectView.vue  # osu!lazer 风格选歌大厅
│   │   ├── GameplayView.vue    # 下落式游玩引擎（4K-S/4K-M/7K/12K）
│   │   ├── ModSelectView.vue   # 模组分类、转换开关与自定义参数栏
│   │   ├── AppRangeSlider.vue  # 统一渐变滑杆组件
│   │   ├── SettingsModal.vue   # 改键与速度设置面板（随模式变化）
│   │   └── ResultView.vue      # 结算与评级面板
│   ├── App.vue           # 根组件（屏幕路由与全局状态）
│   └── main.ts           # 入口
└── tests/                # Bun 单元测试套件
```

---

## 📚 文档

项目文档位于 [`docs/`](./docs/README.md)，涵盖架构、领域模型、配置、游玩引擎、模组、MIDI 导入、音频、UI、存储、测试与变更日志。

---

## 📄 License

MIT

