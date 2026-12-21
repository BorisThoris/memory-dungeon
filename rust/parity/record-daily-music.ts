/**
 * The day's music corpus: composes every piece with the TypeScript composer (a read-only import of
 * `src/shared/daily-music-composer.ts`) for many install keys x dates, and writes the notes for md-audio's parity
 * test (`rust/md-audio/tests/composer_parity.rs`), which composes the same salts in Rust and wants every note equal.
 *
 * Gzipped JSON lines, one piece a line:
 *   {"salt", "realm", "bpm", "mode", "timbre", "loopBeats", "progression", "notes": [[beat, length, pitch, velocity, voice]]}
 * Every number is the hex of its IEEE-754 bits, so the compare is exact (no decimal round trip).
 *
 * Usage: tsx rust/parity/record-daily-music.ts <outFile> [--keys=40] [--days=25]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { gzipSync } from 'node:zlib';
import { REALM_IDS } from '../../src/shared/contracts';
import { composeDailyPiece, dailyMusicSalt, localDateKey } from '../../src/shared/daily-music-composer';

const [outFile, ...flags] = process.argv.slice(2);
if (!outFile) throw new Error('usage: record-daily-music.ts <outFile> [--keys=N] [--days=N]');
const flag = (name: string, fallback: number): number => {
    const hit = flags.find((f) => f.startsWith(`--${name}=`));
    return hit ? Number(hit.split('=')[1]) : fallback;
};
const keyCount = flag('keys', 40);
const dayCount = flag('days', 25);

const view = new DataView(new ArrayBuffer(8));
const bits = (value: number): string => {
    view.setFloat64(0, value);
    return view.getBigUint64(0).toString(16).padStart(16, '0');
};

// Install keys as `playerMusicKey` makes them (16 hex digits), from a fixed LCG, plus the edge cases.
let lcg = 0x2545f491;
const hexKey = (): string =>
    Array.from({ length: 8 }, () => {
        lcg = (Math.imul(lcg, 1664525) + 1013904223) >>> 0;
        return (lcg >>> 24).toString(16).padStart(2, '0');
    }).join('');
const keys = ['', 'player-a', 'p', 'kéy-\u{1F3B5}', ...Array.from({ length: Math.max(0, keyCount - 4) }, hexKey)];

// Dates spread over two years from the composer's birthday, plus month and year ends and a leap day.
const dates: string[] = ['2026-10-18', '2026-12-31', '2027-01-01', '2028-02-29'];
for (let i = 1; dates.length < dayCount; i += 1) {
    const d = new Date(2026, 9, 18 + i * 29);
    const key = localDateKey(d);
    if (!dates.includes(key)) dates.push(key);
}

const pieces = [...REALM_IDS, 'run'] as const;
const lines: string[] = [];
let noteCount = 0;
for (const key of keys) {
    for (const date of dates) {
        const salt = dailyMusicSalt(key, date);
        for (const realm of pieces) {
            const piece = composeDailyPiece(salt, realm);
            noteCount += piece.notes.length;
            lines.push(
                JSON.stringify({
                    salt,
                    realm,
                    bpm: bits(piece.bpm),
                    mode: piece.mode,
                    timbre: piece.timbre,
                    loopBeats: bits(piece.loopBeats),
                    progression: piece.progression.map(bits),
                    notes: piece.notes.map((n) => [bits(n.beat), bits(n.length), bits(n.pitch), bits(n.velocity), n.voice])
                })
            );
        }
    }
}
mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, gzipSync(lines.join('\n') + '\n'));
console.log(`daily music: ${keys.length} keys x ${dates.length} dates x ${pieces.length} pieces = ${lines.length} pieces, ${noteCount} notes -> ${outFile}`);
