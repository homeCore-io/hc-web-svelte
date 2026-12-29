/**
 * Which plugins carry their own screens (`GET /plugins/ui`), and where they
 * go. Read once while the app is open, and again when a plugin starts,
 * stops or says something new about itself.
 */
import { defineListTools } from './listTools.svelte.js';
import { defineMap } from './map.js';
import { definePickers } from './pickers.svelte.js';
import { live } from '../live.svelte.js';

/** The `host` interface this app offers. */
export const HOST_API = 1;

export interface UiSlot {
	slot:
		| 'plugin.page'
		| 'plugin.devices'
		| 'plugin.tab'
		| 'plugin.settings'
		| 'device.panel'
		| 'device.section'
		| 'rule.step'
		| 'device.card'
		| 'dashboard.card'
		| 'app.page'
		| string;
	element: string;
	/**
	 * A `plugin.tab`: its name in the page's address (`?tab=network`). An
	 * `app.page`: its name in the app's (`/everywhere/weather`).
	 */
	id?: string;
	/** An `app.page`: where the app lists it. Only `everywhere` for now. */
	section?: string;
	/** An `app.page`: its symbol in the app's navigation (`weather`). */
	icon?: string;
	device_types?: string[];
	/** A dashboard card's name in "Add a card". */
	label?: string;
	description?: string;
	/** A card's sizes; every size when absent. */
	forms?: ('compact' | 'standard' | 'large')[];
	/** A dashboard card's settings element. */
	settings?: string;
	/** A look's drawing: the families it draws; a look's piece: the pieces it is. */
	draws?: string[];
	/** A look's symbols: their names. */
	symbols?: string[];
	/** A look's drawing made in Rive: its file in the UI's folder (rive/source.ts). */
	rive?: string;
	/** The version of the values a Rive drawing expects. */
	values?: number;
	artboard?: string;
	stateMachine?: string;
	/** A look drawing's choices, on or off, shown under it in the look editor. */
	options?: { id: string; label: string; type: 'boolean'; default?: boolean }[];
}

/** One of a plugin's slots for the looks (13 §12), with its id in a look: `plugin:{plugin}/{element}`. */
export interface LookSlot {
	id: string;
	pluginId: string;
	ui: PluginUi;
	slot: UiSlot;
}

/** A look's id for a plugin's drawing or piece. */
export const lookSlotId = (pluginId: string, element: string) => `plugin:${pluginId}/${element}`;
/** The tabs every plugin's page has: a plugin's own tab can't take one of these names. */
export const OWN_TABS = ['overview', 'devices', 'settings', 'logs', 'about'];

export interface PluginUi {
	host_api: number;
	version: string;
	/** A hash of its files: each build has its own address. */
	build: string;
	entry: string;
	slots: UiSlot[];
}

/** What a plugin's `rule.step` element class offers the editor. */
export interface StepClass {
	accepts?(value: Record<string, unknown>): boolean;
	describe?(host: unknown, deviceIds: string[], value: Record<string, unknown>): string | undefined;
}

class PluginUis {
	byPlugin = $state<Record<string, PluginUi>>({});
	loaded = $state(false);
	/** Each plugin's `rule.step` class, once its module has loaded. */
	steps = $state<Record<string, StepClass>>({});
	#started = false;
	#reading: Promise<void> | null = null;
	#again = false;

	ensure(): void {
		if (this.#started) return;
		this.#started = true;
		void this.load();
		live.listen((f) => {
			const t = (f as { type?: string }).type;
			if (
				t === 'plugin_capabilities' ||
				t === 'plugin_registered' ||
				t === 'plugin_offline' ||
				t === 'plugin_status_changed'
			)
				void this.load();
		});
	}

	/**
	 * Read the list. Asked again while one read is under way (a plugin says
	 * several things as it starts), it is read once more afterwards, not once
	 * per asking.
	 */
	load(): Promise<void> {
		if (this.#reading) {
			this.#again = true;
			return this.#reading;
		}
		const run = async (): Promise<void> => {
			do {
				this.#again = false;
				await this.#read();
			} while (this.#again);
		};
		this.#reading = run().finally(() => (this.#reading = null));
		return this.#reading;
	}

	async #read(): Promise<void> {
		try {
			const r = await fetch('/api/v1/plugins/ui');
			const list = r.ok ? ((await r.json()) as { plugin_id: string; ui: PluginUi }[]) : [];
			// Only what this app can host.
			this.byPlugin = Object.fromEntries(
				list.filter((x) => x.ui.host_api === HOST_API).map((x) => [x.plugin_id, x.ui])
			);
			// A step's words are needed wherever an automation is shown, so a
			// plugin with its own step form is loaded now, not when one opens.
			for (const [id, ui] of Object.entries(this.byPlugin)) {
				const slot = ui.slots.find((x) => x.slot === 'rule.step');
				if (slot)
					void loadModule(id, ui, slot.element)
						.then(() => {
							const cls = customElements.get(elementFor(id, slot.element)) as unknown as
								StepClass | undefined;
							if (cls) this.steps = { ...this.steps, [id]: cls };
						})
						.catch(() => {});
			}
		} catch {
			this.byPlugin = {};
		}
		this.loaded = true;
	}

	/** Every plugin's dashboard cards, for "Add a card". */
	cards(): { pluginId: string; ui: PluginUi; slot: UiSlot }[] {
		return Object.entries(this.byPlugin).flatMap(([pluginId, ui]) =>
			ui.slots.filter((s) => s.slot === 'dashboard.card').map((slot) => ({ pluginId, ui, slot }))
		);
	}

	/** The plugins' slots of one of the looks' kinds, `look.drawing` for lights, say. */
	looks(slot: 'look.drawing' | 'look.piece' | 'look.symbol', draws?: string): LookSlot[] {
		return Object.entries(this.byPlugin).flatMap(([pluginId, ui]) =>
			ui.slots
				// homeCore passes slots on as written, so the app checks what it needs: a name.
				.filter(
					(s) =>
						s.slot === slot &&
						!!s.label?.trim() &&
						(draws === undefined || s.draws?.includes(draws))
				)
				.map((s) => ({ id: lookSlotId(pluginId, s.element), pluginId, ui, slot: s }))
		);
	}

	/** A plugin's drawing, piece or symbol set by its id in a look, if the plugin still offers it. */
	look(id: string): LookSlot | undefined {
		const m = /^plugin:([^/]+)\/([^#]+)/.exec(id);
		if (!m) return undefined;
		const [, pluginId, element] = m;
		const ui = this.byPlugin[pluginId!];
		const slot = ui?.slots.find((s) => s.slot.startsWith('look.') && s.element === element);
		return ui && slot
			? { id: lookSlotId(pluginId!, element!), pluginId: pluginId!, ui, slot }
			: undefined;
	}

	/** A dashboard card by its plugin and element. */
	card(pluginId: string, element: string): { ui: PluginUi; slot: UiSlot } | undefined {
		const ui = this.byPlugin[pluginId];
		const slot = ui?.slots.find((s) => s.slot === 'dashboard.card' && s.element === element);
		return ui && slot ? { ui, slot } : undefined;
	}

	/**
	 * A plugin's own tabs on its page (`plugin.tab`), in the order it declared
	 * them. homeCore passes slots on as written, so the app checks what it
	 * needs: an id for the address that isn't one of the page's own or used
	 * twice, and a label.
	 */
	tabs(pluginId: string | undefined): { ui: PluginUi; slot: UiSlot; id: string; label: string }[] {
		const ui = pluginId ? this.byPlugin[pluginId] : undefined;
		const seen = new Set<string>(OWN_TABS);
		const out: { ui: PluginUi; slot: UiSlot; id: string; label: string }[] = [];
		for (const slot of ui?.slots ?? []) {
			if (slot.slot !== 'plugin.tab') continue;
			const id = slot.id;
			const label = typeof slot.label === 'string' ? slot.label.trim() : '';
			if (typeof id !== 'string' || !/^[a-z][a-z0-9_-]{0,31}$/.test(id) || seen.has(id) || !label)
				continue;
			seen.add(id);
			out.push({ ui: ui!, slot, id, label });
		}
		return out;
	}

	/**
	 * Pages the plugins add to the app itself (`app.page`), in a section of
	 * its navigation: Weather under Everywhere, say. As with tabs, the app
	 * checks what it needs: an id for the address, not one of the section's
	 * own (`taken`) or used twice, and a label. The first plugin to name an
	 * id has it.
	 */
	pages(
		section: 'everywhere',
		taken: readonly string[] = []
	): { pluginId: string; ui: PluginUi; slot: UiSlot; id: string; label: string }[] {
		const seen = new Set<string>(taken);
		const out: { pluginId: string; ui: PluginUi; slot: UiSlot; id: string; label: string }[] = [];
		for (const [pluginId, ui] of Object.entries(this.byPlugin).sort(([a], [b]) =>
			a.localeCompare(b)
		)) {
			for (const slot of ui.slots) {
				if (slot.slot !== 'app.page' || slot.section !== section) continue;
				const id = slot.id;
				const label = typeof slot.label === 'string' ? slot.label.trim() : '';
				if (typeof id !== 'string' || !/^[a-z][a-z0-9_-]{0,31}$/.test(id) || seen.has(id) || !label)
					continue;
				seen.add(id);
				out.push({ pluginId, ui, slot, id, label });
			}
		}
		return out;
	}

	/** The pages plugins add under Everywhere, beside the house's own views. */
	everywhere(): { pluginId: string; ui: PluginUi; slot: UiSlot; id: string; label: string }[] {
		return this.pages('everywhere', ['lights', 'media', 'climate', 'security', 'water']);
	}

	/** The element for a slot of a plugin, if it declared one. */
	find(
		pluginId: string | undefined,
		slot: string,
		deviceType?: string | null
	): { ui: PluginUi; slot: UiSlot } | undefined {
		const ui = pluginId ? this.byPlugin[pluginId] : undefined;
		const s = ui?.slots.find(
			(x) =>
				x.slot === slot &&
				(slot === 'plugin.page' ||
					slot === 'plugin.devices' ||
					!x.device_types?.length ||
					x.device_types.includes(deviceType ?? ''))
		);
		return ui && s ? { ui, slot: s } : undefined;
	}
}

export const pluginUis = new PluginUis();

/**
 * Where its module is: asked of the running plugin, which carries it, through
 * homeCore (`GET /plugins/{id}/ui/{build}/{file}`). A build never changes, so
 * the browser keeps it.
 */
export const moduleUrl = (pluginId: string, ui: PluginUi) =>
	`/api/v1/plugins/${encodeURIComponent(pluginId)}/ui/${encodeURIComponent(ui.build)}/${ui.entry
		.split('/')
		.map(encodeURIComponent)
		.join('/')}`;

const loading = new Map<string, Promise<void>>();
/**
 * Which build defined each element. A page can define an element only once:
 * when a plugin is updated while the app is open, its new build can't replace
 * the elements the old one defined until the app is reloaded.
 */
const definedBy = new Map<string, string>();

/** Whether `element` is still the one an older build of this plugin defined. */
export const isStale = (element: string, ui: PluginUi): boolean => {
	const was = definedBy.get(element);
	return was !== undefined && was !== ui.build;
};

/**
 * Elements a second copy of a plugin defined under another name. Two copies
 * (`plugin.zwave`, `plugin.zwave-2`) bring the same screens, each its own
 * module, and a page can define a name only once: the copy that loads second
 * defines its elements as `<name>--<its id>`. Plugin id → name → defined as.
 */
const renamed = new Map<string, Map<string, string>>();
/** The plugin that defined each element name first. */
const ownerOf = new Map<string, string>();

/** The name `pluginId`'s `element` is defined under on this page. */
export const elementFor = (pluginId: string, element: string): string =>
	renamed.get(pluginId)?.get(element) ?? element;

/** Whether `pluginId`'s own `element` is defined (not another copy's). */
export const definedFor = (pluginId: string, element: string): boolean =>
	renamed.get(pluginId)?.has(element) || (ownerOf.get(element) ?? pluginId) === pluginId
		? !!customElements.get(elementFor(pluginId, element))
		: false;

/** A valid custom element name for a copy's element. */
const copyName = (element: string, pluginId: string) =>
	`${element}--${pluginId.toLowerCase().replace(/[^a-z0-9-]/g, '-')}`;

// One import at a time: `customElements.define` is redirected while one runs.
let importing: Promise<unknown> = Promise.resolve();

/** Import a plugin's module, defining any name already taken under a copy's name. */
function importFor(pluginId: string, url: string): Promise<void> {
	const run = async () => {
		// The app's own elements first, so a plugin's screen finds them.
		definePickers();
		defineMap();
		defineListTools();
		const registry = window.customElements;
		const define = registry.define.bind(registry);
		registry.define = (name, ctor, options) => {
			const owner = ownerOf.get(name);
			if (registry.get(name) && owner !== undefined && owner !== pluginId) {
				const alt = copyName(name, pluginId);
				const mine = renamed.get(pluginId) ?? new Map<string, string>();
				mine.set(name, alt);
				renamed.set(pluginId, mine);
				if (!registry.get(alt)) define(alt, ctor, options);
				return;
			}
			ownerOf.set(name, pluginId);
			define(name, ctor, options);
		};
		try {
			await import(/* @vite-ignore */ url);
		} finally {
			registry.define = define;
		}
	};
	const p = importing.then(run, run);
	importing = p.catch(() => {});
	return p;
}

/** Import a plugin's module once; resolved when its element is defined. */
export function loadModule(pluginId: string, ui: PluginUi, element: string): Promise<void> {
	// Updated while open: keep the element the old build defined (importing the
	// new one would throw, and the screen would fall back to the generic page).
	if (isStale(element, ui) && customElements.get(elementFor(pluginId, element)))
		return Promise.resolve();
	const url = moduleUrl(pluginId, ui);
	let p = loading.get(url);
	if (!p) {
		p = importFor(pluginId, url).then(() => {
			for (const s of ui.slots) if (!definedBy.has(s.element)) definedBy.set(s.element, ui.build);
		});
		p.catch(() => loading.delete(url));
		loading.set(url, p);
	}
	return p.then(() => defined(elementFor(pluginId, element)));
}

/** How long a loaded module has to define the element its plugin named. */
export const DEFINE_WAIT = 4000;

/**
 * Resolved once `name` is defined. A module that loaded and never defines it
 * (the plugin named an element its screens don't have) is a failure with a
 * reason, not a screen that waits for ever.
 */
function defined(name: string): Promise<void> {
	if (customElements.get(name)) return Promise.resolve();
	return new Promise((resolve, reject) => {
		const t = setTimeout(
			() => reject(new Error(`its screens loaded but have no <${name}>`)),
			DEFINE_WAIT
		);
		void customElements.whenDefined(name).then(() => {
			clearTimeout(t);
			resolve();
		});
	});
}

/** A screen still not shown after this long says so (PluginSlot). */
export const SLOW_AFTER = 5000;

/**
 * How long to wait before loading a plugin's screens again after try number
 * `failures` failed (1 for the first). A slot whose caller shows something
 * else instead (`gives up`) is handed over after three more tries; one with
 * nothing else to show keeps trying, every half minute.
 */
export function retryDelay(failures: number, givesUp: boolean): number | undefined {
	const waits = [1500, 4000, 10_000];
	return waits[failures - 1] ?? (givesUp ? undefined : 30_000);
}

/** Every device a step sets — a SetDeviceState, or a Parallel of them — or null. */
export function stepTargets(action: unknown): string[] | null {
	if (!action || typeof action !== 'object') return null;
	const a = action as Record<string, unknown>;
	const one = a.SetDeviceState as Record<string, unknown> | undefined;
	if (one && typeof one.device_id === 'string') return [one.device_id];
	const many = (a.Parallel as { actions?: unknown[] } | undefined)?.actions;
	if (!Array.isArray(many) || !many.length) return null;
	const ids = many.map((x) => stepTargets(x));
	return ids.every((x) => x?.length === 1) ? ids.map((x) => x![0]!) : null;
}
