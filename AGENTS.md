# AGENTS.md

This repo is a [Termix](https://github.com/Termix-SSH/Termix) plugin. These notes are for AI coding tools.

## Read first

Before changing anything, read `node_modules/@termix-ssh/plugin-sdk/PLUGIN-GUIDE.md`. It covers the
manifest, backend, database, frontend, UI, testing, releasing and submitting to the community registry,
and it matches the SDK version installed here. If it is missing, run `npm install`. If it is still missing,
the SDK is older than 1.0.6: run `npm install -D @termix-ssh/plugin-sdk@latest` or read
https://docs.termix.site/develop instead.

If the guide and the SDK's TypeScript types disagree, the types are right.

## Commands

```bash
npm run build        # bundle into dist/
npm test             # run the tests
npm run typecheck    # type check
npm run validate     # check manifest.json, migrations, changelog and docs
npm run migrations   # write migrations after changing src/backend/tables.ts
npm run pack         # write <id>-<version>.tmxplug
npm run format       # format with Prettier
```

`npx termix-plugin dev --server <url> --key <tmx_...>` installs the plugin on a Termix server with
developer mode on and reinstalls it on every save. Don't start it unless the user asks.

## The plugin process

The backend runs in its own Node process (plugin API 2). It reaches Termix only through `ctx`, can read only
its own folder and opens no sockets or child processes unless a capability grants it. List every
`ctx.schedule.every` id, `ctx.events.on` topic and `ctx.registry.provide` key in the manifest's `sandbox`
block, await `services.get` and `registry.consume`, and pass only plain data to `ctx`. The tests run with
`createMockCtx({ sandbox: true })`, which applies the same rules. The guide's "The plugin process" section
has the details.

The frontend runs in a sandboxed frame that reaches only its own routes. `tests/frontend/frame.test.ts`
(`checkFrameApp`) and `frame-views.test.ts` (`checkFrameViews`) fail when the plugin registers or reads
something a frame can't. Keep both; the guide's "Frames" section has the rules.

## Actions

Declare what the plugin can do in `contributes.operations` and register each handler with `ctx.operations.register` (see `src/backend/operations.ts`). Every surface then finds it on its own: Operations Center, Automations, the CLI, the phone app and the command palette. Read the Operations section of PLUGIN-GUIDE.md before adding one.

## Layouts and themes

A plugin can also be a layout (`contributes.layouts`, capability `ui:layout`, `app.registerLayout` in the
frontend, shell state from `useShell()`) or add themes (`contributes.themes`, capability `ui:theme`, one CSS
file per theme scoped under `.<id>`). A theme only plugin has no `src/`: just `manifest.json`, `themes/*.css`,
`locales/` and a test that runs `validateThemeCss()`. The guide's "Layouts and themes" section has the rules.

## Done means

- `npm test`, `npm run typecheck`, `npm run validate`, `npm run build` and `npm run format:check` pass
- `npx termix-plugin migrations --check` passes
- New UI text is in `locales/en.json`, new routes have an `@openapi` block and a test
- New routes and sockets have an entry in `authz.json` (the guide's "Authorization table" section)
- `docs/` and the section below still match what the plugin does
- User facing changes are in `CHANGELOG.md` under the version they ship in

## About this plugin

Keep this section current when the plugin changes: what it does, how it is put together, decisions that
aren't obvious from the code, and anything that has bitten you before.

- What it does: the VS Code Project Manager idea for Termix. Saved projects (host, folder, tags,
  optional command) per user; clicking one opens a terminal tab on the host in the folder and runs the
  command. Manual only: no auto discovery of projects, ever.
- Backend: one table (`p_project_manager_projects`, tags as JSON text parsed in `repository.ts`),
  `validation.ts` for input rules, routes in `routes.ts`. Every query is scoped to `ctx.currentActor()`.
  Create and host changes need `ctx.hosts.checkAccess(hostId, "connect")` (`hosts:read`).
- Frontend: rail item + `projects` panel, a palette group, all in `src/frontend/`. The panel has two
  levels (`scope` in `ProjectsPanel.tsx`): the host list (`hostSummaries`), then all projects or one
  host's, with a BackButton. The user chose this drill-down inside the panel over opening a tab. Pure logic lives in
  `filtering.ts` and `open-project.ts` and is tested without React.
- Opening uses the SSH Terminal plugin's actions, listed in `contributes.uses`: `terminal.open`,
  `terminal.listSessions` and `terminal.sendToSession`. The tab always opens without a path and, once a
  new session on that host is `connected`, the plugin sends `cd <path> && clear && <command>` as one
  line. The user asked for the clear so the typed cd doesn't stay on screen; `terminal.open`'s own
  `path` is not used because its cd can't be cleared. A silent cwd would need the SSH Terminal to open
  an exec channel instead of a shell; forking it was discussed and rejected (official ids can only come
  from the official registry).
- Decided with the user: **no fallback**. If the session does not connect within the timeout, nothing is
  typed; only a toast. Don't add a retry or a cd-only fallback without asking.
- Bitten before:
  - The SDK's tsconfig is not strict, so `!result.ok` does not narrow a `{ ok: true } | { ok: false }`
    union. Use a type predicate (`failed()` in `validation.ts`) or give both branches the field.
  - The SSH Terminal's own cd single-quotes the whole path (`cd '~/x'`), which stops `~` expanding.
    `cdCommand` keeps the `~` outside the quotes.
  - Host ids reach the frontend as strings; compare with `Number(...)`.
  - In tests, `app.listHosts()` goes to the network and fails; `app.getHost()` reads the seeded hosts.
    The code prefers `getHost` and lists only when one is missing.
  - `renderWithApp` grants no permissions unless `permissions` is passed.
  - `terminal.listSessions` lists tabs from other frames through the SSH Terminal's session hub, which
    publishes a session once, before it connects, and never updates it: `connected` is missing there.
    Don't wait for `connected === true`; `sendToSession` checks the live connection and answers false
    until it is up, so `openProject` retries the send until the deadline.
  - The `groupBy` setting (none/tag/host) replaced 1.0's `groupByTag` boolean; `readGroupBy` still
    reads the old key, so keep that fallback.
- Testing in the real app: the user runs the Termix desktop app on Windows and installs from this repo's
  own registry (`registry/index.json`, see README "Publicar uma versão"). Release a new version there.
