/**
 * Names in the order a person reads them, numbers by value: "Ceiling 2"
 * before "Ceiling 10". One collator for the app: `localeCompare` with
 * options makes a new one on every comparison, which made sorting a
 * room's devices the slowest thing on Home.
 */
export const naturally: (a: string, b: string) => number = new Intl.Collator(undefined, {
	numeric: true
}).compare;
