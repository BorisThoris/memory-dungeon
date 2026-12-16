import type { Material, WebGLRenderer } from 'three';

/**
 * A warmed shader program's first use, done before play needs it (2026-11-13).
 *
 * `renderer.compile` hands the driver a program to link, but three reads it back (its info log,
 * its uniform locations) only the first time something draws with it, and that read waits for the
 * link to finish. On a Mali-G57 tablet the link was still pending at the first flip and the first
 * match, whose frames stalled about 70ms in `getProgramInfoLog` under `getUniforms` although every
 * program had been compiled with the board. This waits, off the frame, until the driver says each
 * program is linked (`isReady`, which never blocks where `KHR_parallel_shader_compile` exists), then
 * does that first read while the board is still loading. Without the extension a program reports
 * ready at once and is read at once: the wait moves into the board's load, which is the point.
 */
interface WarmableProgram {
    isReady(): boolean;
    getUniforms(): unknown;
}

/**
 * Give up on a program that never reports ready after this many looks, about 30 s. Looking is one
 * non-blocking `isReady` per program a frame, so the bound is generous: the 300 looks (4.8 s) it
 * replaced could abandon a slow link on a loaded tablet and leave it to the first flip. A lost
 * context ends the wait at once (`isContextLost`); its programs compile again on their first use.
 */
export const SHADER_FIRST_USE_MAX_LOOKS = 1875;

type ProgramHolder = { currentProgram?: WarmableProgram; programs?: Map<string, WarmableProgram> };

/**
 * Every program the materials hold: a transparent double-sided material is drawn in two passes,
 * back faces then front, with a program each (`programs`), and `currentProgram` is only the last one
 * compiled. Both are read here, or the other pass waits for its link on the first frame that draws it.
 */
const programsOf = (renderer: Pick<WebGLRenderer, 'properties'>, materials: Iterable<Material>): Set<WarmableProgram> => {
    const programs = new Set<WarmableProgram>();
    for (const material of materials) {
        const held = renderer.properties.get(material) as ProgramHolder | undefined;
        for (const program of held?.programs?.values() ?? []) programs.add(program);
        if (held?.currentProgram) programs.add(held.currentProgram);
    }
    return programs;
};

export const finishShaderProgramsOffFrame = (
    renderer: Pick<WebGLRenderer, 'properties'> & { getContext?: () => { isContextLost(): boolean } },
    materials: Iterable<Material>,
    schedule: (step: () => void) => void = (step) => setTimeout(step, 16)
): void => {
    const pending = programsOf(renderer, materials);
    let looks = 0;
    const step = (): void => {
        looks += 1;
        if (renderer.getContext?.().isContextLost()) return;
        for (const program of pending) {
            try {
                if (program.isReady()) {
                    program.getUniforms();
                    pending.delete(program);
                }
            } catch {
                // A program the context lost: it compiles again on its first use.
                pending.delete(program);
            }
        }
        if (pending.size > 0 && looks < SHADER_FIRST_USE_MAX_LOOKS) schedule(step);
    };
    step();
};
