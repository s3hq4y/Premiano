# 存储

`src/utils/storage.ts` 封装 localStorage 读写，键定义于 `STORAGE_KEYS`。

## 设置 `premiano.settings.v1`

- `loadSettings()`：解析后校验 `gameMode` 是否在 `GAME_MODE_ORDER` 中，非法则回退默认；`keyBindings` 长度必须等于当前模式列数，否则回退该模式默认键位；异常时返回默认设置副本。
- `saveSettings(settings)`：整体写入。

## 导入曲目 `premiano.importedSongs.v1`

- `loadImportedSongs()`：数组校验，异常返回空数组。
- `saveImportedSongs(songs)`：整体写入。

## 成绩 `premiano.scores.v1`

- `loadScores()`：数组校验。
- `saveScoreRecord(record)`：新成绩前置，最多保留 200 条，返回新数组。
- 成绩记录含 `mods` 名称数组（如 `AutoPlay`、`HardRock` 等）与 `playedAt` 时间戳。

## 游玩次数 `premiano.playCounts.v1`

- `loadPlayCounts()`：`Record<songId, number>`。
- `incrementPlayCount(songId)`：自增并写回。
- `App.vue` 的 `allSongs` 会把本地次数叠加到曲目 `playCount` 上展示。

## 清空

- `clearAllStoredData()`：移除四个键。
- `App.handleClearAllData` 同时清空封面缓存、重载默认设置、重置模组与选中曲目，并提示"已清空全部本地数据"。

## 封面缓存

`src/utils/coverGenerator.ts` 内部维护 Map 缓存（上限 `COVER_CACHE_LIMIT`），`ensureSongCover(song)` 在曲目缺少 `coverSvgDataUrl` 时生成并缓存；`clearCoverCache()` 可清空。
