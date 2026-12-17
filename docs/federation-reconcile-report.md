# Agent-Native → Federated Modules: Reconcile Report

**Status:** research report (fork sync completed; design-system module → [#2](https://github.com/eromanowski/agent-native/pull/2))  
**Date:** 2026-12-17 (drift + module follow-up updated)  
**Audience:** Eric Walter (fork owner)  
**Sources:**

| Source                               | Ref                                      | Notes                                                                                                           |
| ------------------------------------ | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Fork `eromanowski/agent-native`      | `main` @ `dbebe48811` (2026-12-17)       | **Synced** 2026-12-17 via fast-forward from BuilderIO `main` (6492 commits). Identical to upstream at sync.     |
| Upstream `BuilderIO/agent-native`    | `main` @ `dbebe48811` (2026-12-17)       | Inventory below was researched against upstream tip; fork now matches.                                          |
| Related `eromanowski/boxos-code`     | default branch `boxos` (read 2026-12-16) | Readable; federation ADR + sidecar-decommission plans inspected                                                 |
| Related `eromanowski/sauce-pot-mono` | —                                        | **Not accessible** to this agent (access request refused). BoxOS docs name it as the federation source of truth |

---

## Executive summary

1. **Drift (resolved):** the fork `main` was **0 ahead / ~6,492 behind**, then **fast-forwarded** on 2026-12-17 to `dbebe48811` (`fix: keep Design agent suggestions in sidebar (#11153)`). GitHub compare now reports **identical** to `BuilderIO/agent-native` `main`. No fork-only commits were lost.
2. **Existing federation in Eric’s stack is not classic Webpack remotes for React UI.** BoxOS / Sauce Pot “federation” is a **signed, digest-pinned ESM module system** (Priority 1 pot tools live in sauce-pot-mono; Priority 2 UI modules not started). Rspack in boxos-code is a workbench serve helper; `@module-federation/*` appears only as a **transitive** lockfile dep — there is **no** `ModuleFederationPlugin` host/remote config checked in.
3. **Best first remotes (upstream):** `@agent-native/design-system`, `@agent-native/design-system-react`, then `@agent-native/code-agents-ui` / `@agent-native/embedding`. **Do not federate** `@agent-native/core`, `frame`, or full templates first.
4. **Top blockers:** fork/upstream cliff; Core↔Toolkit UI move; Nitro/SSR host ownership; React / React Router / Core must be singletons; BoxOS Priority 2 plans currently **exclude shipping `@agent-native/*` inside `boxos.ui.*` modules** (license unassessed) — reconcile that product decision before treating BoxOS as the host for agent-native remotes.

---

## 1. Fork drift

### Sync result (2026-12-17)

| Metric                                | Value                                                                                                         |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Pre-sync fork tip                     | `252b8c0ed8` — `chore: version packages [skip netlify] (#2990)` (2026-08-17)                                  |
| Post-sync fork tip                    | `dbebe48811848a67d0e19f3adcfc1b887a888fe5` — `fix: keep Design agent suggestions in sidebar (#11153)`         |
| Method                                | Fast-forward only (`git push origin upstream/main:main` after unshallow). **No force-push, no merge commit.** |
| Commits brought in                    | **6,492**                                                                                                     |
| Fork-only commits discarded           | **0** (none existed on `main`)                                                                                |
| Post-sync compare vs BuilderIO `main` | **identical** (`ahead_by: 0`, `behind_by: 0`)                                                                 |

### Historical numbers (pre-sync, for context)

| Metric                                 | Value                                              |
| -------------------------------------- | -------------------------------------------------- |
| Commits on fork `main` not in upstream | **0**                                              |
| Commits on upstream not in fork        | **~6,492**                                         |
| Merge-base                             | Pre-sync tip `252b8c0` (pure ancestor)             |
| Fork created                           | 2026-08-17; last non-sync push activity 2026-10-12 |

### Package / tree delta (what the sync brought in)

These packages now exist on the synced fork (were absent before):

- `@agent-native/actions`
- `@agent-native/agentkit`
- `@agent-native/design-system`
- `@agent-native/design-system-react`
- `@agent-native/otel`
- `@agent-native/core-corpus`

Removed by the sync (upstream had deleted them):

- `packages/desktop-app`
- `templates/macros`, `templates/voice`
- `apps/`, `examples/` (including chat-antd/mui)

Added by the sync:

- `templates/community` (+ `community-templates/*`)

### Notable upstream changes since the fork (federation-relevant)

- **Core → Toolkit UI extraction (~2026-09-29, `#6296`):** app chrome / chat / shell UI moved to `@agent-native/toolkit`. Core grew many `./client/*` tombstone export paths. Federating “core UI” against the fork tree targets the wrong package on upstream.
- **Design system extraction:** `@agent-native/design-system` (tokens/CSS) and `@agent-native/design-system-react` (Base UI controls) — cleanest remote candidates.
- **AgentKit:** `@agent-native/agentkit` becomes the chat/runtime substrate; `code-agents-ui` peers expand to `agentkit` + `toolkit` + `core`.
- **Version cliff:** Core/Toolkit **0.159.x / 0.16.x → 0.243.0** (version-locked); Dispatch **~0.27 → 0.43.17**; peer floors often `core>=0.243`.
- **Build stack:** still **Vite** (catalog 8.1 → 8.3.8) with **Rolldown via Vite**; **no** first-party Webpack/Rspack app bundler. Vitest 4 → 5.
- **SSR contract hardened:** impersonal CDN-cached SSR shell (`ssr-handler`, `guard:ssr-cache-shell`); React kept off cold-start server path. Remotes that assume they own SSR will fight the host.
- **No `@agent-native/*` renames** of existing package names — drift is add / extract / delete.

### Sync decision (executed)

| Question               | Answer                                                                                                                                                                                                                                                                                              |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Git-safe fast-forward? | **Yes** — verified via GitHub compare (`behind_by: 0`) and local ancestry after unshallow.                                                                                                                                                                                                          |
| Executed?              | **Yes**, 2026-12-17, fast-forward only.                                                                                                                                                                                                                                                             |
| Follow-up              | Design-system BoxOS-contract module: [#2](https://github.com/eromanowski/agent-native/pull/2) (`@agent-native/federated-design-system`, module id `agent-native.lib.design_system`). Hosting in BoxOS IDE is specified in that PR’s `BOXOS-HOST-SPEC.md` (no boxos-code push from this workstream). |

---

## 2. Component inventory (upstream tip)

Framework default for templates: **React 19 + React Router 8 + Vite (+ Rolldown) + h3/Nitro via `@agent-native/core/vite`**.  
Shared catalog pins (upstream): `react`/`react-dom` ^19.2.x, `react-router` 8.1.0, `vite` 8.3.8, `drizzle-orm` ^0.45.x, `zod` ^4.6.x, TipTap 3.31.x, Tabler 3.44.x.

### Packages

| Package                                     | Ver     | Role                                                              | Bundler      | Remote fitness                                                                   |
| ------------------------------------------- | ------- | ----------------------------------------------------------------- | ------------ | -------------------------------------------------------------------------------- |
| `@agent-native/design-system`               | 0.243.0 | Tokens / CSS / color model                                        | Vite         | **Excellent** — no React peers                                                   |
| `@agent-native/design-system-react`         | 0.243.0 | Granular Base UI React controls (~113 exports)                    | tsc          | **Excellent** — peer design-system + React                                       |
| `@agent-native/toolkit`                     | 0.243.0 | Shared app UI (chat, shell, craft, settings, …) ~98 exports       | Vite         | **High value / high coupling** — peer `core>=0.243`, `react-router`, react-query |
| `@agent-native/code-agents-ui`              | 0.1.75  | Code-agent React UI                                               | tsc          | **Good small remote** if host provides peers                                     |
| `@agent-native/embedding`                   | 0.2.0   | Embed apps / pickers / agents (`./react`, `./bridge`, `./agent`)  | tsc          | **Good bridge remote**                                                           |
| `@agent-native/agentkit`                    | 0.243.0 | Headless protocol / transports                                    | Vite         | Protocol remote possible; not chrome                                             |
| `@agent-native/actions`                     | 0.1.13  | Framework-agnostic `defineAction`                                 | tsup/Vite    | Library, not a UI remote                                                         |
| `@agent-native/dispatch`                    | 0.43.17 | Control plane: `./components` + `./server` + `./actions` + `./db` | Vite         | Split only; server sideEffects                                                   |
| `@agent-native/core`                        | 0.243.0 | Kernel + Nitro SSR + 615 exports                                  | Vite/esbuild | **Poor UI remote** — host framework                                              |
| `@agent-native/frame`                       | 0.1.154 | Private Vite + h3 dev shell                                       | Vite         | **Not a remote**                                                                 |
| `@agent-native/pinpoint`                    | 0.1.136 | Annotation UI + `./server`                                        | tsup         | Dual client/server                                                               |
| `@agent-native/scheduling`                  | 0.4.17  | Scheduling UI/primitives                                          | Vite         | Medium                                                                           |
| `@agent-native/creative-context`            | 0.8.93  | Brand/context packs                                               | Vite         | Medium                                                                           |
| `@agent-native/otel`                        | 0.1.60  | OTLP wiring                                                       | Vite         | Host concern                                                                     |
| `@agent-native/core-corpus`                 | 0.243.0 | Opt-in Core source corpus                                         | —            | Not a remote                                                                     |
| Extensions / mobile / vscode / CLI / skills | various | Platform clients & tooling                                        | Vite / Expo  | Out of MF UI scope                                                               |

Rough UI surface size (upstream): Toolkit ~1,242 `.tsx` files; Core `src/client` still ~124 `.tsx` (mostly residual / tombstone era); fork Core client still ~325 `.tsx` (pre-extraction shape).

### Templates (all Vite app hosts, not remotes)

`analytics`, `assets`, `brain`, `calendar`, `chat`, `clips`, `content`, `crm`, `design`, `dispatch`, `factory`, `forms`, `mail`, `plan`, `slides`, `tasks`, `videos`, plus upstream `community`. Typical deps: `core` + `toolkit` + `otel` (+ `agentkit` on chat, `design-system` on design, `@agent-native/dispatch` on dispatch).

Treat templates as **potential hosts** that consume remotes, or as whole-app remotes only in a later phase (high SSR / plugin coupling).

### Apps / examples

Removed upstream. Fork leftovers (`email-automation-console`, chat-antd/mui examples) are not part of the upstream federation map.

---

## 3. Federation mapping

### What “federation” already means in Eric’s repos

| Layer                                                                                    | What exists today                                                                        | Bundler / format                                                                                           | Naming                                            | Shared deps                                                             |
| ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------- | ----------------------------------------------------------------------- |
| **Sauce Pot Priority 1** (live per BoxOS docs; code in sauce-pot-mono — **unread here**) | Signed **pot tool / connector modules**; exact `version_digest` pins; loader fail-closed | Custom **module compiler** → verified ESM + DSSE attestation (`@boxos/module-verify`)                      | `boxos.pot_tools.<family>`, exports = handler ids | Host API capabilities, not Webpack `shared`                             |
| **BoxOS Priority 2 UI** (planned, not started)                                           | Editor hosts modules; Charon verifies/caches; Arkheion serves blobs                      | Planned: import map + integrity, “BoxOS Module Federation runtime plugin”, **one React per webview realm** | `boxos.ui.chat`, item-view packs, admin modules   | React singleton **per webview**; host transport via `@boxos/module-sdk` |
| **boxos-code Rspack**                                                                    | `build/rspack/rspack.serve-out.config.mts` serves workbench from `out/`                  | Rspack for local serve — **no remotes/exposes**                                                            | n/a                                               | n/a                                                                     |
| **agent-native**                                                                         | No Module Federation tooling                                                             | Vite + Rolldown                                                                                            | n/a                                               | n/a                                                                     |

**Implication:** matching Eric’s existing setup means preferring the **BoxOS/Sauce Pot module contract** (digest pins, `ui/1` / `pot-tool/1`, host-owned compile) over inventing a greenfield Webpack host. Classic Webpack/Rspack/Vite Module Federation remains useful as an **implementation option inside the module compiler** or for **non-BoxOS hosts**, but it is not what Priority 1 already shipped.

BoxOS sidecar-decommission Q14 currently recommends: _port chat components that do not import `@agent-native/_`; nothing from `@agent-native` ships in a module\* (license unassessed). That is a **product conflict** with “federate agent-native components into BoxOS” and must be decided explicitly.

### Per-component mapping (upstream)

| Component                                      | Good remote?      | Expose (suggested)                                      | Shared singletons                                                                                             | Blockers                                         |
| ---------------------------------------------- | ----------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `design-system`                                | **Yes — first**   | `./tokens`, `./styles.css`, `./main.css`, color helpers | None critical                                                                                                 | CSS load order / theme ownership                 |
| `design-system-react`                          | **Yes — first**   | Per-control entrypoints (`./button`, `./dialog`, …)     | `react`, `react-dom`, design-system                                                                           | Peer version floors                              |
| `code-agents-ui`                               | **Yes — early**   | `.`, `./code-agents`, `./styles.css`                    | `react`, `react-dom`, `agentkit`, `toolkit`, `core`                                                           | Peer graph; not useful without host runtime      |
| `embedding`                                    | **Yes — early**   | `./react`, `./bridge`, `./agent`, `./protocol`          | `react`, `core`                                                                                               | Embed protocol must match host                   |
| `toolkit`                                      | **Later**         | `./app/chat`, `./composer`, `./app-shell`, `./craft`, … | `react`, `react-dom`, `react-router`, `@tanstack/react-query`, **exact `core` line**, agentkit, design-system | Tight core peer; huge graph; CSS; router context |
| `agentkit`                                     | **Maybe**         | Protocol / transport barrels                            | None UI; version with toolkit                                                                                 | Headless; hosts must own UI                      |
| `dispatch` `./components`                      | **Split only**    | UI barrels only                                         | react, toolkit, design-system, agentkit                                                                       | Server/db/actions co-packaged; sideEffects       |
| `pinpoint` / `scheduling` / `creative-context` | Selective         | Public client exports                                   | react (+ core as needed)                                                                                      | Server entries; niche                            |
| `core`                                         | **No**            | —                                                       | —                                                                                                             | Nitro SSR, 615 exports, tombstones, server entry |
| `frame`                                        | **No**            | —                                                       | —                                                                                                             | Private app + h3 gateway                         |
| Full templates                                 | **Phase 4+ only** | Whole app shell                                         | Entire catalog                                                                                                | SSR shell, `core/vite` plugin, DB, auth, actions |

### Shared-dependency rules (recommended)

Align with both Vite MF practice and BoxOS “one React per realm”:

```text
MUST singleton:  react, react-dom, react-router, @tanstack/react-query
MUST singleton:  @agent-native/core (same major/minor line as toolkit peer floor)
SHOULD singleton: @agent-native/agentkit, @agent-native/design-system
NEVER duplicate:  two Cores / two Toolkits across host + remotes
HOST-owned:       Nitro/SSR, auth session, DB client, application_state, action registry
```

Exact digest pins (BoxOS style) are stricter than semver `shared` ranges — prefer digests if modules enter the Arkheion registry.

---

## 4. Proposed host / remote topology and bundler choice

### Topology (two consumers)

```text
                    ┌─────────────────────────────────────┐
                    │  Module registry (Arkheion / CDN)   │
                    │  digests + manifests + attestations │
                    └───────────────┬─────────────────────┘
                                    │ resolve + blobs
              ┌─────────────────────┼─────────────────────┐
              ▼                     ▼                     ▼
   ┌──────────────────┐   ┌──────────────────┐   ┌──────────────────┐
   │ BoxOS editor     │   │ Agent-native     │   │ Other Vite host  │
   │ (webview host)   │   │ template host    │   │ (optional)       │
   │ C02 / M01        │   │ (chat, design…)  │   │                  │
   └────────┬─────────┘   └────────┬─────────┘   └────────┬─────────┘
            │                      │                      │
            ▼                      ▼                      ▼
   remotes:                remotes:                remotes:
   agent-native.ui.*       same artifacts          same artifacts
   OR boxos.ui.* wraps     via Vite MF / ESM       via Vite MF
```

### Naming

| Context                         | Convention                                              | Examples                                                                                        |
| ------------------------------- | ------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| BoxOS registry (match existing) | `boxos.<kind>.<name>`                                   | `boxos.ui.chat` (planned); avoid colliding with pot tools                                       |
| Agent-native-sourced modules    | `agent-native.ui.<surface>` or `agent-native.lib.<pkg>` | `agent-native.lib.design_system`, `agent-native.ui.code_agents`, `agent-native.ui.toolkit_chat` |
| Export names                    | Stable, path-like                                       | `Button`, `./app/chat`, `mount` for `ui/1`                                                      |

If modules are **only** consumed inside BoxOS, prefer implementing the planned `ui/1` mount contract (`mount(el, host)`) rather than raw MF `exposes`.

### Bundler / plugin recommendation

| Option                                                                                 | When                                                   | Why                                                                                                                                                                                   |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A. BoxOS module compiler + verified ESM (preferred for BoxOS host)**                 | Primary consumer is editor / Charon / Arkheion         | Matches live Priority 1 and planned Priority 2 (import maps, digest pins, `@boxos/module-sdk`). Do **not** invent a parallel Webpack remotes CDN.                                     |
| **B. `@module-federation/vite` (or Vite native ESM remotes) on agent-native packages** | Remotes also consumed by Vite template hosts / demos   | agent-native is already Vite/Rolldown; MF Vite keeps one toolchain. Use for local/dev and non-BoxOS hosts.                                                                            |
| **C. Rspack/Webpack `ModuleFederationPlugin`**                                         | Only if BoxOS Priority 2 explicitly standardizes on it | Rspack exists in boxos-code but **without** MF config today; `@module-federation/*` is transitive only. Adopting Webpack MF for agent-native alone would diverge from both codebases. |

**Recommendation:** implement remotes as **digest-addressable ESM builds** that satisfy the BoxOS module manifest shape, and optionally wrap the same sources with **Vite Module Federation** for template-host demos. Treat Webpack/Rspack MF as non-default unless sauce-pot-mono Priority 2 docs (unread) already mandate it — **confirm against sauce-pot-mono `docs/plans/module-federation-phase/` and `docs/research/federated-modules/` when access is available.**

### Example shared config (Vite MF demo host — illustrative only)

```ts
// Illustrative — not checked in. Align versions with catalog before use.
federation({
  name: "agent_native_host",
  remotes: {
    anDesign:
      "agent_native_design@https://modules.example/agent-native.lib.design_system/remoteEntry.js",
  },
  shared: {
    react: { singleton: true, requiredVersion: "^19.2.0" },
    "react-dom": { singleton: true, requiredVersion: "^19.2.0" },
    "react-router": { singleton: true, requiredVersion: "8.1.0" },
    "@agent-native/core": { singleton: true, requiredVersion: ">=0.243.0" },
  },
});
```

For BoxOS, prefer the planned resolve path (`GET /v1/modules/resolve` → blobs by digest) over `remoteEntry.js` URLs.

---

## 5. Risks and open questions

### Risks

1. **Sync cliff:** converting pre-Toolkit fork UI locks work to a deleted shape.
2. **Dual React / dual Core:** classic MF footgun; also breaks BoxOS “one React per webview realm.”
3. **SSR / CDN shell:** federated client trees must not introduce private SSR or cookie-varying HTML.
4. **Peer floor skew:** Toolkit/Dispatch requiring `core>=0.243` means remotes and hosts must ship as a matched set.
5. **License / product decision:** BoxOS plans currently drop `@agent-native/*` from `boxos.ui.chat`. Federating agent-native into BoxOS may be blocked until Palladium legal assessment lands.
6. **Upstream churn:** upstream pushes daily; federation wrappers on deep Toolkit paths will rebase-conflict often.
7. **sauce-pot-mono unread:** compiler flags, exact `ui/1` schema, and Priority 2 MF runtime details may differ from this report’s inference from BoxOS copies.

### Keeping upstream after conversion

| Practice            | Detail                                                                                                                |
| ------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Sync cadence        | Fast-forward / merge upstream `main` on a schedule; federation branch rebased after each sync                         |
| Isolation           | Keep MF/module-compiler config in thin `modules/*` or `federation/*` overlays — avoid forking Toolkit source in place |
| Pin policy          | BoxOS-style **digest pins** for published remotes; rebuild = new digest = new consumer pin                            |
| Tombstone awareness | Consume Toolkit / design-system entrypoints, never Core client tombstones                                             |
| Fork-only trees     | Keep `macros` / `voice` / examples off the federation critical path                                                   |
| CI                  | Build remotes against **upstream workspace versions**; fail if peer ranges diverge                                    |

### Open questions (need Eric / Mark)

1. Is the primary host **BoxOS editor (Priority 2)** or a **standalone Vite host** (or both)?
2. Confirm sauce-pot-mono Priority 2: import-map ESM vs Webpack/Rspack MF vs both.
3. Does agent-native UI ship as `agent-native.ui.*` modules, or is BoxOS still committed to **zero** `@agent-native` in UI modules?
4. Should remotes include server actions, or **client-only** (FED-01 engines stay in host)?
5. Who signs modules in prod (Palladium) vs dev key — same as pot tools?
6. After sync, retire or keep fork-only `desktop-app` / `macros` / `voice`?

---

## 6. Phased plan

Sizes are engineering scope relative to this monorepo (not calendar estimates): **S** thin wrapper / config, **M** package boundary + shared peers, **L** host integration + SSR/runtime, **XL** multi-host + registry.

| Phase                             | What                                                                               | Size    | Notes                                                                   |
| --------------------------------- | ---------------------------------------------------------------------------------- | ------- | ----------------------------------------------------------------------- |
| **0. Sync**                       | Fast-forward fork `main` to upstream; park fork-only trees                         | **L**   | Blocker for all later phases; no federation yet                         |
| **0b. Read sauce-pot-mono**       | Confirm Priority 2 contracts, compiler, naming                                     | **S**   | Blocked on repo access in this run                                      |
| **1. Design-system remotes**      | Publish `design-system` + `design-system-react` as digest ESM (+ optional Vite MF) | **S–M** | Lowest coupling; proves shared CSS/React                                |
| **2. Embedding + code-agents-ui** | Small UI remotes with host-provided peers                                          | **M**   | Needs agentkit/toolkit/core from host                                   |
| **3. Toolkit slices**             | Federate `./composer`, `./app/chat`, `./app-shell` selectively                     | **L**   | Highest user value; highest singleton risk                              |
| **4. Dispatch components-only**   | Exclude server/db from remote graph                                                | **M–L** | Requires package export discipline                                      |
| **5. Template host demo**         | One template (e.g. `chat` or `forms`) loads remotes at runtime                     | **L**   | Validates Vite path + SSR shell                                         |
| **6. BoxOS host wiring**          | `ui/1` mount, Charon verify/cache, Arkheion serve                                  | **XL**  | Depends on Priority 2; may require **not** shipping raw `@agent-native` |
| **7. Hard no’s**                  | Leave `core`, `frame`, full apps as hosts/engines                                  | —       | Aligns with BoxOS FED-01 spirit                                         |

### Suggested first concrete milestone

After Phase 0: [#2](https://github.com/eromanowski/agent-native/pull/2) ships `@agent-native/federated-design-system` — a digest-pinned ESM build with BoxOS-shaped `manifest.json`, React 19 singletons, and a loader-acceptance smoke. Remaining: BoxOS IDE host slice (M01/H03) per `BOXOS-HOST-SPEC.md`, plus an explicit product call on the Priority 2 `@agent-native/*` exclusion for `agent-native.lib.*`. Defer Toolkit chat until that license/product question is settled.

---

## Appendix A — Access / method notes

- Drift counts: GitHub Compare API `eromanowski/agent-native` `main`…`BuilderIO:main` (and reverse).
- Upstream inventory: shallow clone of `BuilderIO/agent-native` @ `194b0ae` under `/tmp/agent-native-upstream` for this research (not committed).
- BoxOS: clone of `eromanowski/boxos-code` @ `boxos`; primary docs `docs/platform/federation/ADR-F1-pot-tool-modules.md`, `docs/plans/sidecar-decommission/*`.
- `sauce-pot-mono`: not readable; treat BoxOS copies as secondary.

## Appendix B — Explicit non-goals of this PR

- No fork sync
- No Module Federation config in packages
- No dependency or version bumps
- No BoxOS or sauce-pot-mono changes
