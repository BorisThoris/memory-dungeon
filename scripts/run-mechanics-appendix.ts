import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildMechanicsCatalogAppendixMarkdown } from '../src/shared/mechanics-catalog-appendix-builder';

const out = join(process.cwd(), 'docs', 'gameplay', 'GAMEPLAY_MECHANICS_CATALOG.auto-appendix.md');

/*
 * The stamp says when the appendix's content last changed, not when the generator last ran: a regen that changes
 * nothing else keeps the old stamp, so it leaves the tree clean (and the repo model's hash of this file unchanged).
 */
const STAMP = /^\*\*Generated:\*\* .*$/mu;
const withoutStamp = (markdown: string): string => markdown.replace(STAMP, '').replace(/\r\n/g, '\n');

const fresh = buildMechanicsCatalogAppendixMarkdown();
const previous = existsSync(out) ? readFileSync(out, 'utf8') : null;
if (previous !== null && withoutStamp(previous) === withoutStamp(fresh)) {
    console.log('Unchanged', out);
} else {
    writeFileSync(out, fresh, 'utf8');
    console.log('Wrote', out);
}
