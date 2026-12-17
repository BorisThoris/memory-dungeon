import { tr } from '../../shared/i18n';
import { defineMechanic } from '../define';

/**
 * Kit marks: for each start (no kit, or a kit), the deepest Depth at which the Warden fell with it (`kit-marks-rules.ts`).
 *
 * Written by `yarn new:mechanic progression.kit_marks`: this file is the only place its graph node and edges, ledger entry,
 * census answer, hall rooms and Codex copy are written (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'progression.kit_marks',
    node: {
        label: 'Kit marks',
        kind: 'progression',
        role: 'felling_the_warden_marks_the_start_the_run_made_at_its_depth_a_goal_per_kit_never_a_power',
        evidence: [
            'src/shared/kit-marks-rules.ts',
            'src/shared/descent-record.ts',
            'src/renderer/store/runResolutionController.ts',
            'src/renderer/components/ChooseYourPathScreen.tsx'
        ],
        reads: ['depth', 'startingKit', 'wardenOutcome', 'endless', 'kitMarks'],
        writes: ['kitMarks'],
        enables: [],
        blocks: [],
        softlockGuards: ['a-mark-changes-no-run', 'a-mark-only-rises'],
        tests: ['src/shared/kit-marks-rules.test.ts', 'src/shared/test-hall-rooms.test.ts']
    },
    edges: [
        { source: 'hazard.warden', target: 'progression.kit_marks', kind: 'triggers', label: 'the Warden felled (the win, or Endless gone on from it) marks the run’s start at its Depth' },
        { source: 'progression.kit_marks', target: 'feedback.gameplay_hud', kind: 'displays', label: 'each start’s mark on the setup sheet, and the starts still unmarked in the chase list after a win' }
    ],
    ledger: {
        verdict: 'changed',
        generation: 307,
        present: ['KIT_MARK_STARTS', 'kitMarkFromRun', 'recordKitMark', 'normalizeKitMarks', 'startsUnmarkedAt', 'kitMarks'],
        note: 'The endgame audit (2026-12-17, `docs/product/ENDGAME_HOOKS_2026-12-17.md`): Balatro marks each deck with the highest stake won, and the game had no per-start goal after a win. A start (no kit, or one of the shipped kits) is marked with the deepest Depth the Warden fell at with it, Endless gone on from it included; a mark only rises, unlocks nothing and changes no run. Kept as `playerStats.kitMarks` (save policy v19), shown on the setup sheet and in the chase list. Checked by unit tests and the `kit-marks` hall room.'
    },
    census: {
        exemption: {
            generation: 307,
            reason: 'A mark is written to the profile when a run that felled the Warden ends; it changes nothing in any floor, so a census of floors has nothing to count. The unit tests and the hall room hold it to the Warden and the Depth.'
        }
    },
    hall: { rooms: ['kit-marks'] },
    codex: {
        topic: {
            list: 'scoring',
            entry: {
                id: 'kit_marks',
                title: tr.s('Kit marks'),
                description: tr.s('Each start keeps a mark: the deepest Depth at which the Warden fell with it, with no kit or with each starting kit. Going on into Endless after the Warden counts too. A mark only rises, unlocks nothing and changes no run. The setup sheet shows every start’s mark, and after a win the results list the starts not yet marked at that Depth.')
            }
        }
    }
});
