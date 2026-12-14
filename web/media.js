// Cutting and joining, done by ffmpeg. Code owns assembly: which frames, how long, what is laid over what. Nothing
// here judges anything. Every clip is brought to one frame size and rate so that pieces can be joined.
const fs = require("fs");
const path = require("path");
const { execFile } = require("child_process");

const W = 720, H = 1280, FPS = 30;
function bin() {
  if (process.env.FFMPEG) return process.env.FFMPEG;
  try { const p = require("ffmpeg-static"); if (p && fs.existsSync(p)) return p; } catch (e) { /* not installed */ }
  return "ffmpeg";
}
const run = (args, { ok = [0] } = {}) => new Promise((resolve, reject) => {
  execFile(bin(), ["-hide_banner", "-y", ...args], { maxBuffer: 64 * 1024 * 1024, timeout: 10 * 60000 }, (err, stdout, stderr) => {
    const code = err ? (typeof err.code === "number" ? err.code : -1) : 0;
    if (!ok.includes(code)) return reject(new Error(`ffmpeg: ${String(stderr || (err && err.message) || "").split("\n").filter(Boolean).slice(-3).join(" | ").slice(0, 500)}`));
    resolve(String(stderr || ""));
  });
});
const dirFor = (f) => fs.mkdirSync(path.dirname(f), { recursive: true });
const num = (x, d = 3) => Number(Number(x).toFixed(d));
const VIDEO = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-r", String(FPS)];
const AUDIO = ["-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-ac", "2"];
const FIT = `scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=${FPS}`;

function makeMedia() {
  async function available() { try { await run(["-version"]); return true; } catch (e) { return false; } }
  // How long a file runs, in seconds. Read from what ffmpeg says of it.
  async function duration(file) {
    const out = await run(["-i", file], { ok: [0, 1] });
    const m = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(out);
    if (!m) throw new Error("ffmpeg could not say how long the file is.");
    return num(Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]));
  }
  // One frame at a time in the file, as a JPEG.
  async function still(file, at, out, width = 540) { dirFor(out); await run(["-ss", String(num(at)), "-i", file, "-frames:v", "1", "-vf", `scale=${width}:-2`, "-q:v", "4", out]); return out; }
  // n frames spread over the file, for a judge to look at.
  async function frames(file, n, dir, width = 540) {
    const d = await duration(file), out = [];
    for (let i = 0; i < n; i++) { const at = num(d * (i + 0.5) / n); out.push({ at, file: await still(file, at, path.join(dir, `${String(i).padStart(2, "0")}.jpg`), width) }); }
    return out;
  }
  // The sound of part of a file, as an MP3.
  async function sound(file, from, to, out) { dirFor(out); await run(["-ss", String(num(from)), "-t", String(num(Math.max(0.1, to - from))), "-i", file, "-vn", "-c:a", "libmp3lame", "-b:a", "128k", "-ar", "44100", "-ac", "1", out]); return out; }
  // A still held for a time, with a sound under it or silence.
  async function panel({ image, seconds, audio, out }) {
    dirFor(out);
    const a = audio ? ["-i", audio] : ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"];
    await run(["-loop", "1", "-t", String(num(seconds)), "-i", image, ...a, "-vf", FIT, "-af", `apad`, "-t", String(num(seconds)), ...VIDEO, ...AUDIO, out]);
    return out;
  }
  // Part of a take, brought to the common size. `heard` lays the sound of another file over the picture.
  async function part({ file, from, to, heard, out }) {
    dirFor(out);
    const len = num(Math.max(0.2, to - from));
    const ins = ["-ss", String(num(from)), "-t", String(len), "-i", file];
    if (heard) ins.push("-ss", String(num(heard.from)), "-t", String(len), "-i", heard.file);
    await run([...ins, "-map", "0:v:0", "-map", heard ? "1:a:0" : "0:a:0?", "-vf", FIT, "-af", "apad", "-t", String(len), ...VIDEO, ...AUDIO, out]);
    return out;
  }
  // Pieces of the common size, joined end to end.
  async function join(files, out) {
    dirFor(out);
    const list = `${out}.txt`;
    fs.writeFileSync(list, files.map((f) => `file '${f.replace(/'/g, "'\\''")}'`).join("\n"));
    try { await run(["-f", "concat", "-safe", "0", "-i", list, ...VIDEO, ...AUDIO, out]); } finally { fs.rmSync(list, { force: true }); }
    return out;
  }
  // The picture of one file with sounds laid over it. Each track starts at its own time and has its own level.
  // With keep false the file's own sound is left out.
  async function mix({ video, tracks, keep = true, out }) {
    dirFor(out);
    const ins = ["-i", video]; tracks.forEach((t) => ins.push("-i", t.file));
    const parts = [], labels = [];
    if (keep) { parts.push(`[0:a]volume=1[a0]`); labels.push("[a0]"); }
    tracks.forEach((t, i) => { const ms = Math.max(0, Math.round((t.at || 0) * 1000)); parts.push(`[${i + 1}:a]adelay=${ms}:all=1,volume=${num(t.gain == null ? 1 : t.gain, 2)}[t${i}]`); labels.push(`[t${i}]`); });
    if (!labels.length) { await run(["-i", video, "-c", "copy", out]); return out; }
    const d = await duration(video);
    parts.push(`${labels.join("")}amix=inputs=${labels.length}:duration=longest:normalize=0,alimiter=limit=0.95[m]`);
    await run([...ins, "-filter_complex", parts.join(";"), "-map", "0:v:0", "-map", "[m]", "-c:v", "copy", ...AUDIO, "-t", String(d), out]);
    return out;
  }
  // A silent sound of a given length, for a line nobody has read.
  async function quiet(seconds, out) { dirFor(out); await run(["-f", "lavfi", "-t", String(num(seconds)), "-i", "anullsrc=r=44100:cl=mono", "-c:a", "libmp3lame", "-b:a", "64k", out]); return out; }
  return { available, duration, still, frames, sound, panel, part, join, mix, quiet, W, H };
}

module.exports = { makeMedia };
