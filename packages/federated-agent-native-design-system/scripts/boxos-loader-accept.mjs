#!/usr/bin/env node
/**
 * Mirrors BoxOS / Sauce Pot federated-module intake checks from
 * boxos-code docs/platform/federation/ADR-F1-pot-tool-modules.md
 * (ModuleVersionDescriptor + fail-closed digest rules).
 *
 * sauce-pot-mono `@boxos/module-verify` is not available in this repo;
 * this smoke reimplements the documented acceptance surface so CI can
 * prove the built artifact is loader-shaped.
 *
 * Usage:
 *   node scripts/boxos-loader-accept.mjs [path/to/dist/module]
 */

import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_MODULE_DIR = path.resolve(__dirname, "..", "dist", "module");

const REQUIRED_MANIFEST_KEYS = Object.freeze([
  "module",
  "version",
  "digest",
  "trustClass",
  "hostApi",
  "entry",
  "hosts",
  "files",
]);

const ALLOWED_TRUST = new Set([
  "builtin",
  "canon_signed",
  "org_compiled",
  "content",
]);

const ALLOWED_HOSTS = new Set([
  "tools_host",
  "histos",
  "boxci",
  "mrtask",
  "charon",
  "editor",
]);

/**
 * @param {string} dir
 * @param {string} [prefix]
 * @returns {string[]}
 */
function listFilesRecursive(dir, prefix = "") {
  /** @type {string[]} */
  const out = [];
  for (const name of readdirSync(dir)) {
    if (name === "manifest.json" || name === "attestation.dsse.json") continue;
    if (name === ".gitkeep") continue;
    const abs = path.join(dir, name);
    const rel = prefix ? `${prefix}/${name}` : name;
    if (statSync(abs).isDirectory()) {
      out.push(...listFilesRecursive(abs, rel));
    } else {
      out.push(rel.replaceAll("\\", "/"));
    }
  }
  return out;
}

/**
 * @param {Array<{ path: string; digest: string; bytes: number }>} files
 */
function digestFileSet(files) {
  const sorted = [...files].sort((a, b) => a.path.localeCompare(b.path));
  const hash = createHash("sha256");
  for (const file of sorted) {
    hash.update(`${file.path}\0${file.digest}\0${file.bytes}\n`);
  }
  return hash.digest("hex");
}

/**
 * @param {string} moduleDir
 * @returns {{ ok: true, digest: string, module: string } | { ok: false, errors: string[] }}
 */
export function acceptModuleDir(moduleDir) {
  /** @type {string[]} */
  const errors = [];

  const manifestPath = path.join(moduleDir, "manifest.json");
  const attestationPath = path.join(moduleDir, "attestation.dsse.json");

  if (!existsSync(manifestPath)) {
    return { ok: false, errors: [`missing manifest.json under ${moduleDir}`] };
  }
  if (!existsSync(attestationPath)) {
    errors.push("missing attestation.dsse.json");
  }

  /** @type {Record<string, unknown>} */
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  } catch (err) {
    return {
      ok: false,
      errors: [`manifest.json is not valid JSON: ${String(err)}`],
    };
  }

  for (const key of REQUIRED_MANIFEST_KEYS) {
    if (!(key in manifest)) {
      errors.push(`manifest missing required key: ${key}`);
    }
  }

  if (typeof manifest.module !== "string" || !manifest.module.includes(".")) {
    errors.push(
      'manifest.module must be a dotted id (e.g. "agent-native.lib.design_system")',
    );
  }
  if (typeof manifest.version !== "string" || !manifest.version) {
    errors.push("manifest.version must be a non-empty string");
  }
  if (
    typeof manifest.digest !== "string" ||
    !/^[a-f0-9]{64}$/.test(manifest.digest)
  ) {
    errors.push(
      "manifest.digest must be 64-char lowercase sha256 hex (no sha256: prefix)",
    );
  }
  if (
    typeof manifest.trustClass !== "string" ||
    !ALLOWED_TRUST.has(manifest.trustClass)
  ) {
    errors.push(
      `manifest.trustClass must be one of ${[...ALLOWED_TRUST].join(", ")}`,
    );
  }
  if (typeof manifest.hostApi !== "string" || !manifest.hostApi) {
    errors.push("manifest.hostApi must be a semver range string");
  }
  if (typeof manifest.entry !== "string" || !manifest.entry.endsWith(".js")) {
    errors.push('manifest.entry must be a .js path (e.g. "entry.js")');
  }
  if (!Array.isArray(manifest.hosts) || manifest.hosts.length === 0) {
    errors.push("manifest.hosts must be a non-empty array");
  } else {
    for (const host of manifest.hosts) {
      if (!ALLOWED_HOSTS.has(host)) {
        errors.push(
          `manifest.hosts contains unknown host kind: ${String(host)}`,
        );
      }
    }
  }
  if (manifest.revoked === true) {
    errors.push("manifest.revoked is true — loader must refuse (fail closed)");
  }

  const shared = manifest.shared;
  if (!shared || typeof shared !== "object") {
    errors.push(
      "manifest.shared is required for editor UI modules (react singletons)",
    );
  } else {
    for (const dep of ["react", "react-dom"]) {
      const row = /** @type {Record<string, unknown>} */ (shared)[dep];
      if (!row || typeof row !== "object") {
        errors.push(`manifest.shared.${dep} missing`);
        continue;
      }
      if (row.singleton !== true) {
        errors.push(`manifest.shared.${dep}.singleton must be true`);
      }
      if (typeof row.requiredVersion !== "string" || !row.requiredVersion) {
        errors.push(`manifest.shared.${dep}.requiredVersion required`);
      }
    }
  }

  if (!Array.isArray(manifest.files) || manifest.files.length === 0) {
    errors.push("manifest.files must be a non-empty array");
  } else {
    /** @type {Map<string, { digest: string; bytes: number }>} */
    const listed = new Map();
    for (const file of manifest.files) {
      if (!file || typeof file !== "object") {
        errors.push("manifest.files entry is not an object");
        continue;
      }
      const f =
        /** @type {{ path?: unknown; digest?: unknown; bytes?: unknown }} */ (
          file
        );
      if (typeof f.path !== "string" || !f.path) {
        errors.push("manifest.files[].path required");
        continue;
      }
      if (typeof f.digest !== "string" || !/^[a-f0-9]{64}$/.test(f.digest)) {
        errors.push(`manifest.files[].digest invalid for ${f.path}`);
      }
      if (typeof f.bytes !== "number" || f.bytes < 0) {
        errors.push(`manifest.files[].bytes invalid for ${f.path}`);
      }
      listed.set(f.path, {
        digest: String(f.digest),
        bytes: Number(f.bytes),
      });
    }

    const onDisk = listFilesRecursive(moduleDir).sort();
    const listedPaths = [...listed.keys()].sort();
    if (onDisk.join("\n") !== listedPaths.join("\n")) {
      errors.push(
        `manifest.files path set mismatch with on-disk module tree (disk=${onDisk.length} listed=${listedPaths.length})`,
      );
    }

    for (const rel of onDisk) {
      const abs = path.join(moduleDir, rel);
      const buf = readFileSync(abs);
      const digest = createHash("sha256").update(buf).digest("hex");
      const listedFile = listed.get(rel);
      if (!listedFile) continue;
      if (listedFile.digest !== digest) {
        errors.push(`digest mismatch for ${rel}`);
      }
      if (listedFile.bytes !== buf.byteLength) {
        errors.push(`byte-size mismatch for ${rel}`);
      }
    }

    if (typeof manifest.digest === "string" && listed.size > 0) {
      const recomputed = digestFileSet(
        [...listed.entries()].map(([p, v]) => ({
          path: p,
          digest: v.digest,
          bytes: v.bytes,
        })),
      );
      if (recomputed !== manifest.digest) {
        errors.push(
          "manifest.digest does not match recomputed file-set digest (error:t1:digest-mismatch)",
        );
      }
    }
  }

  const entry = typeof manifest.entry === "string" ? manifest.entry : "";
  if (entry) {
    const entryAbs = path.join(moduleDir, entry);
    if (!existsSync(entryAbs)) {
      errors.push(`entry file missing: ${entry} (error:t1:export-missing)`);
    } else {
      const entrySrc = readFileSync(entryAbs, "utf8");
      if (
        /^export \* from ["']@agent-native\//m.test(entrySrc) &&
        entrySrc.trim().split("\n").length < 5
      ) {
        errors.push(
          "entry is a package-name re-export stub; BoxOS blob host cannot resolve @agent-native/*",
        );
      }
      if (statSync(entryAbs).size < 1024) {
        errors.push("entry.js too small to be a self-contained ESM payload");
      }
    }
  }

  if (existsSync(attestationPath)) {
    try {
      const att = JSON.parse(readFileSync(attestationPath, "utf8"));
      if (typeof att.payload !== "string" || !att.payload) {
        errors.push("attestation.dsse.json missing payload");
      }
      if (att.payloadType !== "application/vnd.in-toto+json") {
        errors.push(
          "attestation.payloadType must be application/vnd.in-toto+json",
        );
      }
      if (!Array.isArray(att.signatures)) {
        errors.push("attestation.signatures must be an array");
      }
    } catch (err) {
      errors.push(`attestation.dsse.json invalid: ${String(err)}`);
    }
  }

  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    digest: String(manifest.digest),
    module: String(manifest.module),
  };
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const moduleDir = path.resolve(process.argv[2] || DEFAULT_MODULE_DIR);
  const result = acceptModuleDir(moduleDir);
  if (!result.ok) {
    console.error("BoxOS loader acceptance FAILED:");
    for (const e of result.errors) console.error(`  - ${e}`);
    process.exit(1);
  }
  console.log(
    `BoxOS loader acceptance OK module=${result.module} digest=${result.digest}`,
  );
  console.log(
    "Note: attestation is an unsigned dev stub; production Charon/Arkheion intake requires a real DSSE signature from the BoxOS signing pipeline.",
  );
}
