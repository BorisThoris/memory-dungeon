// Rebuilds the Steam trailer from the takes, the cards and the audio: nothing here is edited by hand.
//
//   node scripts/trailer-pipeline/build.mjs [--takes DIR] [--build DIR] [--music FILE] [--out FILE]
//
// - edit.json is the cut: each shot names a take, a start (a mark in that take's marks.json plus an offset, or a
//   frame) and a length, and optionally the line card laid over it. Shots meet with a short dissolve.
// - The picture: each shot is cut from the take's frames (60 fps JPEGs), the line faded in and out over it, the
//   shots dissolved into one another, then the end card with a slow push-in.
// - The sound is two stems, mixed at the end:
//     music  TRAILER_MUSIC / --music if given (the final bed, e.g. the re-rendered run music), else the bed
//            edit.json names (the game's realm loops, crossfaded), trimmed to length with a fade at the end;
//     fx     the game's own sound effects (src/renderer/assets/audio/sfx) at the frames where the takes' marks
//            say a flip, a match, a chain tier, a clear happened, as the shots place them in the cut.
//   The mix is normalised in two passes to -14 LUFS integrated, -1 dBTP.
// - Output: H.264 High (yuv420p, CRF 18 capped at 8 Mb/s (Steam asks 5000+ kb/s; under 60 MB for the repo), 60 fps) + AAC-LC 48 kHz 320 kb/s, faststart. Plus a poster frame.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, arr) => {
    if (a.startsWith('--')) acc.push([a.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]);
    return acc;
}, []));
// The work directory is on the VM's own disk: writing and re-reading intermediates on D: (drvfs) failed with ENOMEM.
const WORK = args.build ?? path.join(os.homedir(), '.cache', 'memory-dungeon-trailer');
const TAKES = args.takes ?? '/mnt/d/agent-work/memory-dungeon/2026-12-18-trailer/takes';
const DEST = args.out ?? '/mnt/d/agent-work/memory-dungeon/2026-12-18-trailer/memory-dungeon-trailer-v1.mp4';
const OUT = path.join(WORK, path.basename(DEST));
const MUSIC = args.music ?? process.env.TRAILER_MUSIC ?? null;
const FPS = 60;
const XF = 0.3; // dissolve between shots, seconds
const edit = JSON.parse(fs.readFileSync(path.join(here, 'edit.json'), 'utf8'));
fs.mkdirSync(path.join(WORK, 'shots'), { recursive: true });

const countFrames = (f) => Number(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-count_packets', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', f]).toString().trim());
const probeDur = (f) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString().trim());
// Every ffmpeg run is checked: reading from D: (drvfs) under memory pressure has failed mid-stream with ENOMEM
// ("Cannot allocate memory", 2026-12-18), which leaves a short file and exits 0. Such a run is repeated (three tries).
const ff = (argv, label, expectSeconds = null) => {
    for (let attempt = 1; ; attempt++) {
        console.log(`ffmpeg: ${label}${attempt > 1 ? ` (try ${attempt})` : ''}`);
        const r = spawnSync('ffmpeg', ['-hide_banner', '-v', 'error', '-y', ...argv], { encoding: 'utf8', maxBuffer: 1 << 26 });
        if (r.stderr) process.stderr.write(r.stderr);
        const out = argv[argv.length - 1];
        const failedRead = /Cannot allocate memory|Input\/output error/.test(r.stderr ?? '');
        const short = expectSeconds !== null && Math.abs(probeDur(out) - expectSeconds) > 0.1;
        if (r.status === 0 && !failedRead && !short) return;
        if (attempt >= 3) throw new Error(`ffmpeg ${label} failed: status ${r.status}${short ? `, ${probeDur(out)} s not ${expectSeconds}` : ''}`);
    }
};

// Cards first (cheap, and they must exist).
const cards = path.join(WORK, 'cards');
if (!fs.existsSync(path.join(cards, 'end.png')) || args.cards) execFileSync('node', [path.join(here, 'cards.mjs'), cards], { stdio: 'inherit' });

// 1. Resolve the cut against the takes' marks.
const marksOf = new Map();
const marks = (take) => {
    if (!marksOf.has(take)) marksOf.set(take, JSON.parse(fs.readFileSync(path.join(TAKES, take, 'marks.json'), 'utf8')));
    return marksOf.get(take);
};
const frameOf = (take, at) => {
    if (typeof at === 'number') return at;
    const [label, off] = String(at).split(/(?=[+-]\d)/);
    const m = marks(take).find((x) => x.label === label);
    if (!m) throw new Error(`take ${take}: no mark ${label}`);
    return m.frame + Math.round(Number(off ?? 0) * FPS);
};
let t = 0;
const shots = edit.shots.map((s, i) => {
    const start = frameOf(s.take, s.from);
    const frames = Math.round(s.dur * FPS);
    const total = JSON.parse(fs.readFileSync(path.join(TAKES, s.take, 'capture.json'), 'utf8')).frames;
    if (start < 0 || start + frames > total) throw new Error(`shot ${i} (${s.take} ${s.from}): frames ${start}..${start + frames} outside 0..${total}`);
    const shot = { ...s, i, start, frames, at: t };
    t += s.dur - XF;
    return shot;
});
const endAt = t;
const END = edit.end.dur;
const total = endAt + END;
console.log(`cut: ${shots.length} shots + end card, ${total.toFixed(2)} s`);

// 2. Each shot: frames -> video with its line.
for (const s of shots) {
    const out = path.join(WORK, 'shots', `s${String(s.i).padStart(2, '0')}.mp4`);
    const inputs = ['-framerate', String(FPS), '-start_number', String(s.start), '-i', path.join(TAKES, s.take, 'frames', 'f%05d.jpg')];
    // `crop: [x, y, w, h]` frames a part of the screen (scaled back to 1920x1080). (A zoompan push-in here broke the line
    // overlays' timing, 2026-12-18: the lines never showed, so shots have no push.)
    const [cx, cy, cw, ch] = s.crop ?? [0, 0, 1920, 1080];
    let filter = `[0:v]trim=end_frame=${s.frames},setpts=PTS-STARTPTS,crop=${cw}:${ch}:${cx}:${cy},scale=1920:1080:flags=lanczos,format=yuv420p[v0]`;
    let last = 'v0';
    (s.lines ?? []).forEach((l, k) => {
        inputs.push('-loop', '1', '-framerate', String(FPS), '-t', String(s.dur), '-i', path.join(cards, `${l.id}.png`));
        const a = l.at ?? 0.25;
        const d = l.dur ?? s.dur - a - 0.2;
        filter += `;[${k + 1}:v]format=rgba,fade=t=in:st=${a}:d=0.3:alpha=1,fade=t=out:st=${(a + d - 0.3).toFixed(3)}:d=0.3:alpha=1[c${k}]`;
        filter += `;[${last}][c${k}]overlay=0:0:shortest=1[v${k + 1}]`;
        last = `v${k + 1}`;
    });
    s.file = out;
    // A shot is re-encoded only when its spec changed; one that comes out short (the demuxer has failed with ENOMEM on
    // the loaded VM, 2026-12-18) is encoded again, and a third short one stops the build.
    const spec = JSON.stringify({ inputs, filter, frames: s.frames });
    const specFile = out.replace(/\.mp4$/, '.spec');
    if (fs.existsSync(out) && fs.existsSync(specFile) && fs.readFileSync(specFile, 'utf8') === spec && countFrames(out) === s.frames) continue;
    for (let attempt = 1; ; attempt++) {
        ff([...inputs, '-filter_complex', filter, '-map', `[${last}]`, '-frames:v', String(s.frames), '-r', String(FPS),
            '-c:v', 'libx264', '-preset', 'medium', '-crf', '12', '-pix_fmt', 'yuv420p', out], `shot ${s.i} ${s.take} @${s.start} (${s.dur}s)`);
        const got = countFrames(out);
        if (got === s.frames) break;
        if (attempt >= 3) throw new Error(`shot ${s.i}: ${got} frames, wanted ${s.frames}`);
        console.warn(`shot ${s.i}: ${got} frames, wanted ${s.frames}; again`);
    }
    fs.writeFileSync(specFile, spec);
}
// 3. End card: a slow push-in, faded up from black.
const endFile = path.join(WORK, 'shots', 'end.mp4');
const endSpec = JSON.stringify({ END, card: fs.statSync(path.join(cards, 'end.png')).mtimeMs });
if (!(fs.existsSync(endFile) && fs.existsSync(`${endFile}.spec`) && fs.readFileSync(`${endFile}.spec`, 'utf8') === endSpec)) ff(['-loop', '1', '-framerate', String(FPS), '-t', String(END), '-i', path.join(cards, 'end.png'),
    '-vf', `scale=3840:2160,zoompan=z='1+0.035*on/${END * FPS}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1920x1080:fps=${FPS},format=yuv420p,fade=t=in:st=0:d=0.5`,
    '-frames:v', String(Math.round(END * FPS)), '-c:v', 'libx264', '-preset', 'medium', '-crf', '12', endFile], 'end card', END);
fs.writeFileSync(`${endFile}.spec`, endSpec);

// 4. Dissolves between everything.
const all = [...shots.map((s) => ({ file: s.file, dur: s.dur })), { file: endFile, dur: END }];
{
    const inputs = all.flatMap((s) => ['-i', s.file]);
    let filter = '';
    let prev = '0:v';
    let acc = all[0].dur;
    for (let k = 1; k < all.length; k++) {
        const kind = all[k - 1].cut === 'hard' ? 'fade' : 'fade';
        filter += `${k > 1 ? ';' : ''}[${prev}][${k}:v]xfade=transition=${kind}:duration=${XF}:offset=${(acc - XF).toFixed(4)}[x${k}]`;
        prev = `x${k}`;
        acc += all[k].dur - XF;
    }
    filter += `;[${prev}]fade=t=out:st=${(total - 0.6).toFixed(3)}:d=0.6[vout]`;
    ff([...inputs, '-filter_complex', filter, '-map', '[vout]', '-r', String(FPS), '-c:v', 'libx264', '-preset', 'medium', '-crf', '12', '-pix_fmt', 'yuv420p',
        path.join(WORK, 'picture.mp4')], 'picture', total);
}

// 5. Effects stem: the game's sounds where the takes' marks place them.
const sfxDir = path.join(root, 'src/renderer/assets/audio/sfx');
const fxEvents = [];
for (const s of shots) {
    for (const m of marks(s.take)) {
        if (m.frame < s.start || m.frame >= s.start + s.frames) continue;
        const rule = edit.fx.find((r) => new RegExp(r.mark).test(m.label));
        if (!rule) continue;
        // A sound in the last dissolve of a shot is left to the next shot, which shows the same moment of play
        // or cuts away from it; keeping both doubled a flip (8.65 s and 8.68 s, 2026-12-18).
        if (s.i < shots.length - 1 && m.frame >= s.start + s.frames - Math.round(XF * FPS)) continue;
        const when = s.at + (m.frame - s.start) / FPS + (rule.offset ?? 0);
        fxEvents.push({ when, file: path.join(sfxDir, rule.file), gain: rule.gain ?? 1 });
    }
}
const fxFile = path.join(WORK, 'fx.wav');
{
    const inputs = ['-f', 'lavfi', '-t', String(total), '-i', 'anullsrc=r=48000:cl=stereo'];
    let filter = '';
    const labels = ['[0:a]'];
    fxEvents.forEach((e, k) => {
        inputs.push('-i', e.file);
        filter += `[${k + 1}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${e.gain},adelay=${Math.round(e.when * 1000)}:all=1[e${k}];`;
        labels.push(`[e${k}]`);
    });
    filter += `${labels.join('')}amix=inputs=${labels.length}:normalize=0:dropout_transition=0,atrim=0:${total}[fx]`;
    fs.writeFileSync(path.join(WORK, 'fx.filter'), filter);
    ff([...inputs, '-filter_complex_script', path.join(WORK, 'fx.filter'), '-map', '[fx]', '-c:a', 'pcm_s24le', fxFile], `fx stem (${fxEvents.length} sounds)`, total);
}

// 6. Music stem: the given file, or the bed from the game's realm loops.
const musicFile = path.join(WORK, 'music.wav');
if (MUSIC) {
    ff(['-stream_loop', '-1', '-i', MUSIC, '-t', String(total), '-af', `aresample=48000,aformat=channel_layouts=stereo,afade=t=out:st=${(total - 2.5).toFixed(3)}:d=2.5`, '-c:a', 'pcm_s24le', musicFile], `music from ${MUSIC}`, total);
} else {
    // edit.music.bed: [{ file, from (s into the cut) }]; each piece loops until the next starts, crossfading 1.5 s.
    const bed = edit.music.bed;
    const inputs = [];
    let filter = '';
    bed.forEach((b, k) => {
        const start = b.from;
        const end = k + 1 < bed.length ? bed[k + 1].from + 1.5 : total;
        const len = end - start;
        inputs.push('-stream_loop', '-1', '-i', path.join(root, b.file));
        const fin = k === 0 ? '' : ',afade=t=in:st=0:d=1.5';
        const fout = k + 1 < bed.length ? `,afade=t=out:st=${(len - 1.5).toFixed(3)}:d=1.5` : `,afade=t=out:st=${(len - 2.5).toFixed(3)}:d=2.5`;
        filter += `[${k}:a]aresample=48000,aformat=channel_layouts=stereo,atrim=${b.offset ?? 0}:${(b.offset ?? 0) + len},asetpts=PTS-STARTPTS,volume=${b.gain ?? 1}${fin}${fout},adelay=${Math.round(start * 1000)}:all=1[m${k}];`;
    });
    filter += `${bed.map((_, k) => `[m${k}]`).join('')}amix=inputs=${bed.length}:normalize=0:dropout_transition=0,atrim=0:${total}[music]`;
    ff([...inputs, '-filter_complex', filter, '-map', '[music]', '-c:a', 'pcm_s24le', musicFile], 'music bed from the realm loops', total);
}

// 7. Mix, then two-pass loudness to -14 LUFS / -1 dBTP.
const premaster = path.join(WORK, 'premaster.wav');
ff(['-i', musicFile, '-i', fxFile, '-filter_complex',
    `[0:a]volume=${edit.mix.music}[m];[1:a]volume=${edit.mix.fx}[f];[f]asplit[f1][f2];[m][f1]sidechaincompress=threshold=0.08:ratio=2.5:attack=5:release=250[md];[md][f2]amix=inputs=2:normalize=0[mix]`,
    '-map', '[mix]', '-c:a', 'pcm_s24le', premaster], 'mix', total);
const measure = spawnSync('ffmpeg', ['-hide_banner', '-i', premaster, '-af', 'loudnorm=I=-14:TP=-1:LRA=11:print_format=json', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
const ln = JSON.parse(measure.slice(measure.lastIndexOf('{'), measure.lastIndexOf('}') + 1));
const master = path.join(WORK, 'master.wav');
ff(['-i', premaster, '-af', `loudnorm=I=-14:TP=-1:LRA=11:linear=true:measured_I=${ln.input_i}:measured_TP=${ln.input_tp}:measured_LRA=${ln.input_lra}:measured_thresh=${ln.input_thresh}:offset=${ln.target_offset},aresample=48000`,
    '-c:a', 'pcm_s24le', master], 'master (loudnorm pass 2)', total);

// 8. Mux.
ff(['-i', path.join(WORK, 'picture.mp4'), '-i', master, '-map', '0:v', '-map', '1:a', '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-maxrate', '8M', '-bufsize', '16M', '-profile:v', 'high', '-level', '4.2',
    '-pix_fmt', 'yuv420p', '-r', String(FPS), '-g', String(FPS), '-c:a', 'aac', '-b:a', '320k', '-ar', '48000', '-movflags', '+faststart', '-shortest', OUT], 'mux', total);
ff(['-ss', String(edit.poster ?? 1.5), '-i', OUT, '-frames:v', '1', '-q:v', '2', OUT.replace(/\.mp4$/, '-poster.jpg')], 'poster');
for (const f of [OUT, OUT.replace(/\.mp4$/, '-poster.jpg')]) {
    const to = path.join(path.dirname(DEST), path.basename(f));
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(f, to);
    if (fs.statSync(to).size !== fs.statSync(f).size) throw new Error(`copy to ${to} came out short`);
}
console.log(`done: ${DEST} (${probeDur(OUT).toFixed(2)} s, ${(fs.statSync(OUT).size / 1e6).toFixed(1)} MB)`);
fs.writeFileSync(path.join(WORK, 'cut.json'), JSON.stringify({ total, shots: shots.map(({ file, ...s }) => s), fx: fxEvents.length, music: MUSIC ?? edit.music.bed }, null, 2));
