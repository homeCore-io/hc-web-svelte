import { afterEach, describe, expect, it } from 'vitest';
import { pressedInside, pressFor } from './pressed.js';

// Stand-ins for elements: all the guard asks of one is what it contains.
const item = {} as Node;
const box = (...inside: Node[]) => ({ contains: (n: Node) => inside.includes(n) }) as Element;

afterEach(() => pressFor(null));

describe('a press inside a menu', () => {
	it('is known while the pointer is down on something in it', () => {
		pressFor(item);
		expect(pressedInside(box(item))).toBe(true);
		expect(pressedInside(box())).toBe(false);
		expect(pressedInside(box(), undefined, null, box(item))).toBe(true);
	});
	it('is over once the pointer comes up', () => {
		pressFor(item);
		pressFor(null);
		expect(pressedInside(box(item))).toBe(false);
	});
});
