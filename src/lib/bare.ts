/**
 * A request to the app's own server that carries nothing.
 *
 * The app's server refuses a POST, PUT, PATCH or DELETE that says nothing of
 * its content unless the browser's address is exactly the one the server
 * believes it is served at (its cross-site check). Behind another port or a
 * proxy that is not always so, and Sign out then failed without a word. Said
 * to be JSON, the same request is not taken for a form, and passes.
 */
export const bare = (method: 'POST' | 'PUT' | 'PATCH' | 'DELETE'): RequestInit => ({
	method,
	headers: { 'content-type': 'application/json' }
});
