import type { WebGLRenderer } from 'three';

/**
 * Whether three checks each shader program for errors on its first use (2026-12-16).
 *
 * The check reads the program's and both shaders' info logs (`getProgramInfoLog`, `getShaderInfoLog`),
 * which block the main thread until the GPU process has linked the program. In the performance study
 * those reads were 26 to 71% of a turn's main-thread time (`docs/product/PERFORMANCE_STACK_STUDY_2026-12-16.md`).
 * A shipped build's shaders do not change, so the check is for the builds that find a broken one: the
 * dev server and the e2e build, whose tests fail on the console error a bad shader logs. A build made
 * for the performance study (VITE_PERF_SEAM=1) turns it back on with a localStorage key, to measure both.
 */
export const shaderErrorChecksEnabled = (): boolean =>
    import.meta.env.DEV ||
    import.meta.env.MODE === 'e2e' ||
    (import.meta.env.VITE_PERF_SEAM === '1' && globalThis.localStorage?.getItem('memory-dungeon.perf.check-shader-errors') === '1');

export const applyShaderErrorChecks = (gl: Pick<WebGLRenderer, 'debug'>): void => {
    gl.debug.checkShaderErrors = shaderErrorChecksEnabled();
};
