/**
 * Every page, at phone widths, in a real browser: nothing may make the page
 * scroll sideways, and nothing may scroll sideways inside it unless it is
 * a row meant to (marked `data-scroll-x`), and no text field may be under
 * 16 px (iOS zooms in on it and stays zoomed). Plugin screens and each page's
 * tabs included. The static half is scripts/phone-guard.js (in lint).
 *
 *   HC_APP=http://host:port HC_USER=… HC_PASS=… npm run check:phone
 *
 * Needs Chrome (CHROME, default google-chrome) and an app signed in to a
 * homeCore with devices, plugins and automations: the sandbox, before a
 * release. Optional: WIDTHS=360,390 (default), PAGES=/a,/b (only those),
 * SHOTS=dir (a screenshot of each). Exits 1 when anything is too wide.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const base = (process.env.HC_APP ?? '').replace(/\/$/, '');
if (!base) {
	console.error('Set HC_APP to the app to check, e.g. HC_APP=http://127.0.0.1:5173.');
	process.exit(2);
}
const widths = (process.env.WIDTHS ?? '360,390').split(',').map(Number);
const port = 9400 + Math.floor(Math.random() * 400);
const profile = mkdtempSync(path.join(tmpdir(), 'phone-check-'));
const chrome = spawn(
	process.env.CHROME ?? 'google-chrome',
	[
		'--headless=new',
		`--remote-debugging-port=${port}`,
		`--user-data-dir=${profile}`,
		'--no-first-run',
		'about:blank'
	],
	{ stdio: 'ignore' }
);
const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
let targets;
for (let i = 0; i < 50 && !targets; i++) {
	try {
		targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
	} catch {
		await sleep(200);
	}
}
if (!targets) {
	console.error('Chrome did not start (set CHROME to its path).');
	process.exit(2);
}
const ws = new WebSocket(
	targets.find((/** @type {{ type: string }} */ t) => t.type === 'page').webSocketDebuggerUrl
);
await new Promise((r) => (ws.onopen = r));
let id = 0;
const waiting = new Map();
ws.onmessage = (/** @type {MessageEvent} */ m) => {
	const d = JSON.parse(m.data);
	if (d.id && waiting.has(d.id)) {
		waiting.get(d.id)(d);
		waiting.delete(d.id);
	}
};
/** @type {(method: string, params?: object) => Promise<any>} */
const send = (method, params = {}) =>
	new Promise((r) => {
		const i = ++id;
		waiting.set(i, r);
		ws.send(JSON.stringify({ id: i, method, params }));
	});
/** @type {(expr: string) => Promise<any>} */
const run = async (expr) =>
	(await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }))
		.result?.result?.value;
const done = (/** @type {number} */ code) => {
	chrome.kill();
	process.exit(code);
};

await send('Page.enable');
await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
await send('Emulation.setUserAgentOverride', {
	userAgent:
		'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
});
await send('Page.navigate', { url: `${base}/login` });
await sleep(2500);
if (process.env.HC_USER) {
	const login = JSON.stringify({
		username: process.env.HC_USER,
		password: process.env.HC_PASS ?? ''
	});
	const status = await run(
		`fetch('/ui/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: ${JSON.stringify(login)} }).then((r) => r.status)`
	);
	if (status !== 200) {
		console.error(`Sign-in answered ${status}.`);
		done(2);
	}
}

// ---- the pages: every route, a real id for each [param], every plugin's page ----
/** @param {string} dir @returns {string[]} */
const routes = (dir, at = '') =>
	readdirSync(dir).flatMap((name) => {
		const p = path.join(dir, name);
		if (!statSync(p).isDirectory()) return name === '+page.svelte' ? [at || '/'] : [];
		return name.startsWith('(') ? routes(p, at) : routes(p, `${at}/${name}`);
	});
const ids = await run(`(async () => {
	const get = async (p) => { try { const r = await fetch('/api/v1' + p); return r.ok ? await r.json() : []; } catch { return []; } };
	const [devices, rooms, scenes, rules, plugins, people] = await Promise.all(['/devices', '/rooms', '/scenes', '/automations', '/plugins', '/auth/users'].map(get));
	const list = (x) => (Array.isArray(x) ? x : []);
	return {
		devices: [...new Map(list(devices).map((d) => [d.plugin_id + d.device_type, d.device_id])).values()],
		room: list(rooms)[0]?.id, scene: list(scenes)[0]?.id, rule: list(rules)[0]?.id, person: list(people)[0]?.id,
		plugins: list(plugins).map((p) => p.plugin_id)
	};
})()`);
let pages = [];
for (const r of routes('src/routes')) {
	if (/\/login$|\/display$/.test(r)) continue;
	if (!r.includes('[')) {
		pages.push(r);
		continue;
	}
	if (r === '/settings/devices/[id]')
		pages.push(
			...ids.devices.map((/** @type {string} */ d) => `/settings/devices/${encodeURIComponent(d)}`)
		);
	else if (r === '/settings/plugins/[id]')
		pages.push(
			...ids.plugins.map((/** @type {string} */ p) => `/settings/plugins/${encodeURIComponent(p)}`)
		);
	else if (r === '/rooms/[id]' && ids.room) pages.push(`/rooms/${ids.room}`);
	else if (r === '/settings/scenes/[id]' && ids.scene) pages.push(`/settings/scenes/${ids.scene}`);
	else if (r.startsWith('/settings/automations/[id]') && ids.rule)
		pages.push(r.replace('[id]', ids.rule));
	else if (r === '/settings/people/[id]' && ids.person)
		pages.push(`/settings/people/${ids.person}`);
	else if (r === '/everywhere/[view]')
		pages.push(...['lights', 'climate', 'security', 'media'].map((v) => `/everywhere/${v}`));
}
if (process.env.PAGES) pages = process.env.PAGES.split(',');

// ---- what is too wide on a page as it is now ----
const PROBE = `(() => {
	const vw = document.documentElement.clientWidth;
	const out = { page: document.documentElement.scrollWidth - vw, wide: [], scrolls: [], small: [] };
	const up = (e) => e.parentElement ?? e.getRootNode()?.host ?? null;
	const name = (e) => { let s = e.tagName.toLowerCase(); const c = [...e.classList].filter((x) => !/^s-|svelte-/.test(x)).slice(0, 2); if (c.length) s += '.' + c.join('.'); return s; };
	const where = (e) => { const p = []; for (let x = e, i = 0; x && x.nodeType === 1 && i < 4; x = up(x), i++) p.unshift(name(x)); return p.join(' > '); };
	const meant = (e) => { for (let x = e; x; x = up(x)) if (x.hasAttribute?.('data-scroll-x')) return true; return false; };
	const clipped = (e) => { for (let x = up(e); x && x !== document.body; x = up(x)) if (/auto|scroll|hidden|clip/.test(getComputedStyle(x).overflowX)) return true; return false; };
	const all = []; const walk = (root) => { for (const e of root.querySelectorAll('*')) { all.push(e); if (e.shadowRoot) walk(e.shadowRoot); } }; walk(document);
	for (const e of all) {
		const st = getComputedStyle(e);
		if (st.display === 'none' || st.visibility === 'hidden' || st.position === 'fixed') continue;
		const r = e.getBoundingClientRect(); if (!r.width) continue;
		if (/auto|scroll/.test(st.overflowX) && e.scrollWidth > e.clientWidth + 2 && !/^(TEXTAREA|SELECT|INPUT)$/.test(e.tagName) && !meant(e)) out.scrolls.push(where(e) + ' (' + e.scrollWidth + ' in ' + e.clientWidth + ')');
		if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName) && !/^(checkbox|radio|range|color|button|submit|hidden|file)$/.test(e.type) && parseFloat(st.fontSize) < 16) out.small.push(where(e) + ' (' + st.fontSize + ', iOS zooms in on it)');
		if (r.right > vw + 1 && !clipped(e) && !meant(e)) out.wide.push(where(e) + ' (to ' + Math.round(r.right) + ' of ' + vw + ')');
	}
	out.wide = out.wide.filter((w, i, a) => !a.some((o, j) => j !== i && w.startsWith(o.split(' (')[0] + ' > ')));
	return out;
})()`;
const TABS = `(() => { const all = []; const walk = (root) => { for (const e of root.querySelectorAll('[role=tab]')) all.push(e); for (const e of root.querySelectorAll('*')) if (e.shadowRoot) walk(e.shadowRoot); }; walk(document); window.__tabs = all; return all.length; })()`;

let failed = 0;
for (const w of widths) {
	await send('Emulation.setDeviceMetricsOverride', {
		width: w,
		height: 844,
		deviceScaleFactor: 3,
		mobile: true
	});
	for (const p of pages) {
		await send('Page.navigate', { url: base + p });
		const t0 = Date.now();
		await sleep(1200);
		while (Date.now() - t0 < 30000 && (await run("!!document.getElementById('hc-boot')")))
			await sleep(400);
		await sleep(2500);
		// A page still opening (homeCore not answering, a stale build) has
		// nothing to measure: say so rather than pass it.
		if (await run("!!document.getElementById('hc-boot')")) {
			console.log(
				`NO PAGE   ${w}px ${p}: still opening after 30 s; is the app signed in and homeCore answering?`
			);
			failed++;
			continue;
		}
		/** @type {string[]} */
		const found = [];
		const look = async (/** @type {string} */ label) => {
			const r = await run(PROBE);
			if (!r) {
				found.push(`${label}the page couldn't be measured (the probe returned nothing)`);
				return;
			}
			if (r.page > 0) found.push(`${label}the page is ${r.page}px wider than the screen`);
			for (const x of r.wide) found.push(`${label}sticks out: ${x}`);
			for (const x of r.scrolls) found.push(`${label}scrolls sideways: ${x}`);
			for (const x of r.small) found.push(`${label}text field under 16 px: ${x}`);
		};
		await look('');
		const n = (await run(TABS)) ?? 0;
		for (let i = 0; i < Math.min(n, 8); i++) {
			const label = await run(
				`(() => { const t = window.__tabs[${i}]; if (!t?.isConnected || t.getAttribute('aria-selected') === 'true') return null; t.click(); return t.textContent.trim().slice(0, 24); })()`
			);
			if (label === null) continue;
			await sleep(2000);
			await look(`[${label}] `);
			await run(TABS);
		}
		if (process.env.SHOTS) {
			const s = await send('Page.captureScreenshot', { format: 'png' });
			writeFileSync(
				path.join(process.env.SHOTS, `${w}${p.replace(/\W+/g, '_')}.png`),
				Buffer.from(s.result.data, 'base64')
			);
		}
		const unique = [...new Set(found)];
		console.log(`${unique.length ? 'TOO WIDE' : 'ok      '} ${w}px ${p}`);
		for (const f of unique.slice(0, 6)) console.log(`           ${f}`);
		if (unique.length) failed++;
	}
}
console.log(
	failed
		? `${failed} page(s) too wide for a phone.`
		: `Every page fits a phone (${widths.join(', ')} px).`
);
done(failed ? 1 : 0);
