/**
 * One of an installed extension's files (lib/server/extensions.ts): its
 * drawing's `.riv`, or a code element's module and what it imports. Typed by
 * its name, never sniffed. Checked with the browser every time (no-cache),
 * but answered "not modified" when its copy is current (ETag).
 */
import type { RequestHandler } from './$types';
import { bytesResponse, json } from '#lib/server/http.js';
import { whoIs } from '#lib/server/identity.js';
import { extensionFile } from '#lib/server/extensions.js';

export const GET: RequestHandler = async (event) => {
	const who = await whoIs(event);
	if (!who.ok) return json({ error: who.error }, who.status, who.setCookies);
	const file = await extensionFile(event.params.id, event.params.path);
	if (!file) return json({ error: 'No such file.' }, 404, who.setCookies);
	const headers = new Headers({
		'content-type': file.type,
		'x-content-type-options': 'nosniff',
		'cache-control': 'private, no-cache',
		etag: file.tag
	});
	for (const c of who.setCookies) headers.append('set-cookie', c);
	const had = event.request.headers.get('if-none-match');
	if (had && had.split(',').some((t) => t.trim().replace(/^W\//, '') === file.tag))
		return new Response(null, { status: 304, headers });
	return bytesResponse(event.request, file.bytes, headers);
};
