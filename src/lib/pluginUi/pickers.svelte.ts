/**
 * The app's time and date pickers, as elements a plugin's screen can use:
 *
 *   <hc-time-input value="18:30" label="Starts" step="5"></hc-time-input>
 *   <hc-date-input value="2026-12-17" min="2026-01-01"></hc-date-input>
 *   <hc-datetime-input value="2026-12-17T18:30"></hc-datetime-input>
 *
 * Each keeps its value as the browser's own inputs do (`HH:MM`, `YYYY-MM-DD`,
 * `YYYY-MM-DDTHH:MM`) in its `value` property and attribute, and fires
 * `input` and `change` (bubbling, out of shadow roots) when it changes. They
 * follow the app's theme, light and dark, and the person's 12- or 24-hour
 * clock. A plugin checks `customElements.get('hc-time-input')` and falls
 * back to `<input type="time">` in an app from before them.
 */

import { mount, unmount, type Component } from 'svelte';
import DateField from '../components/pick/DateField.svelte';
import DateTimeField from '../components/pick/DateTimeField.svelte';
import TimeField from '../components/pick/TimeField.svelte';

type Props = {
	value: string;
	label?: string;
	step?: number;
	optional: boolean;
	disabled: boolean;
	min?: string;
	max?: string;
	onchange: (v: string) => void;
};

const ATTRIBUTES = ['value', 'label', 'step', 'optional', 'disabled', 'min', 'max'] as const;

function define(tag: string, field: Component<Props>) {
	if (typeof customElements === 'undefined' || customElements.get(tag)) return;

	class PickerElement extends HTMLElement {
		static observedAttributes = [...ATTRIBUTES];
		#props: Props = $state({
			value: '',
			optional: false,
			disabled: false,
			onchange: (v: string) => this.#changed(v)
		});
		#app: ReturnType<typeof mount> | undefined;

		get value(): string {
			return this.#props.value;
		}
		set value(v: string) {
			this.#props.value = v ?? '';
		}

		attributeChangedCallback(
			name: (typeof ATTRIBUTES)[number],
			_old: string | null,
			now: string | null
		) {
			switch (name) {
				case 'value':
					this.#props.value = now ?? '';
					break;
				case 'step':
					this.#props.step = now === null ? undefined : Number(now) || undefined;
					break;
				case 'optional':
				case 'disabled':
					this.#props[name] = now !== null;
					break;
				default:
					this.#props[name] = now ?? undefined;
			}
		}

		connectedCallback() {
			if (this.#app) return;
			const root = this.shadowRoot ?? this.attachShadow({ mode: 'open' });
			this.#app = mount(field, { target: root, props: this.#props });
		}

		disconnectedCallback() {
			if (!this.#app) return;
			const app = this.#app;
			this.#app = undefined;
			void unmount(app);
		}

		#changed(v: string) {
			this.#props.value = v;
			this.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
			this.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
		}
	}

	customElements.define(tag, PickerElement);
}

/** Make the pickers available to plugins' screens; safe to call more than once. */
export function definePickers(): void {
	define('hc-time-input', TimeField as unknown as Component<Props>);
	define('hc-date-input', DateField as unknown as Component<Props>);
	define('hc-datetime-input', DateTimeField as unknown as Component<Props>);
}
