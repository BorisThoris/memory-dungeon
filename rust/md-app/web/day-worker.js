// Makes the day's music off the main thread (src/web_audio.rs, `compose`). It is sent one job: the game's compiled
// wasm, the day's salt and the pieces' names; it answers with one message for each piece.
import init, { render_day_piece, day_piece_rate } from './pkg/md_app.js';

async function make({ module, salt, names }) {
    await init({ module_or_path: module });
    for (const name of names) {
        const samples = render_day_piece(salt, name);
        postMessage({ name, rate: day_piece_rate(), samples }, [samples.buffer]);
    }
}

// Thrown outside the promise, an error reaches the page's `onerror`.
onmessage = ({ data }) => make(data).catch((e) => setTimeout(() => { throw e; }));
