/**
 * A device's id, for troubleshooting (plugin identity, "Display"): names
 * are what people see everywhere, but the id maps a device back to the
 * plugin and the hub it came through.
 *
 * Ids are `<instance>.<local id>` (`hue.001788…`), split at the first dot, by
 * homeCore's rules (`hc_types::device_id`): the instance `[a-z][a-z0-9-]`, up
 * to 32; the local id `[a-z0-9][a-z0-9_-]`, up to 64. Devices not yet moved
 * keep an older, flat id with no instance in it.
 */
import { displayName, type CoreDevice, type Devices } from './devices.js';

const INSTANCE = /^[a-z][a-z0-9-]{0,31}$/;
const LOCAL = /^[a-z0-9][a-z0-9_-]{0,63}$/;

/** An id's instance and local id, or `undefined` for a flat id. */
export function splitDeviceId(id: string): { instance: string; local: string } | undefined {
	const at = id.indexOf('.');
	if (at < 0) return undefined;
	const instance = id.slice(0, at);
	const local = id.slice(at + 1);
	return INSTANCE.test(instance) && LOCAL.test(local) ? { instance, local } : undefined;
}

export interface DeviceAbout {
	id: string;
	/** The plugin instance it belongs to, from its id, else from its plugin's id. */
	instance?: string;
	/** Its plugin's id, for its page; none for homeCore's own devices. */
	pluginId?: string;
	/** The hub or bridge it sits behind, when its plugin says. */
	hub?: { id: string; name?: string };
}

/** What to show about a device's id and where it comes from. */
export function aboutDevice(d: CoreDevice, all: Devices): DeviceAbout {
	const pluginId = d.plugin_id?.startsWith('plugin.') ? d.plugin_id : undefined;
	const instance = splitDeviceId(d.device_id)?.instance ?? pluginId?.slice('plugin.'.length);
	const parent = d.parent_device_id ? all[d.parent_device_id] : undefined;
	return {
		id: d.device_id,
		instance: instance || undefined,
		pluginId,
		hub: d.parent_device_id
			? { id: d.parent_device_id, name: parent ? displayName(parent) : undefined }
			: undefined
	};
}
