# MIDI 导入与内置曲库

## 解析管线（`src/engine/midiImporter.ts`）

`parseMidiBufferToSong(buffer, opts)`：

1. 用 `@tonejs/midi` 解析，取首个 tempo 为 `bpm`（缺省 120）。
2. 遍历所有轨道：跳过 `channel === 9` 的打击乐轨；音高超出 `MIN_MIDI_NOTE..MAX_MIDI_NOTE` 的音符丢弃。
3. 选择"有音高事件"；若无则回退到全部事件；仍为空则抛错"该 MIDI 文件中未检测到可用的音符数据"。
4. 以最早事件时间为基准，统一加上 `LEAD_IN_MS`。
5. `buildChartNotesFromRaw`：
   - 按时间与音高排序。
   - `lane = midiToLane(midi) = midi % 12`（跨八度映射：同音名归同一轨）。
   - 时长 ≥ `HOLD_NOTE_MIN_DURATION_MS` 记为长条，否则单点。
   - 同列且时间差 ≤ `CHORD_MERGE_WINDOW_MS` 的音符合并到前一个音符：`midiNotes` 追加并排序，力度取最大，时长取最大。
   - 同列长条与后续音符重叠：前一个长条截短到 `ev.timeMs - prev.timeMs - 55`，不足最小长条时长则归零。
6. 曲目总时长 = 最后音符结束 + `OUTRO_PAD_MS`。
7. 星级：`officialStar` 优先；否则用 `estimateStarRating`（与运行时同公式）。
8. `od`：`clamp(4.5, 9.5, 4.5 + star * 0.55)` 保留 1 位小数。
9. **分轨难度**：当有音高轨道 ≥ 2 且某轨事件数 ≥ `MIN_TRACK_EVENTS`，为每条轨生成一个难度：`name = "[12K] {轨道名}"`，`notes` 为该轨音符，`backgroundNotes` 为其余轨音符（自动播放），`starRating = clamp(1.0, fullStar, estimatedTrackStar)`。最后追加完整难度 `"[12K] MIDI Full Mapping"`。
10. 生成 SVG 封面（`generateCoverSvgDataUrl`），随机配色取自 `BUILTIN_LIBRARY_CONFIG.COVER_PALETTES`。

`parseMidiFileToSong(file)`：先尝试读取 MIDI 头部名称作为标题（检测乱码字符 `[æçåèéï½]` 与不可打印字符后回退），`artist` 取文件名，`sourceType = 'imported'`，`statusLabel = '自制导入'`。

## 内置曲库

- `src/data/builtinSongs.ts` 提供仓库内置校准谱（12K 校准曲 + 致爱丽丝两难度），`getBuiltinSongs()`。
- `public/builtin_manifest.json` 为批量转换后的 4801 首曲目清单；`public/builtin_midis/` 存放对应 MIDI。
- `src/engine/builtinLibrary.ts`：
  - `loadBuiltinLibrary()`：`fetch` 清单并映射为占位 `SongItem`（`difficulties[0].name = '[12K] 待载入谱面'`，`notes: []`，`builtinMidiFile` 记录文件路径）。占位谱的 `tapCount` 取清单 `noteCount`。
  - `isSongHydrated(song)`：任一难度 `notes.length > 0` 即为已载入。
  - `hydrateBuiltinSong(song)`：拉取 MIDI 并用 `parseMidiBufferToSong` 解析，保留 `builtinMidiFile` 与 `officialStar`。

## 懒加载流程（`App.vue`）

- 启动时 `loadFullBuiltinLibrary()` 把仓库内置谱与清单合并去重。
- 选歌或开始游玩时，若内置曲未载入则调用 `ensureBuiltinSongHydrated`：`hydrateBuiltinSong` 成功后 `replaceSongInList`，并修正选中难度 id（若旧 id 不再存在）。
- 防止重复加载：`hydratingSongIds` 集合。

## 转换脚本

- `scripts/convertPmToMidi.ts`：导出 `parsePmBuffer`、`pmToMidi`，解析"极品钢琴" `.pm` 文件并写出 MIDI。
- `scripts/buildBuiltinLibrary.ts`：从 `reference/jipingangqin.apk` 解包资产，批量转换 `.pm` 到 `public/builtin_midis/`，并生成 `public/builtin_manifest.json`（字段见 `BuiltinManifestEntry`）。

## 测试覆盖

`tests/premiano.test.ts` 校验：
- 仓库内置曲数量与内容；
- 跨八度映射保留真实 MIDI 音高；
- `builtin_manifest.json` 索引 4801 首且含曲名/作者/星级；
- 导出的内置 MIDI 可被解析为 12K 谱面并保留真实音高。
