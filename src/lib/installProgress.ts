/**
 * A plugin's install on a runtime, as steps to draw: the runtime picks it up,
 * fetches the interpreter, any engine (Zigbee2MQTT) and the plugin's package
 * through homeCore, sets it up and starts it. The runtime says which step it
 * is on and homeCore counts the bytes (core 0.3.23, runtime host 0.2.12);
 * before those there is nothing to draw and the page says so in words.
 */
import { kindName } from '#lib/runtimes.js';

export type InstallStep = 'interpreter' | 'engine' | 'package' | 'setup' | 'starting' | 'failed';

export interface InstallProgress {
	step: InstallStep;
	kind?: string | null;
	version?: string | null;
	/** The last try failed on `step`, and the runtime has not started again yet. */
	failed?: boolean;
	/** Why the last try failed; kept while the runtime tries again. */
	error?: string | null;
	done_bytes?: number | null;
	total_bytes?: number | null;
	/** How long the download has run, for the time left. */
	download_ms?: number | null;
}

export interface Placed {
	version: string;
	/** `node 24.22.3` */
	interpreter?: string | null;
	/** `zigbee2mqtt 2.14.4` */
	engines?: string[];
	progress?: InstallProgress | null;
}

export interface StepRow {
	key: string;
	label: string;
	state: 'done' | 'now' | 'todo';
	/** Under the step that is running: bytes and time left, or what it is doing. */
	detail?: string;
	/** 0 to 1 for a download whose size is known. */
	fraction?: number;
}

const named = (pair: string) => {
	const [kind = '', version = ''] = pair.split(' ');
	return `${kindName(kind)} ${version}`.trim();
};

/** `6.2 MB`, or `640 KB` under a megabyte. */
export const megabytes = (bytes: number) =>
	bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.round(bytes / 1000)} KB`;

/** `about 40 seconds left`, `about 3 minutes left`; nothing until there is a rate to go by. */
export function timeLeft(done: number, total: number, ms: number): string | undefined {
	if (!(done > 0) || !(ms >= 1500) || !(total > done)) return undefined;
	const seconds = ((total - done) / done) * (ms / 1000);
	if (seconds < 5) return 'a few seconds left';
	if (seconds < 90) return `about ${Math.round(seconds / 5) * 5} seconds left`;
	return `about ${Math.round(seconds / 60)} minutes left`;
}

function download(p: InstallProgress, runtime: string): Pick<StepRow, 'detail' | 'fraction'> {
	const done = p.done_bytes ?? undefined;
	const total = p.total_bytes ?? undefined;
	if (done === undefined) return { detail: 'Asking the registry for it' };
	if (total && done >= total)
		return { detail: `${megabytes(total)}, going to ${runtime}`, fraction: 1 };
	if (!total) return { detail: `${megabytes(done)} so far` };
	const left = timeLeft(done, total, p.download_ms ?? 0);
	return {
		detail: `${megabytes(done)} of ${megabytes(total)}${left ? `, ${left}` : ''}`,
		fraction: done / total
	};
}

/**
 * The steps of installing `name` on `runtime`, with the one under way marked.
 * Steps the runtime skips because it already has the file (the interpreter,
 * most often) show as done once it is past them.
 */
export function installSteps(name: string, runtime: string, placed: Placed): StepRow[] {
	const p = placed.progress ?? undefined;
	const rows: (StepRow & { is?: (p: InstallProgress) => boolean })[] = [
		{ key: 'sent', label: `Sent to ${runtime}`, state: 'todo' }
	];
	if (placed.interpreter)
		rows.push({
			key: 'interpreter',
			label: named(placed.interpreter),
			state: 'todo',
			is: (x) => x.step === 'interpreter'
		});
	for (const e of placed.engines ?? [])
		rows.push({
			key: `engine ${e}`,
			label: named(e),
			state: 'todo',
			is: (x) => x.step === 'engine' && `${x.kind} ${x.version}` === e
		});
	rows.push(
		{
			key: 'package',
			label: `${name} ${placed.version}`,
			state: 'todo',
			is: (x) => x.step === 'package'
		},
		{ key: 'setup', label: 'Setting it up', state: 'todo', is: (x) => x.step === 'setup' },
		{ key: 'starting', label: 'Starting it', state: 'todo', is: (x) => x.step === 'starting' }
	);
	// A try that failed starts over at the runtime's next check-in.
	const at = !p || p.step === 'failed' ? 0 : rows.findIndex((r) => r.is?.(p));
	return rows.map(({ is: _is, ...r }, i) => {
		if (i < at) return { ...r, state: 'done' };
		if (i > at) return r;
		if (!p) return { ...r, state: 'now', detail: `Waiting for ${runtime} to pick it up` };
		if (p.step === 'failed' || p.failed)
			return { ...r, state: 'now', detail: 'It failed. It tries again in about half a minute' };
		const fetching = p.step === 'interpreter' || p.step === 'engine' || p.step === 'package';
		return { ...r, state: 'now', ...(fetching ? download(p, runtime) : {}) };
	});
}

/**
 * The step under way in a few words, for a list row: `Zigbee2MQTT 2.14.4, 6.2
 * MB of 11.5 MB`, `Setting it up`. Nothing while the runtime has said nothing.
 */
export function installWord(name: string, runtime: string, placed: Placed): string | undefined {
	if (!placed.progress) return undefined;
	const now = installSteps(name, runtime, placed).find((r) => r.state === 'now');
	if (!now) return undefined;
	if (placed.progress.failed || placed.progress.step === 'failed') return 'the last try failed';
	const bytes = now.fraction !== undefined && now.fraction < 1 ? now.detail?.split(',')[0] : '';
	return bytes ? `${now.label}, ${bytes}` : now.label;
}
