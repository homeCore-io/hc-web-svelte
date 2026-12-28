# hc-proxy

https in front of the homeCore app: Caddy with DNS providers, published as
`ghcr.io/homecore-io/hc-proxy`. How to use it is in the docs:
https://homecore.io/docs/getting-started/https

## Versions

The proxy has its own version, in `VERSION`, and its own release. It used to
be published with every app release under the app's number, so 0.1.112 to
0.1.128 are mostly the same proxy under a new number. From here it gets a new
version only when something in this folder changes. `VERSION` holds the last
one published.

To release: change what needs changing, raise `VERSION` by a patch, let the
"Proxy image" check pass on develop, merge to main, then on main:

```sh
git tag hc-proxy-v$(cat proxy/VERSION) && git push origin hc-proxy-v$(cat proxy/VERSION)
```

"Proxy release" runs the same check, then publishes that version and `latest`.
Add an entry to the docs' release notes with it.
