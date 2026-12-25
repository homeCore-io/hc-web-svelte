// scripts/style-guard.js, run as CI runs it, over small made-up sources.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const guard = path.resolve('scripts/style-guard.js');
const tokens = path.resolve('src/app.css');

/** Runs the guard over `files` in a folder of its own; what it said and how it ended. */
function run(
	files: Record<string, string>,
	more: string[] = [],
	dir = mkdtempSync(path.join(tmpdir(), 'sg-'))
) {
	for (const [name, text] of Object.entries(files)) {
		mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
		writeFileSync(path.join(dir, name), text);
	}
	const args = [guard, 'src', '--tokens', tokens, '--baseline', 'baseline.json', ...more];
	try {
		return {
			code: 0,
			out: execFileSync('node', args, { cwd: dir, encoding: 'utf8', stdio: 'pipe' }),
			dir
		};
	} catch (e) {
		const err = e as { status: number; stderr: string; stdout: string };
		return { code: err.status, out: err.stderr + err.stdout, dir };
	}
}
const svelte = (css: string, markup = '') => `${markup}\n<style>\n${css}\n</style>\n`;

describe('the style guard', () => {
	it('passes tokens, mixes of tokens and sizes on the scale', () => {
		const r = run({
			'src/A.svelte': svelte(
				`.a { color: var(--ink); background: color-mix(in srgb, var(--accent) 20%, transparent);
				font-family: var(--font-num); font-size: 14px; border-radius: 10px 0; }
				a:hover { font-size: var(--text-small); border-radius: 50%; }
				@media (min-width: 640px) { .a { font-size: 1.2em; } }`
			)
		});
		expect(r.out).toMatch(/nothing new off the named values in src\./);
		expect(r.code).toBe(0);
	});

	it('refuses a typed color, in a style block, an inline style and CSS in a string', () => {
		const r = run({
			'src/A.svelte': svelte(
				`.a { color: #ff8800; }\n.b { box-shadow: 0 1px rgba(0, 0, 0, 0.3); }`,
				'<p style="background: #fff">x</p>'
			),
			'src/b.ts':
				"export const css = `fill: hsl(20 80% 50%);`;\nexport const data = { color: '#123456' };\n"
		});
		expect(r.code).toBe(1);
		expect(r.out).toMatch(/A\.svelte: 3 color findings, 0 allowed/);
		expect(r.out).toMatch(/b\.ts: 1 color findings/);
		// A color kept as data in an object is not CSS.
		expect(r.out).not.toMatch(/123456/);
	});

	it('refuses a font that is not a token and sizes off the scale', () => {
		const r = run({
			'src/a.css': `.a { font-family: Arial, sans-serif; font-size: 17px; border-radius: 5px; }\n#add { font-size: 12px; }`
		});
		expect(r.code).toBe(1);
		expect(r.out).toMatch(/1 font findings/);
		expect(r.out).toMatch(/2 size findings/);
	});

	it('lets a line say it is data, or why it stays', () => {
		const r = run({
			'src/A.svelte': svelte(
				`.a { color: #ff8800; /* style-guard: data */ }
				/* style-guard: ok the camera picture is always black */
				.b { background: #000; }`
			)
		});
		expect(r.code).toBe(0);
	});

	it('never checks where the named values are defined', () => {
		expect(run({ 'src/app.css': ':root { --accent: #ffb020; }' }).code).toBe(0);
	});

	it('counts what was there in a baseline, and fails only on more', () => {
		const first = run({ 'src/A.svelte': svelte('.a { color: #111; font-size: 17px; }') }, [
			'--update-baseline'
		]);
		expect(first.code).toBe(0);
		expect(JSON.parse(readFileSync(path.join(first.dir, 'baseline.json'), 'utf8'))).toEqual({
			'src/A.svelte': { color: 1, size: 1 }
		});
		const same = run({}, [], first.dir);
		expect(same.code).toBe(0);
		expect(same.out).toMatch(/2 from before remain: color 1, font 0, size 1/);
		const more = run(
			{ 'src/A.svelte': svelte('.a { color: #111; font-size: 17px; }\n.b { color: #222; }') },
			[],
			first.dir
		);
		expect(more.code).toBe(1);
		expect(more.out).toMatch(/2 color findings, 1 allowed/);
		const fewer = run({ 'src/A.svelte': svelte('.a { font-size: 17px; }') }, [], first.dir);
		expect(fewer.code).toBe(0);
		expect(fewer.out).toMatch(/run with --update-baseline to lower it/);
	});

	// Plugins run a copy from core (sdk/ui), with the scale kept beside it.
	const core = path.resolve('../../core/sdk/ui');
	it.skipIf(!existsSync(path.join(core, 'style-guard.js')))(
		"core's copy and its scale match this one",
		() => {
			expect(readFileSync(path.join(core, 'style-guard.js'), 'utf8')).toBe(
				readFileSync(guard, 'utf8')
			);
			const dir = mkdtempSync(path.join(tmpdir(), 'sg-'));
			execFileSync('node', [guard, '--write-scale', path.join(dir, 'scale.json')], {
				encoding: 'utf8'
			});
			expect(readFileSync(path.join(core, 'style-guard.scale.json'), 'utf8')).toBe(
				readFileSync(path.join(dir, 'scale.json'), 'utf8')
			);
		}
	);
});
