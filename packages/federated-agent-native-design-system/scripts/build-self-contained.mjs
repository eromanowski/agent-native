#!/usr/bin/env node
/**
 * Builds a BoxOS-style digest-pinned ESM module under dist/module/.
 *
 * Self-contained esbuild bundles: only react / react-dom (+ jsx runtimes)
 * are external. Hosts load blobs by digest without resolving
 * `@agent-native/*` package names. CSS is copied from
 * packages/design-system/css.
 *
 * Matches ModuleVersionDescriptor fields from boxos-code
 * docs/platform/federation/ADR-F1-pot-tool-modules.md:
 * module, version, digest, trustClass, hostApi, entry, hosts, files[].
 */

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PKG_ROOT = path.resolve(__dirname, "..");
const REPO_PACKAGES = path.resolve(PKG_ROOT, "..");
const REPO_ROOT = path.resolve(REPO_PACKAGES, "..");
const OUT_DIR = path.join(PKG_ROOT, "dist", "module");
const STAGING_DIR = path.join(PKG_ROOT, "dist", ".bundle-staging");

export const MODULE_ID = "agent-native.lib.design_system";
export const CONTRACT = "lib/1";
export const HOST_API = "^1.0";
export const TRUST_CLASS = "canon_signed";
export const HOSTS = Object.freeze(["editor"]);
export const ENTRY = "entry.js";

const DESIGN_SYSTEM_DIR = path.join(REPO_PACKAGES, "design-system");
const DESIGN_SYSTEM_REACT_DIR = path.join(REPO_PACKAGES, "design-system-react");

const META_NAMES = new Set([
  "manifest.json",
  "attestation.dsse.json",
  ".gitkeep",
]);

const CURATED_REACT_EXPORTS = Object.freeze([
  "button",
  "dialog",
  "theme-provider",
  "tooltip",
  "popover",
  "select",
  "input",
  "checkbox",
  "switch",
  "tabs",
  "card",
  "badge",
]);

const REACT_EXTERNALS = Object.freeze([
  "react",
  "react-dom",
  "react/jsx-runtime",
  "react/jsx-dev-runtime",
  "react-dom/client",
]);

/**
 * @param {Array<{ path: string; digest: string; bytes: number }>} files
 * @returns {string}
 */
export function digestFileSet(files) {
  const sorted = [...files].sort((a, b) => a.path.localeCompare(b.path));
  const hash = createHash("sha256");
  for (const file of sorted) {
    hash.update(`${file.path}\0${file.digest}\0${file.bytes}\n`);
  }
  return hash.digest("hex");
}

/**
 * @param {string} dir
 * @param {string} [prefix]
 * @returns {string[]}
 */
function listFilesRecursive(dir, prefix = "") {
  /** @type {string[]} */
  const out = [];
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const abs = path.join(dir, name);
    const rel = prefix ? `${prefix}/${name}` : name;
    if (statSync(abs).isDirectory()) {
      out.push(...listFilesRecursive(abs, rel));
    } else {
      out.push(rel);
    }
  }
  return out;
}

/**
 * @param {unknown} exportsField
 * @returns {string[]}
 */
function collectExportSubpaths(exportsField) {
  if (!exportsField || typeof exportsField !== "object") return [];
  /** @type {string[]} */
  const keys = [];
  for (const key of Object.keys(exportsField)) {
    if (key === "./package.json") continue;
    if (key.includes("*")) continue;
    if (key.endsWith(".css") || key.endsWith(".md") || key.endsWith(".txt")) {
      continue;
    }
    if (key.endsWith(".json") && key !== ".") continue;
    keys.push(key);
  }
  return keys.sort((a, b) => a.localeCompare(b));
}

/**
 * @returns {Promise<typeof import("esbuild")>}
 */
async function loadEsbuild() {
  try {
    return await import("esbuild");
  } catch {
    const require = createRequire(import.meta.url);
    const roots = [PKG_ROOT, REPO_ROOT];
    for (const root of roots) {
      try {
        const resolved = require.resolve("esbuild", { paths: [root] });
        return await import(pathToFileURL(resolved).href);
      } catch {
        // try next
      }
    }
    // Last resort: known pnpm store paths under the repo root.
    const pnpm = path.join(REPO_ROOT, "node_modules", ".pnpm");
    if (existsSync(pnpm)) {
      for (const name of readdirSync(pnpm)) {
        if (!name.startsWith("esbuild@")) continue;
        const candidate = path.join(
          pnpm,
          name,
          "node_modules",
          "esbuild",
          "lib",
          "main.js",
        );
        if (existsSync(candidate)) {
          return await import(pathToFileURL(candidate).href);
        }
      }
    }
    throw new Error(
      "esbuild is required to build self-contained federated module blobs",
    );
  }
}

function cleanOutDir() {
  mkdirSync(path.dirname(OUT_DIR), { recursive: true });
  if (existsSync(OUT_DIR)) {
    for (const name of readdirSync(OUT_DIR)) {
      if (name === ".gitkeep") continue;
      rmSync(path.join(OUT_DIR, name), { recursive: true, force: true });
    }
  } else {
    mkdirSync(OUT_DIR, { recursive: true });
  }
}

/**
 * @param {string} filePath
 * @param {string} source
 */
function writeText(filePath, source) {
  mkdirSync(path.dirname(filePath), { recursive: true });
  writeFileSync(filePath, source, "utf8");
}

/**
 * @param {string} cssSrc
 * @param {string} cssDest
 */
function copyCssTree(cssSrc, cssDest) {
  if (!existsSync(cssSrc)) {
    throw new Error(`design-system CSS not found at ${cssSrc}`);
  }
  mkdirSync(cssDest, { recursive: true });
  cpSync(cssSrc, cssDest, { recursive: true });
}

/**
 * @param {string} filter
 */
function buildWorkspacePackage(filter) {
  const result = spawnSync("pnpm", ["--filter", filter, "build"], {
    cwd: REPO_ROOT,
    stdio: "inherit",
    env: process.env,
    shell: process.platform === "win32",
  });
  if (result.status !== 0) {
    throw new Error(
      `Failed to build ${filter} (exit ${String(result.status)})`,
    );
  }
}

function assertUpstreamDists() {
  const dsIndex = path.join(DESIGN_SYSTEM_DIR, "dist", "index.js");
  const reactButton = path.join(
    DESIGN_SYSTEM_REACT_DIR,
    "dist",
    "ui",
    "base-ui",
    "button.js",
  );
  if (!existsSync(dsIndex)) {
    console.log("Upstream design-system dist missing; building…");
    buildWorkspacePackage("@agent-native/design-system");
  }
  if (!existsSync(reactButton)) {
    console.log("Upstream design-system-react dist missing; building…");
    buildWorkspacePackage("@agent-native/design-system-react");
  }
  if (!existsSync(dsIndex)) {
    throw new Error(
      `Missing ${dsIndex} after build. Run: pnpm --filter @agent-native/design-system build`,
    );
  }
  if (!existsSync(reactButton)) {
    throw new Error(
      `Missing ${reactButton} after build. Run: pnpm --filter @agent-native/design-system-react build`,
    );
  }
}

/**
 * @param {typeof import("esbuild")} esbuild
 * @param {{
 *   designSystemPkg: { name: string; version: string; exports?: unknown };
 *   designSystemReactPkg: { name: string; version: string; exports?: unknown };
 * }} pkgs
 * @returns {Promise<Record<string, string>>}
 */
async function buildSelfContained(esbuild, pkgs) {
  rmSync(STAGING_DIR, { recursive: true, force: true });
  mkdirSync(STAGING_DIR, { recursive: true });

  const reactSubs = collectExportSubpaths(pkgs.designSystemReactPkg.exports)
    .map((s) => s.replace(/^\.\//, ""))
    .filter((s) => s && s !== ".");

  const curated = CURATED_REACT_EXPORTS.filter((name) =>
    reactSubs.includes(name),
  );
  if (curated.length === 0) {
    throw new Error(
      "No curated react exports found in @agent-native/design-system-react",
    );
  }

  /** @type {Array<{ inFile: string; outFile: string; mapKey: string }>} */
  const builds = [];

  const dsSubs = collectExportSubpaths(pkgs.designSystemPkg.exports);
  if (!dsSubs.includes(".")) dsSubs.unshift(".");
  for (const sub of dsSubs) {
    const outFile =
      sub === "."
        ? "design-system.js"
        : `design-system/${sub.replace(/^\.\//, "")}.js`;
    const inFile = path.join(
      STAGING_DIR,
      outFile.replaceAll("/", "__").replace(/\.js$/, ".mjs"),
    );
    const specifier =
      sub === "."
        ? pkgs.designSystemPkg.name
        : `${pkgs.designSystemPkg.name}/${sub.replace(/^\.\//, "")}`;
    writeText(inFile, `export * from ${JSON.stringify(specifier)};\n`);
    const mapKey =
      sub === "."
        ? "./design-system"
        : `./design-system/${sub.replace(/^\.\//, "")}`;
    builds.push({ inFile, outFile, mapKey });
  }

  for (const name of curated) {
    const outFile = `react/${name}.js`;
    const inFile = path.join(STAGING_DIR, `react__${name}.mjs`);
    writeText(
      inFile,
      `export * from ${JSON.stringify(`${pkgs.designSystemReactPkg.name}/${name}`)};\n`,
    );
    builds.push({ inFile, outFile, mapKey: `./react/${name}` });
  }

  const entryIn = path.join(STAGING_DIR, "entry.mjs");
  writeText(
    entryIn,
    [
      `export * from ${JSON.stringify(pkgs.designSystemPkg.name)};`,
      ...curated.map((name) => {
        const exportName = name.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
        return `export * as ${exportName} from ${JSON.stringify(`${pkgs.designSystemReactPkg.name}/${name}`)};`;
      }),
      "",
    ].join("\n"),
  );
  builds.push({ inFile: entryIn, outFile: ENTRY, mapKey: "." });

  for (const item of builds) {
    const outfile = path.join(OUT_DIR, item.outFile);
    mkdirSync(path.dirname(outfile), { recursive: true });
    await esbuild.build({
      entryPoints: [item.inFile],
      outfile,
      bundle: true,
      format: "esm",
      platform: "browser",
      target: ["es2022"],
      external: [...REACT_EXTERNALS],
      logLevel: "warning",
      // Resolve workspace packages from the monorepo root.
      nodePaths: [
        path.join(REPO_ROOT, "node_modules"),
        path.join(PKG_ROOT, "node_modules"),
      ],
    });
  }

  const entryAbs = path.join(OUT_DIR, ENTRY);
  if (!existsSync(entryAbs)) {
    throw new Error(`esbuild did not emit ${ENTRY}`);
  }
  const entrySize = statSync(entryAbs).size;
  if (entrySize < 1024) {
    throw new Error(
      `entry.js is unexpectedly small (${entrySize} bytes); expected a bundled payload`,
    );
  }
  const entrySource = readFileSync(entryAbs, "utf8");
  if (
    /^export \* from ["']@agent-native\//m.test(entrySource) &&
    entrySource.trim().split("\n").length < 5
  ) {
    throw new Error("entry.js still looks like a package-name re-export stub");
  }

  /** @type {Record<string, string>} */
  const exportsMap = {};
  for (const item of builds) {
    exportsMap[item.mapKey] = `./${item.outFile}`;
  }
  for (const rel of listFilesRecursive(path.join(OUT_DIR, "css"))) {
    exportsMap[`./css/${rel}`] = `./css/${rel}`;
  }

  rmSync(STAGING_DIR, { recursive: true, force: true });
  return exportsMap;
}

/**
 * @returns {Array<{ path: string; digest: string; bytes: number }>}
 */
function collectContentFiles() {
  return listFilesRecursive(OUT_DIR)
    .filter((rel) => !META_NAMES.has(rel))
    .map((rel) => {
      const abs = path.join(OUT_DIR, rel);
      const buf = readFileSync(abs);
      return {
        path: rel.replaceAll("\\", "/"),
        digest: createHash("sha256").update(buf).digest("hex"),
        bytes: buf.byteLength,
      };
    })
    .sort((a, b) => a.path.localeCompare(b.path));
}

/**
 * @param {string} digest
 * @param {string} version
 */
function writeAttestation(digest, version) {
  const statement = {
    _type: "https://in-toto.io/Statement/v1",
    subject: [{ name: MODULE_ID, digest: { sha256: digest } }],
    predicateType: "https://boxos.dev/module-attestation/v1",
    predicate: {
      module: MODULE_ID,
      version,
      trustClass: TRUST_CLASS,
      signing: "unsigned-dev-stub",
      note: "UNSIGNED DEV KEY STUB — not production signing. Replace with DSSE signed by the BoxOS canon/dev key pipeline before Arkheion intake.",
    },
  };
  const payload = Buffer.from(JSON.stringify(statement), "utf8").toString(
    "base64url",
  );
  writeFileSync(
    path.join(OUT_DIR, "attestation.dsse.json"),
    `${JSON.stringify(
      {
        payloadType: "application/vnd.in-toto+json",
        payload,
        signatures: [{ keyid: "dev-unsigned", sig: "" }],
        note: "Dev attestation stub — signatures empty on purpose.",
      },
      null,
      2,
    )}\n`,
    "utf8",
  );
}

/**
 * @returns {Promise<{ manifestPath: string; digest: string; mode: string }>}
 */
export async function build() {
  assertUpstreamDists();

  const designSystemPkg = JSON.parse(
    readFileSync(path.join(DESIGN_SYSTEM_DIR, "package.json"), "utf8"),
  );
  const designSystemReactPkg = JSON.parse(
    readFileSync(path.join(DESIGN_SYSTEM_REACT_DIR, "package.json"), "utf8"),
  );
  const version = designSystemPkg.version;

  cleanOutDir();
  copyCssTree(path.join(DESIGN_SYSTEM_DIR, "css"), path.join(OUT_DIR, "css"));

  const esbuild = await loadEsbuild();
  const exportsMap = await buildSelfContained(esbuild, {
    designSystemPkg,
    designSystemReactPkg,
  });

  const files = collectContentFiles();
  const digest = digestFileSet(files);

  const manifest = {
    module: MODULE_ID,
    version,
    digest,
    trustClass: TRUST_CLASS,
    contract: CONTRACT,
    hostApi: HOST_API,
    entry: ENTRY,
    hosts: [...HOSTS],
    shared: {
      react: { singleton: true, requiredVersion: "^19.0.0" },
      "react-dom": { singleton: true, requiredVersion: "^19.0.0" },
    },
    exports: exportsMap,
    files,
    revoked: false,
  };

  writeFileSync(
    path.join(OUT_DIR, "manifest.json"),
    `${JSON.stringify(manifest, null, 2)}\n`,
    "utf8",
  );
  writeAttestation(digest, version);

  return {
    manifestPath: path.join(OUT_DIR, "manifest.json"),
    digest,
    mode: "esbuild-self-contained",
  };
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const result = await build();
  console.log(
    `Built ${MODULE_ID} digest=${result.digest} mode=${result.mode} → ${result.manifestPath}`,
  );
}
