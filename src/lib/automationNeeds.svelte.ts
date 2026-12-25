/**
 * How many automations need a look, as the Automations page last counted them.
 *
 * The settings sidebar shows it beside Automations. Counting needs every
 * automation read against the house, which only that page does, so the page
 * leaves its figure here and the sidebar reads it; the browser keeps it
 * between visits, and the page corrects it each time it opens.
 */
const KEY = 'hc.automations.needs';

function kept(): number {
	try {
		const n = Number(localStorage.getItem(KEY));
		return Number.isFinite(n) && n > 0 ? n : 0;
	} catch {
		return 0;
	}
}

let count = $state(kept());

export const automationNeeds = {
	get count(): number {
		return count;
	},
	set(n: number): void {
		count = n;
		try {
			localStorage.setItem(KEY, String(n));
		} catch {
			// Private browsing: the sidebar shows it only while this page stays loaded.
		}
	}
};
