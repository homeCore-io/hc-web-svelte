/*
	On a phone the kit shows an `.hc-table` as a card per row (kit.css), each
	value under its column's heading. The heading comes from here: every cell
	of a plugin's `.hc-table` is given its column's `<th>` text as
	`data-label`, kept up to date as the plugin redraws. A plugin writes a
	plain table; it reads on a phone without anything more.
*/

/** Label the cells of every `.hc-table` under `root` by their column heading. */
export function labelTables(root: ParentNode): void {
	for (const table of root.querySelectorAll<HTMLTableElement>('table.hc-table')) {
		const head = table.tHead?.rows[0];
		if (!head) continue;
		// A heading spanning columns labels each of them.
		const names: string[] = [];
		for (const th of head.cells)
			for (let i = 0; i < Math.max(1, th.colSpan); i++) names.push(th.textContent?.trim() ?? '');
		for (const body of table.tBodies)
			for (const row of body.rows) {
				let col = 0;
				for (const cell of row.cells) {
					const name = cell.colSpan > 1 ? '' : (names[col] ?? '');
					if (cell.getAttribute('data-label') !== name) cell.setAttribute('data-label', name);
					col += Math.max(1, cell.colSpan);
				}
			}
	}
}

/**
 * Keep a plugin element's tables labelled: now, and after every change to
 * its screen (shadow root, or its own children when it has none). Returns
 * the way to stop.
 */
export function watchTables(el: Element): () => void {
	const root: ParentNode = el.shadowRoot ?? el;
	let queued = 0;
	const run = () => {
		queued = 0;
		labelTables(root);
	};
	const seen = new MutationObserver(() => {
		if (!queued) queued = requestAnimationFrame(run);
	});
	seen.observe(root as Node, { childList: true, subtree: true, characterData: true });
	run();
	return () => {
		seen.disconnect();
		if (queued) cancelAnimationFrame(queued);
	};
}
