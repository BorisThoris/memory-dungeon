/**
 * The e2e bundle: Playwright against a built app instead of the dev server.
 *
 * Why (measured 2026-12-02 in the WSL VM on the RTX 3090, same commit, interleaved, three rounds):
 * a cold boot to the main menu made about 929 requests on the dev server and 67 on the build.
 * One page booted in 3.4-4.1 s on the dev server and in 1.1-1.4 s on the build. Four pages at once
 * took 19-27 s on the dev server and 2.8-5.6 s on the build. The dev server's per-module requests are
 * what made parallel workers time out in `newPage` and made boots miss their 30 s budgets under load.
 *
 * What it did not buy (same day, 30 test-hall rooms, two interleaved rounds, VM load 15-49 from other
 * agents): one worker took 833/868 s on the dev server and 698/911 s on this bundle, a wash, because a
 * room's time is its walkthrough, not its boot. Four and eight workers took 445-478 s and 293-414 s but
 * failed 10-14 rooms, most in `newPage`/`newContext` under that load. Measured again the same night
 * (the whole hall spec, four workers, fully parallel, load 9-11 at the start while another agent's gates
 * ran beside it): 54 of 248 tests failed in an hour, 41 of them `newPage` timing out at 120 s, and every
 * failed room passed when rerun at one worker on the dev server. That rerun changed both the server and
 * the worker count, so the cause is not pinned down. It stays opt-in (PLAYWRIGHT_SERVE=preview) and the
 * hall stays at one worker until a parallel run is measured on an idle VM.
 *
 * How it stays a drop-in for the dev server:
 * - It builds with `NODE_ENV=development` and `--mode e2e`, so `import.meta.env.DEV` stays true and
 *   every dev seam (`window.__memoryDungeonE2e`, `?hallRoom=`, `/__hall`) is in the bundle.
 * - The suites call `import('/src/...ts')` inside `page.evaluate`. Every such path found under `e2e/`
 *   is listed in a registry the app's entry imports last (e2e mode only): `window.__e2eModules[path]`
 *   is that module's namespace, imported statically, so it joins the main chunk's graph and the module a
 *   test gets is the instance the app runs. The preview server answers `/src/<path>` with a shim module
 *   that re-exports the namespace's names, recorded at build time.
 *   Two other ways reordered the chunks into a circular load that threw a TDZ error on boot: each module
 *   as its own Rollup entry, and each as a dynamic `import()` (Rollup hoisted shared code into a
 *   `warden-rules` chunk: "Cannot access 'WARDEN_REDEAL_EVERY_TURNS' before initialization").
 */
import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';

export const E2E_MODE = 'e2e';
const MAP_FILE = 'e2e-modules.json';
const REGISTRY_ID = 'virtual:e2e-modules';
const RESOLVED_REGISTRY_ID = `\0${REGISTRY_ID}`;
const APP_ENTRY = '/src/renderer/main.tsx';
const SOURCE_IMPORT = /import\(\s*['"`](\/src\/[^'"`?]+)['"`]\s*\)/g;
const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

const walk = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) return walk(full);
        return /\.(ts|tsx|mts|js|mjs)$/.test(entry.name) ? [full] : [];
    });

/** Every `/src/...` module the e2e suites import in the page, sorted and unique. */
export const e2eSourceImports = (root: string): string[] => {
    const found = new Set<string>();
    for (const file of walk(path.join(root, 'e2e'))) {
        for (const match of fs.readFileSync(file, 'utf8').matchAll(SOURCE_IMPORT)) {
            if (fs.existsSync(path.join(root, match[1]))) found.add(match[1]);
        }
    }
    return [...found].sort();
};

/** The module the preview server sends for `/src/<path>`: the registry's copy, re-exported by name. */
export const e2eShimSource = (src: string, exportNames: readonly string[]): string => {
    const named = exportNames.filter((name) => name !== 'default' && IDENTIFIER.test(name));
    return [
        `const m = window.__e2eModules[${JSON.stringify(src)}];`,
        exportNames.includes('default') ? 'export default m.default;' : '',
        named.length ? `export const { ${named.join(', ')} } = m;` : ''
    ]
        .filter(Boolean)
        .join('\n');
};

export const e2eBundlePlugin = (root: string, outDir: string): Plugin => {
    const sources = e2eSourceImports(root);
    const appEntry = path.join(root, APP_ENTRY);
    return {
        name: 'memory-dungeon-e2e-bundle',
        /* Unminified, so an e2e failure's stack names real functions; it also builds faster. */
        config: () => ({ build: { minify: false } }),
        resolveId(id) {
            return id === REGISTRY_ID ? RESOLVED_REGISTRY_ID : null;
        },
        load(id) {
            if (id !== RESOLVED_REGISTRY_ID) return null;
            const imports = sources.map((src, i) => `import * as m${i} from ${JSON.stringify(path.join(root, src).split(path.sep).join('/'))};`);
            const rows = sources.map((src, i) => `  ${JSON.stringify(src)}: m${i},`);
            return `${imports.join('\n')}\nwindow.__e2eModules = {\n${rows.join('\n')}\n};\n`;
        },
        transform(code, id) {
            if (path.normalize(id.split('?')[0]) !== path.normalize(appEntry)) return null;
            return { code: `${code}\nimport ${JSON.stringify(REGISTRY_ID)};\n`, map: null };
        },
        generateBundle() {
            const exportsBySource: Record<string, string[]> = {};
            for (const src of sources) {
                exportsBySource[src] = [...(this.getModuleInfo(path.join(root, src).split(path.sep).join('/'))?.exports ?? [])];
            }
            this.emitFile({ type: 'asset', fileName: MAP_FILE, source: JSON.stringify(exportsBySource, null, 1) });
        },
        configurePreviewServer(server) {
            const file = path.resolve(root, outDir, MAP_FILE);
            const exportsBySource: Record<string, string[]> = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
            server.middlewares.use((req, res, next) => {
                const pathname = (req.url ?? '').split('?')[0];
                const names = exportsBySource[pathname];
                if (!names) return next();
                res.statusCode = 200;
                res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
                res.setHeader('Cache-Control', 'no-store');
                res.end(e2eShimSource(pathname, names));
            });
        }
    };
};
