/**
 * Whether the pointer is pressed inside one of these elements right now.
 *
 * A menu that closes when focus leaves it must not close for a press on one
 * of its own buttons. Safari on a Mac doesn't give a button focus when it is
 * clicked: focus goes to nothing, or to some focusable ancestor outside the
 * menu, in the middle of the press. Closing the menu then removes the button
 * before its click arrives, so the choice is lost. A press inside the menu
 * is never focus leaving it.
 */
let down: Node | null = null;
let listening = false;

function listen(): void {
	if (listening || typeof window === 'undefined') return;
	listening = true;
	const set = (e: Event) => (down = e.target as Node | null);
	const clear = () => (down = null);
	// Capturing, so a handler that stops the event can't hide it from here.
	window.addEventListener('pointerdown', set, true);
	window.addEventListener('pointerup', clear, true);
	window.addEventListener('pointercancel', clear, true);
	// The click comes after pointerup; cleared a moment later, once it has.
	window.addEventListener('click', () => setTimeout(clear, 0), true);
}
listen();

export function pressedInside(...boxes: (Element | null | undefined)[]): boolean {
	const t = down;
	return t !== null && boxes.some((b) => b?.contains(t) ?? false);
}

/** For tests: as if the pointer went down on `target`, or came up (`null`). */
export function pressFor(target: Node | null): void {
	down = target;
}
