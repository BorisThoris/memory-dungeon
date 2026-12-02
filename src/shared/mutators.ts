import type { MutatorId, RunState } from './contracts';
import type { MutatorDefinition } from './mechanics-encyclopedia';
import { runArray } from './run-array-guards';

/*
 * Rules only. The catalog lives in `mechanics-encyclopedia.ts` and is imported from there: re-exporting
 * it here put the whole Codex in the rules' import graph (warden-rules -> combo-cash-in -> session-stats ->
 * scoring -> mutators -> encyclopedia -> warden-rules), and the Codex reads warden constants at load time,
 * so any change in import order crashed the boot with a TDZ error (found building the e2e bundle).
 */
export type { MutatorDefinition };

export const hasMutator = (run: RunState, id: MutatorId): boolean =>
    runArray<MutatorId>(run.activeMutators).includes(id);
