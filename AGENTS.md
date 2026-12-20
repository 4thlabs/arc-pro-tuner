# AGENTS.md

How to work on ARC Pro Tuner, for coding agents and people alike. The coding rules are in
[doc/coding-rules.md](doc/coding-rules.md); the powerbase's protocol is in [doc/protocol.md](doc/protocol.md).

## The project

A web page that tunes the Scalextric ARC Pro powerbase over Web Bluetooth and runs races with it. It is static: it
runs from GitHub Pages, and its data (profiles, settings, personal records) stays in the browser's storage. There
is no backend.

```
web/                    the page (React, TanStack Router, Vite) and the debug server
  src/libs/             framework-free code: the powerbase's protocol and connection, the store, the storage
  src/modules/<area>/   one area of the page: api, components, helpers, hooks
  src/routes/           the pages, one file each (TanStack Router file routes)
  src/service-worker/   the offline cache
  server/               the debug server, in Node: serves the page and keeps the Bluetooth trace
doc/                    the protocol, the coding rules
.github/workflows/      CI: tests on each PR; the image from main; GitHub Pages at a release
```

## Commands

Run from `web/`, with Node 22.22+:

```bash
npm ci
npm run dev          # the page under Vite; ARC_TRACE_FILE=data/trace.log keeps the debug trace
npm run typecheck    # the route tree, then tsc
npm test             # vitest
npm run build        # dist/; ARC_BASE=/arc-pro-tuner/ for GitHub Pages' folder
npm run serve        # the debug server on dist/, port 8000
```

Before each push: `npm run typecheck`, `npm test` and `npm run build` pass.

## Language

Everything in the repository is in English: code, comments, UI text, log messages, docs, commit messages, pull
requests and issues.

## Changes

- One topic branch per change, from an up-to-date `main`. Never push to `main`.
- Open a pull request; CI (Web, Image) must pass. Codex reviews each pull request: fix the valid points, and answer
  each thread, with the commit that fixed it or the reason it does not apply.
- Never merge a pull request: a maintainer does.
- Never force-push or rewrite pushed history: fixes are new commits.
- A behaviour change or a bug fix comes with a test.
- Stay in the scope of the change; propose unrelated ideas instead of making them.
- Ask before adding a dependency, a server-side feature, or a new kind of storage.

### Commit messages

- The title says what changes, in plain words, in the imperative: `Keep the profiles another tab saved`. No
  `feat:` / `fix:` prefixes, no trailing period.
- The body, when there is one, says why, and what the change does that the title cannot.

### Releases

A tag `v<version>` publishes the page on GitHub Pages and the image's version tags; it must match `version` in
`web/package.json`. See "Publish a release" in the README.

## The powerbase

- Web Bluetooth needs a real powerbase, Chrome or Edge, and https or localhost: the tests never touch Bluetooth, they
  drive the code with fakes.
- What is learned about the protocol goes to `doc/protocol.md`, with the reference lib's names, and marked
  **measured** (seen on a real powerbase, with the trace) or **to verify**.
- To see what the powerbase does, use debug mode: `?debug` on a page served by the debug server or Vite with
  `ARC_TRACE_FILE` set (see the README).

## Never

- Write a person's name, email or other personal detail in the repository: it is public.
- Commit secrets, traces (`web/data/`) or build output (`web/dist/`).
- Rename a storage key without migrating what it holds: the users' profiles are only in their browsers.
