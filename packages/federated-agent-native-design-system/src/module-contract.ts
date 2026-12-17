/**
 * BoxOS-aligned federated lib module contract (`lib/1`) for the design-system
 * adapter. Types only — the built artifact lives under `dist/module/`.
 *
 * Field set mirrors ModuleVersionDescriptor in boxos-code
 * docs/platform/federation/ADR-F1-pot-tool-modules.md, plus `shared` for
 * editor webview React singleton rules (Priority 2).
 */

export const MODULE_ID = "agent-native.lib.design_system" as const;
export const CONTRACT = "lib/1" as const;
export const HOST_API = "^1.0" as const;
export const TRUST_CLASS_DEV = "canon_signed" as const;

export type TrustClass =
  | "builtin"
  | "canon_signed"
  | "org_compiled"
  | "content";

export type HostKind =
  | "tools_host"
  | "histos"
  | "boxci"
  | "mrtask"
  | "charon"
  | "editor";

export type SharedSingleton = {
  readonly singleton: true;
  readonly requiredVersion: string;
};

export type ModuleFileEntry = {
  readonly path: string;
  readonly digest: string;
  readonly bytes: number;
};

export type FederatedLibManifest = {
  readonly module: typeof MODULE_ID;
  readonly version: string;
  /** sha256 hex of the module file set (64 chars, no `sha256:` prefix). */
  readonly digest: string;
  readonly trustClass: TrustClass;
  readonly contract: typeof CONTRACT;
  readonly hostApi: typeof HOST_API;
  readonly entry: string;
  readonly hosts: readonly HostKind[];
  readonly shared: {
    readonly react: SharedSingleton;
    readonly "react-dom": SharedSingleton;
  };
  readonly exports: Readonly<Record<string, string>>;
  readonly files: readonly ModuleFileEntry[];
  readonly revoked: boolean;
};
