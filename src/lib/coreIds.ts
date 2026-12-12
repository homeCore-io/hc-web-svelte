/**
 * homeCore's own devices: `core.<local>`, the local part saying what it is —
 * `core.mode_night`, `core.timer_laundry`, `core.switch_porch_light`. The app
 * makes these ids when it asks homeCore for a new mode or helper, and knows a
 * mode by its id where it has no device to look at.
 */

/** The id of homeCore's own device `local` (`mode_night` → `core.mode_night`). */
export const coreId = (local: string) => `core.${local}`;

/** Where every mode's id starts. */
export const MODE_PREFIX = coreId('mode_');

export const NIGHT_MODE = coreId('mode_night');
export const DAY_MODE = coreId('mode_day');

/** Whether an id is one of homeCore's modes. */
export const isModeId = (id: string) => id.startsWith(MODE_PREFIX);
