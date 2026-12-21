# ARC Pro Tuner

A small web app to tune the **Scalextric ARC Pro** powerbase over Bluetooth and to race with it, right from the browser.

It is online at **https://4thlabs.github.io/arc-pro-tuner/**: a static page, with no server, whose data stays in the browser.

**Profiles**:

- trigger profile of each controller (presets, dead zone / start / max / curve settings, or a curve drawn with your finger);
- max power and brake strength per car;
- track power ON / OFF;
- live trigger, brake and lane change;
- lap timing for each car (last, best, last 5);
- pace car: the powerbase drives a car on its own, at the set speed;
- custom profiles: save a profile under a name to reuse it on any car. They are kept in the browser;
- JSON export / import of your profiles and of the settings of the 6 cars, to back them up or move them from one device to another.

**Race**:

- by laps (N laps) or by time (X minutes), with the chosen cars (by default, those whose controller is plugged in);
- start lights, with no power while they are red: no false start. The grid is behind the line: the first crossing starts lap 1;
- live standings: laps, last and best lap, gap to the leader;
- yellow flag (button or space bar): power cut, race clock stopped, restart after 3 lights. Cutting the power from elsewhere also raises the yellow flag;
- finish: when the leader has finished (or the time is up), each car finishes its lap, and its power is cut when it crosses the line.

**Track**:

- an editor of layouts, in SVG, with zoom and pan: a piece added from the list, or dragged onto the table, joins the
  nearest free end; R turns the selected piece, F flips a curve, Delete removes it;
- the pieces the layout uses, against those you own, its length, and its check: closed loop, no overlap, one powerbase;
- a generator of layouts from the pieces you own, for a table size and a number of pieces, fast or technical, from a
  seed: the link of the page gives the same layout again (with the same pieces owned);
- layouts saved under a name, and the pieces owned, kept in the browser. The pieces' dimensions are not measured yet:
  see [doc/track-pieces.md](doc/track-pieces.md).

**App**:

- installs from Chrome or Edge (desktop and Android) and opens in its own window, without the browser bar;
- loads even offline: the page is kept in cache;
- keeps the screen on while the powerbase is connected, in a race as in free driving (Chrome, Edge, Android, Safari iOS 16.4+): a ☀ icon in the header shows it.

Profiles, car settings, race settings, track pieces and layouts are kept in the browser: remember to export your
profiles to back them up. The export does not hold the pieces and the layouts yet. The protocol is described in [doc/protocol.md](doc/protocol.md).

## Structure

```
web/                    the page: React, TanStack Router, Vite
  src/libs/powerbase/   the BLE protocol, the curves, the lap timer and the Web Bluetooth connection (pure TS, tested)
  src/libs/layout/      the track pieces, their geometry, the check of a layout, snapping and the generator (pure TS, tested)
  src/modules/          common, track (connection, power, pace car, laps), tuning (settings and profiles), race (race), layout (the Track page), debug (trace), screen (screen on)
  src/routes/           one page per file; _app/route.tsx is the frame
  src/service-worker/   the service worker that keeps the page in cache, and the Vite plugin that writes the build files into it
  public/               the manifest and the icons of the installed app
  server/               the debug server, in Node: the page and the Bluetooth trace
doc/protocol.md         the BLE protocol of the powerbase
doc/track-pieces.md     the track pieces and their dimensions
Dockerfile              image of the debug server
.github/workflows/      tests on each PR; the image on GHCR from main; the page on GitHub Pages on each release
```

The Bluetooth connection is created once, above the router: changing page does not drop it.

The previous version, with profiles kept by a Rust server, is on the `server-version` branch.

## Run locally

Web Bluetooth only works over **https** or on **localhost**, with Chrome or Edge (desktop or Android). On iPhone, you need the Bluefy browser.

You need Node 22.22+:

```bash
cd web
npm ci
npm run dev      # Vite, on http://localhost:5173/
npm test
```

`npm run build` builds the page into `web/dist`, for the root of a site. For a subfolder, as on GitHub Pages, `ARC_BASE=/arc-pro-tuner/ npm run build`.

### Debug mode: the Bluetooth trace

To understand what the powerbase receives and sends, the page can trace all the Bluetooth traffic: each Command and
profile written, each notification received (Throttle, Slot, Track and the others), what the connection found, the
log and the race phases.

The trace goes to the **debug server**, which appends it to a file. So the page must be served by it (or by Vite, which
does the same thing), not by GitHub Pages.

1. Start the server with `ARC_TRACE_FILE`, either:
   - `ARC_TRACE_FILE=data/trace.log npm run dev`: Vite, with the page updated on each change;
   - `npm run build && ARC_TRACE_FILE=data/trace.log npm run serve`: the debug server, on port 8000 (variables
     `HOST`, `PORT`, and `ARC_PAGE_DIR` for the page folder, `dist` by default);
   - the Docker image (below), which keeps the trace in `/data/trace.log`.

   Without this variable, no trace is kept.
2. Open the page with `?debug` (for example `http://localhost:8000/?debug`). The mode stays on from one visit to the
   next; `?debug=0` turns it off.
3. A "Trace" badge appears in the header. When something goes wrong on the track, press **M** (or the
   badge): a marker is put in the trace at that moment.

The trace route has no authentication: only run the debug server on a trusted network. It stops
writing when the file reaches 64 MB.

Each line starts with the time in seconds since the page loaded, then `tx` (sent) or `rx` (received), the
characteristic and the bytes in hexadecimal.

## Install the app

Open the page over **https** (or on localhost), then:

- Chrome or Edge on desktop: the install icon at the end of the address bar;
- Chrome on Android: menu ⋮ → "Install app" (or "Add to Home screen");
- Safari on iPhone: share → "Add to Home Screen". Web Bluetooth does not work there: to connect, you still
  need Bluefy.

The service worker is only registered in a build (GitHub Pages, `npm run serve`, the Docker image), not under
`npm run dev`. It keeps all the page files. Each page is requested from the server first, and served from the
cache if the server does not answer within 3 s, cannot be reached or answers with an error. So when it answers, the page is always the
latest version. The cache of a new build is prepared in the background, and taken once all the windows of
the app are closed.

## Publish a release

The GitHub Pages page is only published on a release: a `v<version>` tag, which must match the `version` in
`web/package.json` (CI checks it, and otherwise publishes neither the page nor the image). The number is shown at the bottom of the page.

Once and for all, the `github-pages` environment must accept `v*` tags (Settings → Environments →
github-pages → Deployment branches and tags), otherwise GitHub refuses to deploy a tag:

```bash
gh api -X POST repos/4thlabs/arc-pro-tuner/environments/github-pages/deployment-branch-policies -f name='v*' -f type=tag
```

1. Change the version in a PR: `npm version 0.6.0 --no-git-tag-version` in `web/`, then merge.
2. On an up-to-date `main`, create the release:

   ```bash
   gh release create v0.6.0 --generate-notes
   ```

   The tag starts CI: tests, then the page on GitHub Pages and the image tagged `0.6.0`.

## Docker: the debug server

```bash
docker build -t arc-pro-tuner .
docker run --rm -p 8000:80 -v arc-data:/data arc-pro-tuner
```

The image serves the page at the root and keeps the Bluetooth trace in `/data/trace.log`: mount a volume on `/data` to
keep it. It listens on port 80 (variable `PORT`). CI builds it on each PR, and publishes it to
`ghcr.io/4thlabs/arc-pro-tuner`, for amd64 and arm64: from `main` (tags `latest` and `sha-…`), and on each release
(tags `0.5.0` and `0.5`).

To use it from a phone, it must be served over **https** (Web Bluetooth requires it outside localhost), for
example behind Traefik:

```yaml
services:
  arc-tuner:
    image: ghcr.io/4thlabs/arc-pro-tuner:latest
    networks: [traefik]
    volumes:
      - arc-data:/data
    deploy:
      labels:
        - traefik.enable=true
        - traefik.http.routers.arc-tuner.rule=Host(`arc.example.com`)
        - traefik.http.routers.arc-tuner.entrypoints=websecure
        - traefik.http.routers.arc-tuner.tls.certresolver=letsencrypt
        - traefik.http.services.arc-tuner.loadbalancer.server.port=80

volumes:
  arc-data:

networks:
  traefik:
    external: true
```

## Tuning tip

Leave the power at 100% and lower the profile's **max** instead. The power cuts the curve from the top and the end of the trigger's travel becomes useless, while the max tightens the curve: you keep the 64 steps over the whole travel.
