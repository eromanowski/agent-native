# BoxOS IDE host-change spec (for Eric’s bot loop)

**Do not push this from the agent-native federation work.** Changes to
`eromanowski/boxos-code` (default branch `boxos`) go through Eric’s bot loop
(another bot opens the PR; a second bot reviews). This document is the
self-contained spec that loop should implement so the BoxOS IDE loads and
renders the agent-native design-system federated module built by
`@agent-native/federated-design-system`.

Artifact under test (agent-native repo):

- Package: `packages/federated-agent-native-design-system/`
- Module id: `agent-native.lib.design_system`
- Contract: `lib/1`
- Build output: `dist/module/{manifest.json,attestation.dsse.json,entry.js,…}`
- Loader acceptance smoke (agent-native CI):
  `pnpm --filter @agent-native/federated-design-system accept:boxos`

## Goal

In a running BOX-OS IDE webview realm:

1. Resolve `agent-native.lib.design_system` to an exact `version_digest`
   (64-char sha256 hex, no `sha256:` prefix in the descriptor digest field;
   seeds may still write `sha256:<hex>` in binding rows per ADR-F1).
2. Verify every file digest + the file-set digest; honour `revoked`.
3. Provide **one** React 19 / React DOM singleton for the realm via the module’s
   `shared` map (`requiredVersion: ^19.0.0`, `singleton: true`).
4. Import the module entry (or a curated export such as `./react/button`) and
   render a trivial surface (e.g. `Button`) so the host path is proven end-to-end.

## Product decision: Priority 2 `@agent-native/*` exclusion

BoxOS sidecar-decommission (Q14 / K16 / S17) currently says **nothing from
`@agent-native` ships inside `boxos.ui.*` modules** because the agent-native
licence is unassessed
(`Palladium docs/legal/agent-native-licensing-assessment.md`).

This design-system adapter is **not** a `boxos.ui.*` surface. It is a
**`lib/1` library module** with id `agent-native.lib.design_system`, intended as
a shared dependency other editor UI modules can mount.

**Required product decision for the boxos-code PR (must be explicit in the PR
body):**

| Option                             | Meaning                                                                                                                                                                                                                   |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A (recommended for this spike)** | Carve out an exception: `agent-native.lib.*` library modules may be hosted after digest + DSSE verify, while `boxos.ui.*` still must not bundle `@agent-native/*` package graphs. Document the exception next to Q14/K16. |
| **B**                              | Keep the hard exclusion: do not host this module until legal clears `@agent-native/*`. Then this host PR is blocked on legal, not engineering.                                                                            |

If Option A: update the plan docs that restate the blanket exclusion so they
name the `agent-native.lib.*` exception. Do **not** silently ship `@agent-native`
into `boxos.ui.chat`.

## Current state in boxos-code (as of this write-up)

| Area                            | State                                                                            |
| ------------------------------- | -------------------------------------------------------------------------------- |
| Priority 1 pot tool federation  | Live in sauce-pot-mono; ADR-F1 documents `ModuleVersionDescriptor`               |
| Priority 2 UI module host (M01) | **Not started** — planned only                                                   |
| Charon verify-and-cache (H03)   | **Not started** — planned only                                                   |
| Live editor UI module loader    | **Absent** — no checked-in loader that consumes `dist/module` blobs for webviews |
| This module                     | Built + acceptance-mirrored in agent-native; **not** registered in boxos-code    |

So the first host PR is a **spike / minimal M01 slice**, not a full FM-40 chat cutover.

## Files and areas to touch

### 1. New packages (M01 minimal slice) — **EDITOR**

Create (names follow sidecar-decommission M01; shorten only if an existing
package already owns the same role):

| Path                                | Role                                                                                                                                                                          |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/boxos-module-contract/`   | Shared types: `ModuleVersionDescriptor`, `TrustClass`, `HostKind`, `lib/1` + `ui/1` stubs. Mirror ADR-F1 fields; add optional `shared` + `exports` for editor UI/lib modules. |
| `packages/boxos-module-host/`       | Webview host: CSP nonce, import map with integrity hashes from `files[]`, one React singleton per realm, dynamic `import()` of verified blob URLs.                            |
| `packages/boxos-module-sdk/` (thin) | Optional: `mountLib(moduleId)` helper for host code; keep surface small for the spike.                                                                                        |

**Spike alternative (acceptable for first PR):** a single package under
`packages/boxos-module-host/` that embeds the contract types, if three packages
are too heavy for the first merge. Still register the module id and digests the
same way.

### 2. Charon verify-and-cache (H03) — **CHARON / AUTH·SECURITY**

| Path                                 | Role                                                                                                                                                                   |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/charon/src/modules/` (new) | Resolve pin → fetch blobs by digest → verify DSSE + every file digest against Canon/dev anchors → cache under `BOXOS_HOME` by digest → serve bytes to the editor host. |

For a **local-dev spike only**, Charon may load a directory of prebuilt module
files (path config) instead of hitting pot `GET /v1/modules/*`, but must still
run the same digest + revocation checks. Production path remains pot → Charon →
editor (never canon at runtime).

### 3. Editor / Mission Control mount surface — **EDITOR**

Minimal visible proof (pick one; prefer Mission Control / a dedicated command):

| Area                                                                                    | Suggested touch                                                                                                   |
| --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `src/vs/workbench/contrib/boxosChat/` **or** a small `boxosDesignSystemPreview` contrib | Command + webview that mounts `agent-native.lib.design_system` and renders `Button` (or theme provider + button). |
| Workbench contribution registration                                                     | `package.json` contrib points / `browser` entry so the command is discoverable.                                   |

Do **not** replace `boxos.ui.chat` in this PR.

### 4. Pin / register the module

Exact digest pin (no ranges):

1. Copy or CI-fetch the built tree from agent-native
   `packages/federated-agent-native-design-system/dist/module/` (or a release
   tarball once published).
2. Seed locally for the spike, e.g.:
   - `resources/federated-modules/agent-native.lib.design_system/<digest>/`
     containing `manifest.json`, `attestation.dsse.json`, and content files; or
   - Charon cache seeded from that tree under `BOXOS_HOME`.
3. Host config / seed row must pin:
   - `module`: `agent-native.lib.design_system`
   - `version_digest`: exact sha256 from `manifest.digest`
   - `export` / entry: `entry` or a path from `manifest.exports` (e.g. `./react/button`)

Update the pin whenever the agent-native package rebuilds (new digest = new pin).

### 5. Shared singleton versions

Host import map for the webview realm must satisfy:

```json
"shared": {
  "react": { "singleton": true, "requiredVersion": "^19.0.0" },
  "react-dom": { "singleton": true, "requiredVersion": "^19.0.0" }
}
```

Provide `react`, `react-dom`, `react/jsx-runtime`, `react/jsx-dev-runtime`, and
`react-dom/client` as host-owned URLs. Do not let the module load a second React.

### 6. Docs to update in the same PR

| Doc                                                                                       | Change                                                                                                          |
| ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `docs/platform/federation/ADR-F1-pot-tool-modules.md` (or Priority 2 follow-on ADR)       | Note `lib/1` + `agent-native.lib.design_system` as the first editor-hosted lib spike; `shared` field for React. |
| `docs/plans/sidecar-decommission/05-questions.md` (Q14) and/or `decision-review.md` (K16) | Record Option A exception **or** explicit deferral (Option B).                                                  |
| `docs/plans/sidecar-decommission/01-inventory.md` / M01 / H03 cards                       | Mark spike progress; do not claim FM-40 done.                                                                   |

## Manifest shape the host must accept

Required fields (fail closed if missing/mismatched):

- `module`, `version`, `digest` (64 hex), `trustClass`, `hostApi`, `entry`, `hosts`, `files[]`
- Each `files[]` entry: `{ path, digest, bytes }`
- Recompute file-set digest; mismatch → `error:t1:digest-mismatch`
- Missing entry → `error:t1:export-missing`
- `revoked: true` → refuse
- `hosts` must include `editor` for this module
- Editor lib modules also carry `shared` + `exports` (additive vs Priority 1 pot descriptors)

Attestation: production requires a real DSSE signature verifiable with Canon/dev
keys. Agent-native CI currently emits an **unsigned stub**
(`signatures: [{ keyid: "dev-unsigned", sig: "" }]`) so shape checks pass;
Charon must either (a) sign with the BoxOS pipeline before intake, or (b) for
local spike only, allow a documented `dev-unsigned` trust path that never ships
to production orgs.

## How to verify in the IDE

1. Build/sign (or load unsigned-dev) the module; confirm `manifest.digest`.
2. Launch BOX-OS with Charon (or spike local module dir) configured to the pin.
3. Run the preview command / open the preview webview.
4. Confirm:
   - No second React copy (React DevTools / singleton assert).
   - Button (or chosen control) paints with design-system tokens/CSS.
   - Loader refuses a mutated file (tamper digests → `error:t1:digest-mismatch`).
   - Loader refuses `revoked: true`.
5. Automated: add a boxos-code `node:test` (or Playwright webview smoke) that
   feeds `dist/module` through the real host verifier — same checks agent-native
   mirrors in `scripts/boxos-loader-accept.mjs`.

## Merge-risk flags (Eric must merge when marked)

| Flag                         | Touches?                                                                                                                                                                                | Why                                                    |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| **`.github` workflows**      | **Likely yes** if CI must fetch/pin the agent-native artifact or run module-host conformance                                                                                            | Workflow edits need Eric                               |
| **Dependencies / toolchain** | **Yes** if adding workspace packages, React 19 alignment for the host webview, or `@boxos/module-verify` / compiler packages                                                            | Lockfile + toolchain need Eric                         |
| **Auth / security**          | **Yes** — Charon verify-and-cache, DSSE anchors, CSP / import-map integrity, trust-class gating                                                                                         | Security path needs Eric                               |
| **Release files**            | **Maybe** — if product ships include new packages or seed modules in the IDE artifact; modules themselves are not compiled into the editor binary per plan (C05), but host packages are | Flag any `product.json` / gulp / build include changes |

**Unflagged (ordinary editor PR surface):** webview contrib UI, command registration, docs-only plan updates for the Q14 exception — still review, but not the same merge gate class as workflows/auth/release.

## Out of scope for the first boxos-code PR

- Replacing Mission Control / `boxos.ui.chat` with agent-native chat.
- Bundling `@agent-native/core`, toolkit, or templates into any module.
- Org-compiled (`org_compiled`) trust class (deferred, t269u).
- Pushing or opening PRs from this agent-native workstream into boxos-code.

## Acceptance criteria for the boxos-code PR

- [ ] Module pin for `agent-native.lib.design_system` with exact digest
- [ ] Verifier refuses digest mismatch and revoked manifests
- [ ] Webview renders at least one design-system React control from the module entry/export
- [ ] React is a singleton for that realm at `^19`
- [ ] Q14/K16 exception (Option A) or explicit legal block (Option B) documented
- [ ] Merge-risk flags called out in the PR for Eric
