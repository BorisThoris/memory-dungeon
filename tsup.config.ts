import { defineConfig } from 'tsup';
import { electronBuildDefines } from './src/main/build-identity';

export default defineConfig({
    entry: {
        'main/index': 'src/main/index.ts',
        'preload/index': 'src/preload/index.ts'
    },
    outDir: 'dist-electron',
    format: ['cjs'],
    target: 'node20',
    platform: 'node',
    sourcemap: process.env.ELECTRON_SOURCEMAP === '1',
    clean: true,
    splitting: false,
    dts: false,
    // The build flavour and Steam app id are baked in here, never read from the player's environment (SR-A1).
    define: electronBuildDefines(process.env),
    external: ['electron', 'steamworks.js']
});
