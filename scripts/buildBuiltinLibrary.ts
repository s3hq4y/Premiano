import fs from 'fs'
import path from 'path'
import { parsePmBuffer, pmToMidi } from './convertPmToMidi'

const APK_PATH = 'reference/jipingangqin.apk'
const EXTRACT_DIR = 'reference/apk_extract'
const SONGS_DIR = path.join(EXTRACT_DIR, 'assets', 'songs')
const OUT_MIDI_DIR = 'public/builtin_midis'
const OUT_MANIFEST = 'public/builtin_manifest.json'

interface ManifestEntry {
  id: string
  title: string
  artist: string
  category: string
  bpm: number
  star: number
  durationSec: number
  noteCount: number
  trackCount: number
  file: string
}

interface Draft extends ManifestEntry {
  midiBytes: Uint8Array
}

function collectPmFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) collectPmFiles(full, acc)
    else if (entry.name.toLowerCase().endsWith('.pm')) acc.push(full)
  }
  return acc
}

function ensureExtracted(): void {
  if (fs.existsSync(SONGS_DIR)) return
  console.log('Extracting APK assets (one-time)...')
  fs.mkdirSync(EXTRACT_DIR, { recursive: true })
  const proc = Bun.spawnSync(['tar', '-xf', APK_PATH, '-C', EXTRACT_DIR])
  if (proc.exitCode !== 0) {
    console.error(proc.stderr.toString())
    process.exit(1)
  }
}

function sanitizeFileName(raw: string): string {
  const cleaned = raw
    .replace(/[\\/:*?"<>|#%&+\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const sliced = cleaned.slice(0, 80).trim()
  return sliced.length > 0 ? sliced : 'untitled'
}

function extractArtist(title: string): string {
  const spacedSep = title.lastIndexOf(' - ')
  if (spacedSep > 0) {
    const artist = title.slice(spacedSep + 3).trim()
    if (artist.length > 0) return artist
  }
  const tightSep = title.lastIndexOf('-')
  if (tightSep > 0 && tightSep < title.length - 1) {
    const artist = title.slice(tightSep + 1).trim()
    if (artist.length > 0 && artist.length <= 24) return artist
  }
  return '极品钢琴'
}

function main(): void {
  if (!fs.existsSync(APK_PATH)) {
    console.error(`APK not found: ${APK_PATH}`)
    process.exit(1)
  }
  ensureExtracted()

  const files = collectPmFiles(SONGS_DIR)
  console.log(`Found ${files.length} .pm files`)

  const drafts: Draft[] = []
  let skipped = 0

  for (let i = 0; i < files.length; i++) {
    const file = files[i]
    const rel = path.relative(SONGS_DIR, file).replace(/\\/g, '/')
    const segs = rel.split('/')
    const filename = segs[segs.length - 1]
    const category = ['songs', ...segs.slice(0, -1)].join('/')

    try {
      const raw = fs.readFileSync(file)
      const parsed = parsePmBuffer(raw, filename.replace(/\.pm$/i, ''))
      if (parsed.notes.length === 0) {
        skipped++
        continue
      }

      const durationSec = Math.round(
        parsed.notes.reduce((sum, n) => sum + (n.delta * parsed.msPerTick) / 1000, 0)
      )
      const trackSet = new Set(parsed.notes.map((n) => n.track))
      const midiBytes = pmToMidi(parsed)
      const title = (parsed.title.trim() || filename.replace(/\.pm$/i, '')).replace(/\s+/g, ' ')

      drafts.push({
        id: '',
        title,
        artist: extractArtist(title),
        category,
        bpm: parsed.bpm,
        star: Number(parsed.star.toFixed(1)),
        durationSec,
        noteCount: parsed.notes.length,
        trackCount: trackSet.size,
        file: '',
        midiBytes
      })
    } catch {
      skipped++
    }

    if ((i + 1) % 500 === 0) console.log(`  processed ${i + 1}/${files.length}`)
  }

  drafts.sort((a, b) => a.category.localeCompare(b.category) || a.title.localeCompare(b.title))

  fs.rmSync(OUT_MIDI_DIR, { recursive: true, force: true })
  fs.mkdirSync(OUT_MIDI_DIR, { recursive: true })

  const manifest: ManifestEntry[] = []
  const usedNames = new Map<string, number>()

  drafts.forEach((d, idx) => {
    const id = `pm_${String(idx + 1).padStart(5, '0')}`
    const base = sanitizeFileName(d.title)
    const key = base.toLowerCase()
    const used = usedNames.get(key) ?? 0
    usedNames.set(key, used + 1)
    const fileName = used === 0 ? `${base}.mid` : `${base} (${used + 1}).mid`
    const relFile = `builtin_midis/${fileName}`

    fs.writeFileSync(path.join('public', relFile), d.midiBytes)
    manifest.push({
      id,
      title: d.title,
      artist: d.artist,
      category: d.category,
      bpm: d.bpm,
      star: d.star,
      durationSec: d.durationSec,
      noteCount: d.noteCount,
      trackCount: d.trackCount,
      file: relFile
    })
  })

  fs.writeFileSync(OUT_MANIFEST, JSON.stringify(manifest), 'utf8')
  console.log(`Done. ${manifest.length} songs written, ${skipped} skipped.`)
  console.log(`Manifest: ${OUT_MANIFEST}`)
  console.log(`MIDI dir: ${OUT_MIDI_DIR}`)
  console.log(`Sample files: ${manifest.slice(0, 3).map((m) => m.file).join(' | ')}`)
}

main()