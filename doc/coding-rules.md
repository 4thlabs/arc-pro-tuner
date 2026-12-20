# Coding rules

The rules the code follows. When this page and the code disagree, follow the code around the change, and fix the
page.

## TypeScript

- `strict`, with `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes` (see `web/tsconfig.json`): an index
  may be `undefined`, and an optional property is absent rather than `undefined`. Handle both; do not silence them.
- No `any`. `as` only where the type system cannot follow (a service worker's scope, an event's listener), with a
  comment saying why.
- `import type` for types (`verbatimModuleSyntax`).
- Imports go through the package's aliases, with the file's extension:
  - `#libs/<name>`: a lib, through its `index.ts`;
  - `#modules/<area>/...`, `#routes/...`, `#<file>.ts`: anything else under `src/`.
- Private members are `#private`. A class shows only what its users call.
- Names say what a thing is or does, in full words: `TrackController`, `profileOf(carId)`, not `mgr` or `getData`.

## Layout

```
src/libs/<name>/          framework-free: no React, no DOM beyond what it is about (Web Bluetooth)
src/modules/<area>/api/         the area's controllers and stores: classes, no React
src/modules/<area>/components/  React components
src/modules/<area>/helpers/     pure functions
src/modules/<area>/hooks/       the area's context and hooks
src/routes/               TanStack Router file routes; a folder starting with `-` holds no route
```

- Files are kebab-case, named after what they hold: `track-controller.ts`, `power-toggle.tsx`.
- Named exports only; a route file exports its `Route`.
- An area does not reach into another's internals: it uses the other's `api` types and hooks.

## State

- A store keeps data the user changes (`TuningStore`); a controller drives something: the powerbase, the race, the
  export's files. A class whose state React reads extends `Store<T>` (`#libs/store`): its state is replaced, never
  mutated, through `setState`, and its methods are the only way to change it. A controller with no state to show is
  a plain class (`BackupController`).
- The page's services are created once, in `src/page.ts`, above the router, so that moving between pages keeps the
  Bluetooth connection. `AppProviders` provides them; each area's hook (`useTrack`, `useTuning`…) reads its context
  and throws outside the providers.
- Components read state with the area's selector hook (`useTrackState((state) => state.powered)`): they render
  again only when what they select changes.
- What the page keeps (the profiles, the settings, the collection, the track pieces, the layouts) goes through
  `PersonalStorage` (`#libs/storage`), in IndexedDB, never IndexedDB directly. It is the only copy, and the data goes
  one way: a method writes its change to the storage (`update`, which reads what is kept and writes in one
  transaction, never from what the page shows), and shows what the transaction read last; the storage tells what
  changed (`watch`), from this tab, an import or another tab; the stores show it, and those who need it (the Command
  sent to the powerbase) keep the last value they were told, read-only. A store of kept data never sets its state
  from what it was asked: only from what the storage gives back. A field being edited shows its draft until its
  change is written (`useDraft`); what reads the state for a change just made waits for it (`settled`). A change of
  the stores is a new Dexie version (with an `upgrade` when the data must change), never an edit of one. What is
  read back is sanitized: storage may hold anything. Each kind of data kept is part of the export (`modules/backup`).
- Only the debug flag stays in `localStorage` (`arc-tuner/debug/v1`): it is read before anything else.

## React

- Function components; small ones. Logic that is not about rendering goes to a controller, a helper or a hook.
- Every control has a name a screen reader can read: a label, or `IconButton`'s `label`.
- No effect to derive state: compute it while rendering.

## Text

- UI text and log messages are in English, short, and say what happened and what to do:
  `Power ON refused: Yellow flag`.
- The log (`EventLog`) is where the user sees errors: an error is logged with level `error`, never swallowed.

## Comments

- Every exported thing has a doc comment that says what it is or does, in a full sentence.
- A comment says why: the protocol's quirk, the browser's limit, the case the code guards against. Not what the next
  line does.
- No commented-out code, no TODO without an issue.

## Tests

- Vitest, next to the code: `x.ts` and `x.test.ts`. No globals: import `describe`, `it`, `expect` from `vitest`.
- A test's name is the behaviour it checks, as a sentence: `keeps the profiles another tab saved`.
- Fakes over mocks: a fake powerbase, a fake cache, a `Storage` of the test's own. Testing Library for components,
  with `cleanup` after each test.
- The debug server's tests run under Node (`// @vitest-environment node`), on a real port.

## The debug server

`web/server/` runs under Node as it is, its types stripped: only Node's built-in modules, relative imports with their
`.ts` extension, and only erasable TypeScript (no `enum`, no `namespace`, no parameter properties).

## Format

Two spaces, double quotes, semicolons, trailing commas, lines up to 120 columns: as the code around the change.
