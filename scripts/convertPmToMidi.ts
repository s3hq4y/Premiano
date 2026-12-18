import fs from "fs";
import path from "path";
import { Midi } from "@tonejs/midi";

export interface ParsedPmSong {
  filename: string;
  category: string;
  title: string;
  bpm: number;
  msPerTick: number;
  star: number;
  totalNotes: number;
  trackCount: number;
  durationSec: number;
}

export function parsePmBuffer(raw: Buffer, fallbackTitle = "Untitled"): {
  title: string;
  bpm: number;
  msPerTick: number;
  star: number;
  notes: Array<{ delta: number; track: number; pitch: number; velocity: number }>;
} {
  let title = fallbackTitle;
  let body: Buffer;
  const nl = raw.indexOf(0x0a);
  if (nl >= 0 && nl < 200) {
    const rawTitle = raw.slice(0, nl).toString("utf8").trim();
    if (rawTitle.length > 0) title = rawTitle;
    body = raw.slice(nl + 1);
  } else {
    body = raw;
  }

  if (body.length < 3) {
    throw new Error("PM body too short");
  }

  const b0 = body[0];
  const msPerTick = body[body.length - 2] || 15;
  const star = (body[body.length - 1] || 10) / 10.0;
  const fallbackBpm = Math.round(60000 / (msPerTick * 4));
  const bpm =
    b0 >= 30 && b0 <= 260
      ? b0
      : Math.max(30, Math.min(260, Number.isFinite(fallbackBpm) ? fallbackBpm : 120));

  const noteCount = Math.floor((body.length - 3) / 4);
  const notes: Array<{ delta: number; track: number; pitch: number; velocity: number }> = [];

  for (let i = 0; i < noteCount; i++) {
    const off = 1 + i * 4;
    const delta = body[off];
    const track = body[off + 1] === 255 ? 1 : body[off + 1];
    let pitch = body[off + 2];
    const rawVel = body[off + 3];

    if (pitch < 21) pitch += 12 * Math.ceil((21 - pitch) / 12);
    if (pitch > 108) pitch -= 12 * Math.ceil((pitch - 108) / 12);

    const velocity = Math.min(1.0, Math.max(0.2, rawVel > 0 ? rawVel / 100.0 : 0.72));
    notes.push({ delta, track, pitch, velocity });
  }

  return { title, bpm, msPerTick, star, notes };
}

export function pmToMidi(parsed: ReturnType<typeof parsePmBuffer>): Uint8Array {
  const midi = new Midi();
  midi.name = parsed.title;
  midi.header.setTempo(parsed.bpm);

  const notesByTrack = new Map<number, Array<{ midi: number; timeSec: number; durSec: number; velocity: number }>>();
  let currentMs = 0;
  const noteDurationSec = Math.max(0.18, Math.min(0.65, (parsed.msPerTick * 16) / 1000));

  for (const n of parsed.notes) {
    currentMs += n.delta * parsed.msPerTick;
    const timeSec = currentMs / 1000.0;
    if (!notesByTrack.has(n.track)) {
      notesByTrack.set(n.track, []);
    }
    notesByTrack.get(n.track)!.push({
      midi: n.pitch,
      timeSec,
      durSec: noteDurationSec,
      velocity: n.velocity
    });
  }

  const trackIds = [...notesByTrack.keys()].sort((a, b) => a - b);
  for (const tid of trackIds) {
    const track = midi.addTrack();
    track.name = tid === 0 ? "右手旋律" : tid === 1 ? "左手伴奏" : `声部 ${tid}`;
    track.channel = 0;
    for (const note of notesByTrack.get(tid)!) {
      track.addNote({
        midi: note.midi,
        time: note.timeSec,
        duration: note.durSec,
        velocity: note.velocity
      });
    }
  }

  return midi.toArray();
}
