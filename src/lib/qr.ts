/**
 * A QR code, drawn here: no network and no library. Enough for the app's own
 * short addresses (a display's pairing page, the app's address for a tablet):
 * byte mode, error correction M, versions 1 to 6 (up to 106 bytes).
 */

/** [data codewords per block, error codewords per block, blocks], by version, at level M. */
const SHAPE: Record<number, [number, number, number]> = {
	1: [16, 10, 1],
	2: [28, 16, 1],
	3: [44, 26, 1],
	4: [32, 18, 2],
	5: [43, 24, 2],
	6: [27, 16, 4]
};

/** The most bytes a code can hold here. */
export const QR_MAX_BYTES = 106;

// ---- arithmetic over GF(256), polynomial 0x11D ----
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
{
	let x = 1;
	for (let i = 0; i < 255; i++) {
		EXP[i] = x;
		LOG[x] = i;
		x <<= 1;
		if (x & 0x100) x ^= 0x11d;
	}
	for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255] as number;
}
const mul = (a: number, b: number) =>
	a === 0 || b === 0 ? 0 : (EXP[(LOG[a] as number) + (LOG[b] as number)] as number);

/** The error codewords for one block of data. */
export function errorWords(data: number[], count: number): number[] {
	// The generator: (x - a^0)(x - a^1)…(x - a^(count-1)), highest power first.
	let gen = [1];
	for (let i = 0; i < count; i++) {
		const next = new Array<number>(gen.length + 1).fill(0);
		for (let j = 0; j < gen.length; j++) {
			next[j] = (next[j] as number) ^ (gen[j] as number);
			next[j + 1] = (next[j + 1] as number) ^ mul(gen[j] as number, EXP[i] as number);
		}
		gen = next;
	}
	const rem = new Array<number>(count).fill(0);
	for (const b of data) {
		const factor = b ^ (rem.shift() as number);
		rem.push(0);
		for (let j = 0; j < count; j++) rem[j] = (rem[j] as number) ^ mul(gen[j + 1] as number, factor);
	}
	return rem;
}

/** The smallest version that holds this many bytes, or nothing if none here does. */
export function versionFor(bytes: number): number | undefined {
	for (let v = 1; v <= 6; v++) {
		const [d, , blocks] = SHAPE[v] as [number, number, number];
		// Mode (4 bits) and length (8 bits) take a byte and a half.
		if (bytes + 2 <= d * blocks) return v;
	}
	return undefined;
}

/** Every codeword of the symbol, data then error correction, interleaved by block. */
function codewords(bytes: Uint8Array, version: number): number[] {
	const [perBlock, ecc, blocks] = SHAPE[version] as [number, number, number];
	const capacity = perBlock * blocks;
	const bits: number[] = [];
	const put = (value: number, length: number) => {
		for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
	};
	put(0b0100, 4);
	put(bytes.length, 8);
	for (const b of bytes) put(b, 8);
	put(0, Math.min(4, capacity * 8 - bits.length));
	while (bits.length % 8) bits.push(0);
	const data: number[] = [];
	for (let i = 0; i < bits.length; i += 8)
		data.push(bits.slice(i, i + 8).reduce((n, b) => (n << 1) | b, 0));
	for (let pad = 0xec; data.length < capacity; pad ^= 0xec ^ 0x11) data.push(pad);

	const dataBlocks: number[][] = [];
	const eccBlocks: number[][] = [];
	for (let b = 0; b < blocks; b++) {
		const block = data.slice(b * perBlock, (b + 1) * perBlock);
		dataBlocks.push(block);
		eccBlocks.push(errorWords(block, ecc));
	}
	const out: number[] = [];
	for (let i = 0; i < perBlock; i++) for (const b of dataBlocks) out.push(b[i] as number);
	for (let i = 0; i < ecc; i++) for (const b of eccBlocks) out.push(b[i] as number);
	return out;
}

const MASKS: ((x: number, y: number) => boolean)[] = [
	(x, y) => (x + y) % 2 === 0,
	(_x, y) => y % 2 === 0,
	(x) => x % 3 === 0,
	(x, y) => (x + y) % 3 === 0,
	(x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
	(x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
	(x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
	(x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0
];

/** How bad a finished symbol is to read; the mask with the least is used. */
function penalty(m: boolean[][]): number {
	const n = m.length;
	let score = 0;
	const at = (x: number, y: number) => (m[y] as boolean[])[x] as boolean;
	// Runs of one color, along rows and columns.
	for (let a = 0; a < n; a++) {
		for (const across of [true, false]) {
			let run = 1;
			for (let b = 1; b < n; b++) {
				const same = across ? at(b, a) === at(b - 1, a) : at(a, b) === at(a, b - 1);
				if (same) {
					run++;
					if (run === 5) score += 3;
					else if (run > 5) score++;
				} else run = 1;
			}
		}
	}
	// Blocks of four.
	for (let y = 0; y < n - 1; y++)
		for (let x = 0; x < n - 1; x++) {
			const c = at(x, y);
			if (c === at(x + 1, y) && c === at(x, y + 1) && c === at(x + 1, y + 1)) score += 3;
		}
	// What looks like a finder pattern, either way round.
	const like = [true, false, true, true, true, false, true, false, false, false, false];
	for (let a = 0; a < n; a++)
		for (let b = 0; b + 11 <= n; b++)
			for (const across of [true, false]) {
				let fwd = true;
				let back = true;
				for (let k = 0; k < 11; k++) {
					const v = across ? at(b + k, a) : at(a, b + k);
					if (v !== like[k]) fwd = false;
					if (v !== like[10 - k]) back = false;
				}
				if (fwd) score += 40;
				if (back) score += 40;
			}
	// Far from half dark.
	let dark = 0;
	for (const row of m) for (const v of row) if (v) dark++;
	score += Math.floor(Math.abs((dark * 20) / (n * n) - 10)) * 10;
	return score;
}

/**
 * The modules of a QR code for this text: rows of true (dark) and false, with
 * no quiet zone. Nothing if the text is too long for the versions made here.
 * `mask` fixes the mask (tests); left out, the easiest to read is chosen.
 */
export function qrMatrix(text: string, mask?: number): boolean[][] | undefined {
	const bytes = new TextEncoder().encode(text);
	const version = versionFor(bytes.length);
	if (version === undefined) return undefined;
	const n = 17 + 4 * version;
	const dark: boolean[][] = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));
	const fixed: boolean[][] = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));
	const set = (x: number, y: number, v: boolean) => {
		if (x < 0 || y < 0 || x >= n || y >= n) return;
		(dark[y] as boolean[])[x] = v;
		(fixed[y] as boolean[])[x] = true;
	};

	// Timing lines.
	for (let i = 0; i < n; i++) {
		set(6, i, i % 2 === 0);
		set(i, 6, i % 2 === 0);
	}
	// The three corners, each with its light border.
	for (const [cx, cy] of [
		[3, 3],
		[n - 4, 3],
		[3, n - 4]
	] as const)
		for (let dy = -4; dy <= 4; dy++)
			for (let dx = -4; dx <= 4; dx++) {
				const d = Math.max(Math.abs(dx), Math.abs(dy));
				set(cx + dx, cy + dy, d !== 2 && d !== 4);
			}
	// The small square, from version 2 (one of them, up to version 6).
	if (version >= 2) {
		const c = n - 7;
		for (let dy = -2; dy <= 2; dy++)
			for (let dx = -2; dx <= 2; dx++)
				set(c + dx, c + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
	}
	// Where the format goes, held back from the data; filled in per mask below.
	const format = (maskId: number) => {
		// Level M is 00.
		const data = maskId;
		let rem = data;
		for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
		const bits = ((data << 10) | rem) ^ 0x5412;
		const bit = (i: number) => ((bits >>> i) & 1) === 1;
		for (let i = 0; i <= 5; i++) set(8, i, bit(i));
		set(8, 7, bit(6));
		set(8, 8, bit(7));
		set(7, 8, bit(8));
		for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
		for (let i = 0; i < 8; i++) set(n - 1 - i, 8, bit(i));
		for (let i = 8; i < 15; i++) set(8, n - 15 + i, bit(i));
		set(8, n - 8, true);
	};
	format(0);

	// The codewords, zigzagging up and down from the right.
	const words = codewords(bytes, version);
	let i = 0;
	for (let right = n - 1; right >= 1; right -= 2) {
		if (right === 6) right = 5;
		for (let vert = 0; vert < n; vert++)
			for (let j = 0; j < 2; j++) {
				const x = right - j;
				const upward = ((right + 1) & 2) === 0;
				const y = upward ? n - 1 - vert : vert;
				if ((fixed[y] as boolean[])[x]) continue;
				if (i < words.length * 8) {
					(dark[y] as boolean[])[x] = (((words[i >>> 3] as number) >>> (7 - (i & 7))) & 1) === 1;
				}
				i++;
			}
	}

	const masked = (maskId: number): boolean[][] => {
		const test = MASKS[maskId] as (x: number, y: number) => boolean;
		format(maskId);
		return dark.map((row, y) =>
			row.map((v, x) => ((fixed[y] as boolean[])[x] ? v : v !== test(x, y)))
		);
	};
	if (mask !== undefined) return masked(mask);
	let best: boolean[][] | undefined;
	let least = Infinity;
	for (let id = 0; id < 8; id++) {
		const m = masked(id);
		const p = penalty(m);
		if (p < least) {
			least = p;
			best = m;
		}
	}
	return best;
}

/**
 * The same as one SVG path of unit squares, with a quiet zone of four all
 * round, and its side in modules. For `<svg viewBox="0 0 side side">`.
 */
export function qrPath(text: string): { d: string; side: number } | undefined {
	const m = qrMatrix(text);
	if (!m) return undefined;
	const quiet = 4;
	let d = '';
	m.forEach((row, y) => {
		let x = 0;
		while (x < row.length) {
			if (!row[x]) {
				x++;
				continue;
			}
			let w = 1;
			while (row[x + w]) w++;
			d += `M${x + quiet} ${y + quiet}h${w}v1h-${w}z`;
			x += w;
		}
	});
	return { d, side: m.length + quiet * 2 };
}
