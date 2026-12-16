import type { WebGLRenderer } from 'three';

/**
 * Whether three checks each shader program for errors on its first use (2026-12-16).
 *
 * The check reads the program's and both shaders' info logs (`getProgramInfoLog`, `getShaderInfoLog`) on
 * a program's first draw, and those reads wait for the GPU process to link it: in the performance study
 * they were 26 to 71% of a turn's main-thread time (`docs/product/PERFORMANCE_STACK_STUDY_2026-12-16.md`).
 * Most of that went once the board's warm-up covered what play draws; measured with the warm-up fixed,
 * checks on and off showed no difference in play. Off, a program the warm-up still misses costs only its
 * uniform lookup, not three log reads. A shipped build's shaders do not change, so the check stays in the
 * builds that find a broken one: the dev server and the e2e build, whose tests fail on the console error
 * a bad shader logs. A perf-seam build (VITE_PERF_SEAM=1) turns it back on with a localStorage key.
 */
const shaderErrorChecksEnabled = (): boolean =>
    import.meta.env.DEV ||
    import.meta.env.MODE === 'e2e' ||
    (import.meta.env.VITE_PERF_SEAM === '1' && globalThis.localStorage?.getItem('memory-dungeon.perf.check-shader-errors') === '1');

export const applyShaderErrorChecks = (gl: Pick<WebGLRenderer, 'debug'>): void => {
    gl.debug.checkShaderErrors = shaderErrorChecksEnabled();
};
