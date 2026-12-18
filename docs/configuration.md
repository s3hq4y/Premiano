# 配置

全部外置常量位于 `src/config/gameConfig.ts`，此处列出语义与数值速查。数值以源码为准。

## 轨道与模式

- `LANES_12K`：12 项 `LaneDefinition`，顺序 C..B，默认键位 `z s x d c v g b h n j m`，`fallbackMidi` 60..71。
- `GAME_MODE_ORDER = ['4K','7K','12K','4K-STAIR']`。
- `GAME_MODE_CONFIG`：

| 模式 | columnCount | defaultKeys | layoutStyle | defaultChordLimit |
| --- | --- | --- | --- | --- |
| `12K` | 12 | `z s x d c v g b h n j m` | `piano` | 2 |
| `7K` | 7 | `d f g h j k l` | `white7` | 0 |
| `4K` | 4 | `d f j k` | `flat4` | 0 |
| `4K-STAIR` | 4 | `d f j k` | `flat4` | 0 |

## 难度削减滑杆

- `ARPEGGIO_AUTO_CONFIG`：默认 100ms，范围 0..300，步进 10；0 = 关闭。
- `CHORD_LIMIT_CONFIG`：`AUTO = -1`（取模式默认）、`UNLIMITED = 0`、范围 1..4。

## 滚动

- `SCROLL_CONFIG`：`MIN_APPROACH_MS 250`、`MAX_APPROACH_MS 1800`、`DEFAULT_APPROACH_MS 750`、`STEP_MS 25`、`REFERENCE_DISTANCE_PX 640`。
- 选歌页速度评分公式：`9000 / max(200, approachTimeMs)`（`approachMsToSpeedRating`）。

## 判定

`JUDGMENT_WINDOWS_MS`（基准，`HardRock` 与 `DifficultyAdjust` 会乘以窗口倍率）：

| 判定 | 窗口 (ms) |
| --- | --- |
| MAX | 26 |
| 300 | 58 |
| 200 | 98 |
| 100 | 138 |
| 50 | 178 |
| MISS | 215 |

`JUDGMENT_SCORE_WEIGHT`：MAX 1.0 / 300 0.96 / 200 0.65 / 100 0.32 / 50 0.12 / MISS 0。
`JUDGMENT_ACC_WEIGHT`：MAX 1 / 300 1 / 200 2/3 / 100 1/3 / 50 1/6 / MISS 0。
`JUDGMENT_COLORS` 仅用于 UI 反馈。

评级（`calculateGrade`）：100% 且无 MISS → SS；≥95 → S；≥90 → A；≥80 → B；≥70 → C；其余 D。

## MIDI 导入

`MIDI_IMPORT_CONFIG`：`CHORD_MERGE_WINDOW_MS 18`、`HOLD_NOTE_MIN_DURATION_MS 320`、`LEAD_IN_MS 1800`、`OUTRO_PAD_MS 1400`、`MIN_MIDI_NOTE 21`、`MAX_MIDI_NOTE 108`、`MIN_TRACK_EVENTS 8`。

## 音频

`AUDIO_CONFIG`：`MAX_POLYPHONY 48`、`DEFAULT_SAMPLE_RATE 44100`、`ATTACK_SEC 0.0035`、`RELEASE_SEC 0.38`、`HIGH_NOTE_DAMPERLESS_MIDI 89`、`HIGH_NOTE_RELEASE_SEC 0.95`、`RETRIGGER_FADE_SEC 0.032`、`DEFAULT_TAP_DURATION_MS 520`、`MIN_SYNTH_DURATION_SEC 1.4`、`MAX_SYNTH_DURATION_SEC 3.6`、`HARMONIC_COUNT 18`、`STRIKE_POINT_RATIO 0.133`、`STEREO_SPREAD 0.36`、`REVERB_DECAY_SEC 1.45`、`REVERB_PRE_DELAY_SEC 0.016`、`REVERB_WET_MIX 0.22`、`PREWARM_BATCH_SIZE 3`、`PREWARM_INTERVAL_MS 16`。

`BACKGROUND_PLAYBACK_CONFIG`：`LOOKAHEAD_MS 120`、`VOLUME_SCALE 0.72`。

## 内置曲库

`BUILTIN_LIBRARY_CONFIG`：`MANIFEST_FILE 'builtin_manifest.json'`、`SONG_PAGE_SIZE 60`、`COVER_CACHE_LIMIT 600`、`COVER_PALETTES` 4 组配色。

## 选歌轮播

`SONG_CAROUSEL_CONFIG`：`MAX_CURVE_INSET_PX 64`、`CURVE_DISTANCE_EXPONENT 1.45`、`SELECTED_INSET_REDUCTION_PX 28`、`SUB_DIFF_INSET_PX 28`。

## 默认设置与档案

- `DEFAULT_SETTINGS`：见 `domain-model.md` 的 `GameSettings`。
- `PLAYER_PROFILE`：`name 'Premiano'`、`countryCode 'CN'`。

## 存储键

`STORAGE_KEYS`：
- `SETTINGS` → `premiano.settings.v1`
- `IMPORTED_SONGS` → `premiano.importedSongs.v1`
- `SCORES` → `premiano.scores.v1`
- `PLAY_COUNTS` → `premiano.playCounts.v1`

## 缓存与实例

- 封面：`coverGenerator.ts` 内部 Map 缓存，上限 `COVER_CACHE_LIMIT`，`clearCoverCache()` 可清空。
- 音频：`audioEngine` 为单例导出。
