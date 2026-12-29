/**
 * The app's map, as an element a plugin's screen can use:
 *
 *   <hc-map></hc-map>
 *
 *   map.view = { center: [lon, lat], zoom: 7 };        // or { bounds: [w, s, e, n] }
 *   map.images = [{ id, url, bounds: [w, s, e, n] }];   // pictures laid over the map
 *   map.shown = id;                                     // the one picture that shows
 *   map.opacity = 0.7;                                  // of the picture shown
 *   map.shapes = [{ id, geojson, tone: 'warning' }];    // outlines
 *   map.markers = [{ lon, lat, label }];
 *
 * A streets map of the world (OpenFreeMap, drawn by MapLibre) in the app's
 * light or dark, which a person pans and zooms. Every picture in `images`
 * is loaded once and kept; `shown` switches between them at once, so a run
 * of radar frames plays without a flicker. It fires `ready` when the map is
 * drawn and `fail` (detail `{ why, drawn }`) when something can't be had.
 * Without the streets (`drawn: true`), the pictures, shapes and markers are
 * still drawn, on a plain ground. In a browser that can't draw maps at all
 * (no WebGL; `drawn: false`) the element stays empty: show something else.
 *
 * The map's code is large (about 1.5 MB with its worker), so it is fetched
 * only when a page first puts an `<hc-map>` on screen. A plugin checks
 * `customElements.get('hc-map')` and does without in an app from before it.
 */

import type {
	GeoJSONSourceSpecification,
	Map as MapLibre,
	Marker,
	StyleSpecification
} from 'maplibre-gl';

export type MapBounds = [west: number, south: number, east: number, north: number];
export interface MapView {
	center?: [lon: number, lat: number];
	zoom?: number;
	/** Fit this area instead of a center and zoom. */
	bounds?: MapBounds;
}
export interface MapImage {
	id: string;
	url: string;
	bounds: MapBounds;
}
export interface MapShape {
	id: string;
	/** A GeoJSON geometry or feature. */
	geojson: unknown;
	tone?: 'warning' | 'danger' | 'info';
}
export interface MapMarker {
	lon: number;
	lat: number;
	label?: string;
}

const STYLES = {
	light: 'https://tiles.openfreemap.org/styles/positron',
	dark: 'https://tiles.openfreemap.org/styles/dark'
};

/** Whether the app is in its dark theme now. */
function isDark(): boolean {
	const t = document.documentElement.dataset.theme;
	if (t === 'dark') return true;
	if (t === 'light') return false;
	return matchMedia('(prefers-color-scheme: dark)').matches;
}

/** A named value of the app's theme, as the element sees it. */
const themed = (el: Element, name: string, fallback: string) =>
	getComputedStyle(el).getPropertyValue(name).trim() || fallback;

const corners = ([w, s, e, n]: MapBounds): [
	[number, number],
	[number, number],
	[number, number],
	[number, number]
] => [
	[w, n],
	[e, n],
	[e, s],
	[w, s]
];

const SHEET = `
:host { display: block; position: relative; min-height: 120px; overflow: hidden; border-radius: inherit; }
.map { position: absolute; inset: 0; }
.pin { display: flex; align-items: center; gap: 6px; font: 600 var(--text-small, 13px) var(--font, sans-serif); }
.pin i { width: 12px; height: 12px; border-radius: 50%; background: var(--accent, #f2b544);
	box-shadow: 0 0 0 3px var(--bg, #0d1015); }
.pin span { padding: 2px 8px; border-radius: var(--r-s, 6px); background: var(--bg, #0d1015); color: var(--ink, #fff);
	opacity: 0.92; white-space: nowrap; }
.maplibregl-ctrl-attrib { font: var(--text-micro, 11px) var(--font, sans-serif); }
`;

export function defineMap() {
	if (typeof customElements === 'undefined' || customElements.get('hc-map')) return;

	class MapElement extends HTMLElement {
		#view: MapView = {};
		#images: MapImage[] = [];
		#shown: string | null = null;
		#opacity = 0.7;
		#shapes: MapShape[] = [];
		#markers: MapMarker[] = [];

		#map: MapLibre | undefined;
		#styled = false;
		#dark = false;
		#pins: Marker[] = [];
		#lib: typeof import('maplibre-gl') | undefined;
		#theme: MutationObserver | undefined;
		#starting = false;

		get view() {
			return this.#view;
		}
		set view(v: MapView) {
			this.#view = v ?? {};
			this.#place();
		}
		get images() {
			return this.#images;
		}
		set images(v: MapImage[]) {
			this.#images = Array.isArray(v) ? v : [];
			this.#drawImages();
		}
		get shown() {
			return this.#shown;
		}
		set shown(v: string | null) {
			this.#shown = v ?? null;
			this.#show();
		}
		get opacity() {
			return this.#opacity;
		}
		set opacity(v: number) {
			this.#opacity = Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.7;
			this.#show();
		}
		get shapes() {
			return this.#shapes;
		}
		set shapes(v: MapShape[]) {
			this.#shapes = Array.isArray(v) ? v : [];
			this.#drawShapes();
		}
		get markers() {
			return this.#markers;
		}
		set markers(v: MapMarker[]) {
			this.#markers = Array.isArray(v) ? v : [];
			this.#drawMarkers();
		}

		connectedCallback() {
			if (this.#map || this.#starting) return;
			this.#starting = true;
			void this.#start().catch((e: unknown) => {
				this.#starting = false;
				const said = e instanceof Error ? e.message : String(e);
				// MapLibre's own words for this run to a paragraph with a link.
				this.#fail(
					/webgl/i.test(said)
						? 'this browser cannot draw maps (it has no WebGL)'
						: `the map's code could not be loaded: ${said}`,
					false
				);
			});
		}

		disconnectedCallback() {
			this.#theme?.disconnect();
			this.#theme = undefined;
			this.#map?.remove();
			this.#map = undefined;
			this.#styled = false;
			this.#pins = [];
			this.#starting = false;
		}

		#fail(why: string, drawn = true) {
			this.dispatchEvent(
				new CustomEvent('fail', { detail: { why, drawn }, bubbles: true, composed: true })
			);
		}

		async #start() {
			const [lib, worker, css] = await Promise.all([
				import('maplibre-gl'),
				import('maplibre-gl/dist/maplibre-gl-worker.mjs?url'),
				import('maplibre-gl/dist/maplibre-gl.css?inline')
			]);
			if (!this.isConnected) {
				this.#starting = false;
				return;
			}
			this.#lib = lib;
			lib.setWorkerUrl(new URL(worker.default, location.href).href);

			const root = this.shadowRoot ?? this.attachShadow({ mode: 'open' });
			root.replaceChildren();
			const sheet = document.createElement('style');
			sheet.textContent = css.default + SHEET;
			const box = document.createElement('div');
			box.className = 'map';
			root.append(sheet, box);

			this.#dark = isDark();
			const map = new lib.Map({
				container: box,
				style: this.#dark ? STYLES.dark : STYLES.light,
				center: this.#view.center ?? [0, 20],
				zoom: this.#view.zoom ?? 1,
				attributionControl: { compact: true },
				dragRotate: false,
				pitchWithRotate: false,
				maxPitch: 0
			});
			map.touchZoomRotate.disableRotation();
			map.addControl(new lib.NavigationControl({ showCompass: false }), 'top-right');
			this.#map = map;
			this.#place();

			// Streets that can't be had (no way out to the internet, the
			// service down): the rest is drawn on a plain ground, and said.
			let plain = false;
			map.on('error', (e) => {
				if (this.#styled || plain) return;
				plain = true;
				map.setStyle(this.#plain());
				this.#fail(`the street map could not be loaded: ${e.error?.message ?? 'no answer'}`);
			});
			// The credit opens by itself and covers a small map: it starts
			// folded, behind its (i), as it is after the first touch.
			map.once('load', () => {
				box.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
				box.querySelector('.maplibregl-ctrl-attrib')?.removeAttribute('open');
			});
			map.on('style.load', () => {
				this.#styled = true;
				this.#legible();
				this.#drawImages();
				this.#drawShapes();
				this.#drawMarkers();
				this.dispatchEvent(new CustomEvent('ready', { bubbles: true, composed: true }));
			});

			// Light to dark, or back: the streets change with the app.
			this.#theme = new MutationObserver(() => {
				const dark = isDark();
				if (dark === this.#dark || !this.#map) return;
				this.#dark = dark;
				this.#styled = false;
				plain = false;
				this.#map.setStyle(dark ? STYLES.dark : STYLES.light);
			});
			this.#theme.observe(document.documentElement, {
				attributes: true,
				attributeFilter: ['data-theme']
			});
		}

		/**
		 * Names that stay readable over a picture: the streets' own are drawn
		 * for a plain ground, and vanish over heavy rain. Ink on a halo of the
		 * page's ground, in either theme.
		 */
		#legible() {
			const map = this.#map;
			if (!map) return;
			const ink = themed(this, '--ink', this.#dark ? '#e9edf2' : '#1b1f24');
			const ground = themed(this, '--bg', this.#dark ? '#0d1015' : '#ffffff');
			for (const layer of map.getStyle().layers ?? []) {
				if (layer.type !== 'symbol') continue;
				map.setPaintProperty(layer.id, 'text-color', ink);
				map.setPaintProperty(layer.id, 'text-halo-color', ground);
				map.setPaintProperty(layer.id, 'text-halo-width', 1.6);
			}
		}

		/** A map of nothing, in the app's ground color. */
		#plain(): StyleSpecification {
			return {
				version: 8,
				sources: {},
				layers: [
					{
						id: 'ground',
						type: 'background',
						paint: {
							'background-color': themed(this, '--surface', this.#dark ? '#161a21' : '#f1f3f5')
						}
					}
				]
			};
		}

		#place() {
			const map = this.#map;
			if (!map) return;
			const { center, zoom, bounds } = this.#view;
			if (bounds) {
				map.fitBounds(
					[
						[bounds[0], bounds[1]],
						[bounds[2], bounds[3]]
					],
					{ animate: false, padding: 0 }
				);
			} else if (center) {
				map.jumpTo({ center, zoom: zoom ?? map.getZoom() });
			}
		}

		/** Pictures go under the map's own names, so towns stay readable over rain. */
		#underNames(): string | undefined {
			return this.#map?.getStyle().layers?.find((l) => l.type === 'symbol')?.id;
		}

		#drawImages() {
			const map = this.#map;
			if (!map || !this.#styled) return;
			const want = new Map(this.#images.map((i) => [`hc-img-${i.id}`, i]));
			for (const layer of map.getStyle().layers ?? []) {
				if (layer.id.startsWith('hc-img-') && !want.has(layer.id)) {
					map.removeLayer(layer.id);
					map.removeSource(layer.id);
				}
			}
			const before = this.#underNames();
			for (const [id, img] of want) {
				if (map.getSource(id)) continue;
				map.addSource(id, { type: 'image', url: img.url, coordinates: corners(img.bounds) });
				map.addLayer(
					{
						id,
						type: 'raster',
						source: id,
						paint: { 'raster-opacity': 0, 'raster-fade-duration': 0, 'raster-resampling': 'linear' }
					},
					before
				);
			}
			this.#show();
		}

		#show() {
			const map = this.#map;
			if (!map || !this.#styled) return;
			const on = this.#shown === null ? null : `hc-img-${this.#shown}`;
			for (const layer of map.getStyle().layers ?? []) {
				if (layer.id.startsWith('hc-img-'))
					map.setPaintProperty(layer.id, 'raster-opacity', layer.id === on ? this.#opacity : 0);
			}
		}

		#drawShapes() {
			const map = this.#map;
			if (!map || !this.#styled) return;
			for (const layer of [...(map.getStyle().layers ?? [])].reverse()) {
				if (layer.id.startsWith('hc-shape-')) map.removeLayer(layer.id);
			}
			for (const id of Object.keys(map.getStyle().sources ?? {})) {
				if (id.startsWith('hc-shape-')) map.removeSource(id);
			}
			const tones = {
				warning: themed(this, '--state-on', '#f2b544'),
				danger: themed(this, '--alert', '#e5604d'),
				info: themed(this, '--state-info', '#7fbdf0')
			};
			for (const s of this.#shapes) {
				const id = `hc-shape-${s.id}`;
				const color = tones[s.tone ?? 'warning'];
				map.addSource(id, {
					type: 'geojson',
					data: s.geojson as GeoJSONSourceSpecification['data']
				});
				map.addLayer({
					id: `${id}-fill`,
					type: 'fill',
					source: id,
					paint: { 'fill-color': color, 'fill-opacity': 0.12 }
				});
				map.addLayer({
					id: `${id}-line`,
					type: 'line',
					source: id,
					paint: { 'line-color': color, 'line-width': 2, 'line-dasharray': [3, 2] }
				});
			}
		}

		#drawMarkers() {
			const map = this.#map;
			const lib = this.#lib;
			if (!map || !lib) return;
			for (const p of this.#pins) p.remove();
			this.#pins = this.#markers.map((m) => {
				const el = document.createElement('div');
				el.className = 'pin';
				el.append(document.createElement('i'));
				if (m.label) {
					const name = document.createElement('span');
					name.textContent = m.label;
					el.append(name);
				}
				return new lib.Marker({ element: el, anchor: 'left', offset: [-6, 0] })
					.setLngLat([m.lon, m.lat])
					.addTo(map);
			});
		}
	}

	customElements.define('hc-map', MapElement);
}
