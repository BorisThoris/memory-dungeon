/**
 * The game lab's command line. Run: yarn -s lab <script.json>   or   echo '<json>' | yarn -s lab
 *
 * Reads one JSON script (a file, or stdin when no file or "-" is given), plays it through the game's own rules
 * (`scripts/game-lab-core.ts`) and prints one JSON object. Errors are JSON too, never a stack; the exit code is 0
 * when every action was accepted, 1 when one was refused or failed, 2 when the input could not be read.
 *
 *   {"start": {"seed": 42}, "actions": [{"study": true}, {"flip": 0}, {"flip": 1}, {"resolve": true}], "inspect": ["run", "board"]}
 *   {"start": {"hallRoom": "bomb"}, "actions": [{"walk": true}]}
 *   {"list": "rooms"}
 *
 * `--pretty` indents the output. Docs: docs/internal-wiki/GAME_LAB.md.
 */
import { readFileSync } from 'node:fs';
import { labErrorJson, runLabScript } from './game-lab-core';

const readInput = (path: string | undefined): string => (path === undefined || path === '-' ? readFileSync(0, 'utf8') : readFileSync(path, 'utf8'));

const main = (): void => {
    const argv = process.argv.slice(2);
    const pretty = argv.includes('--pretty');
    const path = argv.find((arg) => !arg.startsWith('--'));
    const print = (value: unknown): void => {
        process.stdout.write(`${JSON.stringify(value, null, pretty ? 2 : undefined)}\n`);
    };
    let input: unknown;
    try {
        input = JSON.parse(readInput(path));
    } catch (error) {
        print({ ok: false, error: { ...labErrorJson(error), kind: 'input' } });
        process.exitCode = 2;
        return;
    }
    const output = runLabScript(input);
    print(output);
    process.exitCode = output.ok ? 0 : 1;
};

main();
