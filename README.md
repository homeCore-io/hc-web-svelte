# hc-web-svelte

The homeCore web app: the house on a phone, a tablet, a desktop and a wall
display, in a light and a dark look.

![Home: the weather, what is on, and every room as a picture](docs/readme/home.png)

It ships as one container, `ghcr.io/homecore-io/hc-web-svelte`, that runs
beside homeCore. How to use the app is in the docs:
https://homecore.io/docs/web-ui/overview

## A look around

|                                                                                                                                                |                                                                                                                                |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| ![A room](docs/readme/room.png) **A room.** Its lights, scenes, readings and keypads on one page, with tabs only when they don't fit.          | ![Lights](docs/readme/lights.png) **Lights.** Every room's lights in the colors they show, with one switch per room.           |
| ![Climate](docs/readme/climate.png) **Climate.** A dial per thermostat, then fans and every temperature and humidity sensor with its last day. | ![Security](docs/readme/security.png) **Security.** What needs a look first, then every lock and door drawn as it stands.      |
| ![Scenes](docs/readme/scenes.png) **Scenes.** A card per scene in its own colors, from homeCore and from plugins.                              | ![Devices](docs/readme/devices.png) **Devices.** The whole house by kind and by plugin, and what is offline or low on battery. |

## What it does

- **Home and rooms.** Home shows the weather, what needs attention, what is
  on, and every room. A room shows what is in it, laid out to fit the screen
  it is on.
- **Across the house.** Lights, Media, Climate, Security, Water and Cameras
  each gather one kind of thing from every room.
- **Cameras.** Live video and the day's detections, through
  [go2rtc](https://github.com/AlexxIT/go2rtc).
- **Alerts.** What is wrong, grouped by kind and by where it comes from, and
  rules for what counts as an alert and who is told.
- **Automations, scenes, modes and helpers.** Made and changed in the app.
- **Plugins.** Install, update and set up each one. A plugin brings its own
  screens and cards, and the app only gives them a place: it holds no code
  for any one plugin.
- **The Assistant.** Ask about the house or ask it to do something, when the
  [hc-mcp](https://github.com/homeCore-io/hc-mcp) plugin is installed.
- **Displays.** Open `/display` on a tablet and it shows a six-character
  code and a QR code. Approve it from Settings › Displays on your phone or
  computer and the tablet becomes a display, with nothing typed on it.
- **Looks, pictures and extensions.** Choose a look, give rooms and people
  photos, and add drawings and cards from
  [hc-extensions](https://github.com/homeCore-io/hc-extensions).
- **Settings for the whole system.** People and roles, backups, logs,
  events, the audit trail and homeCore's configuration.

## What is in this repository

- **The app** (`src/`): Svelte 5 and SvelteKit.
- **The UI server** (`server/` and `src/routes/ui/`): serves the app, passes
  homeCore's API and event stream through on one origin, keeps the sign-in
  in httpOnly cookies, and stores the app's own data: pages, layouts,
  looks, pictures, displays and extensions. homeCore keeps the house; the UI
  server keeps how it is shown.
- **hc-proxy** (`proxy/`): https in front of the app. It has its own version
  and release; see [proxy/README.md](proxy/README.md) and
  https://homecore.io/docs/getting-started/https.
- **The design** ([`docs/design/`](docs/design/)): start with
  [`decisions.md`](docs/design/decisions.md).

## Running it

```sh
npm install
export HC_CORE_URL=http://127.0.0.1:8080   # your homeCore; .env.example lists the rest
npm run dev                 # http://localhost:5180  (add --host to reach it from other machines)
```

Production:

```sh
npm run build && npm start  # PORT, HOST, HC_CORE_URL, HC_DATA_DIR
```

### Beside homeCore, as a container

Tagged releases publish `ghcr.io/homecore-io/hc-web-svelte` (`:<version>` and
`:latest`); a `:dev` image is built on request from the Actions tab. The
[docker repository](https://github.com/homeCore-io/docker)'s stack runs it on
port 3001. On its own:

```sh
docker run -d --name hc-web-svelte --restart unless-stopped \
  -p 3001:3000 \
  -e HC_CORE_URL=http://homecore:8080 \
  -v hc-web-svelte-data:/data \
  ghcr.io/homecore-io/hc-web-svelte:latest
```

`HC_CORE_URL` is how the container reaches homeCore: a compose service name,
or the host's address (`http://192.168.1.50:8080`). `/data` holds the UI
server's documents (pages, themes, displays): keep it on a volume, and back it
up with the house. `GET /ui/health` answers `{"ok":true}`.

### Live video

Cameras (hc-reolink) add their streams to [go2rtc](https://github.com/AlexxIT/go2rtc),
which turns them into what a browser plays. Set `HC_GO2RTC_URL` to go2rtc's
address as this server reaches it (`http://127.0.0.1:1984` on host networking) and
the app plays cameras from its own address, `/video/…`: over HTTPS and away from
home as the app is, and only for someone homeCore says is signed in. Only
go2rtc's addresses for watching are passed on, and only streams by name: its
own API, whose streams hold the cameras' passwords, stays out of reach.

### UI extensions

Extensions (drawings and cards the looks can choose, from
[hc-extensions](https://github.com/homeCore-io/hc-extensions)) are installed by
the UI server itself into `extensions/` under its data directory, from
Settings › Extensions or from a file; homeCore never sees them. The
Catalog reads the registry's signed `extensions.json`:

- `HC_EXTENSIONS_INDEX`: its address (default
  `https://homecore.io/registry/extensions.json`); the signature is read from
  the same address plus `.sig`.
- `HC_REGISTRY_PUBLIC_KEY`: the key that signs it, base64 (default: the
  homeCore registry's, the same one homeCore trusts for plugins).

The UI server needs to reach that address and GitHub's release downloads to
install from the Catalog; adding from a file works offline.

## Checks

The steps CI runs (`hc-scripts`' node-ci):

```sh
npm run lint          # types, then the phone guard and the style guard; warnings fail
npm run format:check  # prettier
npm test              # unit tests; they never send a command to a real house
npm run build && npm run budget   # the home's JavaScript must stay at or under 250 KB compressed
```

Before a release, with the app running against a sandbox homeCore:

```sh
npm run check:phone   # every page at 360 and 390 px, none scrolling sideways
```

## Releasing

Tag `v<version>` on `main` once CI is green there. The release run publishes
`ghcr.io/homecore-io/hc-web-svelte:<version>` and `:latest`. It does not
publish hc-proxy, which is released by its own `hc-proxy-v<version>` tag.
Every release gets an entry in the
[release notes](https://homecore.io/docs/release-notes).

## Security notes

- The UI server **never passes on a request that carries no credential**,
  except signing in. homeCore makes requests from whitelisted addresses admin
  without a token, and every request through the UI server comes from the UI
  server's address, so if that address is whitelisted, forwarding anonymous
  requests would make anybody who can reach the UI server an admin.
- Session cookies are `HttpOnly` and `SameSite=Strict`, and requests that
  change anything must come from the app's own origin.
- An extension from the Catalog is installed only if the index's signature
  holds and the file matches the index's checksum. Unpacking refuses links,
  paths outside the extension's folder, and more than 32 MB. Only people who
  may install plugins can add or remove one.
- Refresh tokens are used once each (homeCore revokes the session on reuse),
  so the UI server makes at most one refresh per token, however many requests
  arrive with it at once.

## License

MIT OR Apache-2.0.
