/**
 * A light's colours as people choose them: the swatches a device's panel and
 * the scene editor both offer (CIE xy, homeCore's `color_xy`), and their
 * names.
 */
import { xyToRgb } from './lit/room.js';

export interface Xy {
	x: number;
	y: number;
}

export const SWATCHES: [string, string, Xy][] = [
	['Warm white', '#ffd9a0', { x: 0.4596, y: 0.4105 }],
	['Soft white', '#fff1de', { x: 0.4148, y: 0.3959 }],
	['Daylight', '#e4eeff', { x: 0.3127, y: 0.329 }],
	['Red', '#e5484d', { x: 0.675, y: 0.322 }],
	['Orange', '#f5903d', { x: 0.5562, y: 0.4084 }],
	['Green', '#3fae5a', { x: 0.2151, y: 0.7106 }],
	['Blue', '#3e7bfa', { x: 0.167, y: 0.04 }],
	['Purple', '#8e4ec6', { x: 0.2725, y: 0.1096 }]
];

export const isXy = (v: unknown): v is Xy =>
	!!v &&
	typeof v === 'object' &&
	typeof (v as Xy).x === 'number' &&
	typeof (v as Xy).y === 'number';

/** Whether two colours are the same to the eye (a bulb reports back near what it was sent). */
export const near = (a: Xy | null | undefined, b: Xy) =>
	!!a && Math.abs(a.x - b.x) < 0.02 && Math.abs(a.y - b.y) < 0.02;

/** A colour's name, when it is one of the swatches. */
export const swatchName = (v: unknown): string | undefined =>
	isXy(v) ? SWATCHES.find(([, , xy]) => near(v, xy))?.[0] : undefined;

/** A colour as CSS, for a swatch showing it. */
export const xyCss = (v: Xy) => `rgb(${xyToRgb(v.x, v.y)})`;
