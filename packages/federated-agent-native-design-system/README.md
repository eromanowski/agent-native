# `@agent-native/federated-design-system`

Additive **BoxOS-style** digest-pinned ESM adapter for
`@agent-native/design-system` and `@agent-native/design-system-react`.

This is **not** Webpack / Rspack Module Federation. The build emits a
`ModuleVersionDescriptor`-shaped tree under `dist/module/` that matches the
contract documented in boxos-code
`docs/platform/federation/ADR-F1-pot-tool-modules.md`.

## Module identity

| Field                     | Value                                                        |
| ------------------------- | ------------------------------------------------------------ |
| `module`                  | `agent-native.lib.design_system`                             |
| `contract`                | `lib/1`                                                      |
| `hostApi`                 | `^1.0`                                                       |
| `hosts`                   | `["editor"]`                                                 |
| `trustClass` (dev builds) | `canon_signed` (unsigned DSSE stub until BoxOS signs)        |
| `shared`                  | `react` + `react-dom` singletons, `requiredVersion: ^19.0.0` |

## Build

Upstream packages must already be built:

```bash
pnpm --filter @agent-native/design-system build
pnpm --filter @agent-native/design-system-react build
pnpm --filter @agent-native/federated-design-system build
```

Output:

```
dist/module/
  manifest.json
  attestation.dsse.json   # unsigned dev stub
  entry.js                # self-contained ESM (react externals only)
  design-system.js
  react/<curated>.js
  css/...
```

Blobs are self-contained: only `react` / `react-dom` (+ jsx runtimes) stay
external so a BoxOS editor host can provide one React singleton per webview.
There are **no** live `@agent-native/*` import strings in the emitted entry.

## Accept / test (BoxOS loader mirror)

`@boxos/module-verify` is not vendored here. CI runs a mirror of the documented
fail-closed checks:

```bash
pnpm --filter @agent-native/federated-design-system test
pnpm --filter @agent-native/federated-design-system accept:boxos
```

Checks cover required manifest keys, digest recomputation
(`error:t1:digest-mismatch`), entry presence (`error:t1:export-missing`),
shared React singletons, hosts allow-list, and refusal of package-name re-export
stubs.

## BoxOS IDE hosting

This package **does not** change `eromanowski/boxos-code`. See
[BOXOS-HOST-SPEC.md](./BOXOS-HOST-SPEC.md) for the exact host-side change Eric’s
bot loop should open there.
