import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { bare } from './bare.js';

/** Every source file under `dir`, tests left out. */
function sources(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
		const path = join(dir, e.name);
		if (e.isDirectory()) return sources(path);
		return /\.(ts|svelte)$/.test(e.name) && !/\.test\.ts$/.test(e.name) ? [path] : [];
	});
}

describe('a request that carries nothing', () => {
	it('says it is JSON, so the app’s server does not take it for a form', () => {
		expect(bare('POST')).toEqual({
			method: 'POST',
			headers: { 'content-type': 'application/json' }
		});
	});

	// Sign out once failed without a word: its POST named no content, and the
	// app's server refuses that as a cross-site form. homeCore's own paths
	// (/api/v1) are passed through before that check, so only /ui matters.
	it('is never sent to the app’s own server without saying so', () => {
		const naked = /fetch\(\s*[`'"]\/ui\/[^,]*,\s*\{\s*method:\s*'(POST|PUT|PATCH|DELETE)'\s*\}/;
		const found = sources('src').filter((f) => naked.test(readFileSync(f, 'utf8')));
		expect(found).toEqual([]);
	});
});
