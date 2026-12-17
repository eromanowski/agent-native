import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { acceptModuleDir } from "./boxos-loader-accept.mjs";
import { build, digestFileSet } from "./build-self-contained.mjs";

const PKG_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const MODULE_DIR = path.join(PKG_ROOT, "dist", "module");
const MANIFEST_PATH = path.join(MODULE_DIR, "manifest.json");

describe("@agent-native/federated-design-system build", () => {
  it("digestFileSet is order-independent for the same entries", () => {
    const a = [
      { path: "b.js", digest: "bb", bytes: 2 },
      { path: "a.js", digest: "aa", bytes: 1 },
    ];
    const b = [
      { path: "a.js", digest: "aa", bytes: 1 },
      { path: "b.js", digest: "bb", bytes: 2 },
    ];
    assert.equal(digestFileSet(a), digestFileSet(b));
    assert.equal(digestFileSet(a).length, 64);
  });

  it("build emits self-contained module accepted by BoxOS loader mirror", async () => {
    const result = await build();
    assert.equal(result.mode, "esbuild-self-contained");
    assert.equal(result.digest.length, 64);
    assert.match(result.digest, /^[a-f0-9]{64}$/);
    assert.ok(existsSync(MANIFEST_PATH));

    const manifest = JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));
    assert.equal(manifest.module, "agent-native.lib.design_system");
    assert.equal(manifest.digest, result.digest);
    assert.equal(manifest.trustClass, "canon_signed");
    assert.equal(manifest.contract, "lib/1");
    assert.equal(manifest.hostApi, "^1.0");
    assert.equal(manifest.entry, "entry.js");
    assert.deepEqual(manifest.hosts, ["editor"]);
    assert.equal(manifest.shared.react.singleton, true);
    assert.equal(manifest.shared["react-dom"].singleton, true);
    assert.ok(manifest.files.length > 0);
    assert.ok(statSync(path.join(MODULE_DIR, "entry.js")).size >= 1024);
    assert.ok(existsSync(path.join(MODULE_DIR, "css", "tokens.css")));
    assert.ok(existsSync(path.join(MODULE_DIR, "react", "button.js")));

    const entry = readFileSync(path.join(MODULE_DIR, "entry.js"), "utf8");
    assert.equal(
      /^export \* from ["']@agent-native\//m.test(entry) &&
        entry.trim().split("\n").length < 5,
      false,
    );

    const accept = acceptModuleDir(MODULE_DIR);
    assert.equal(accept.ok, true, accept.ok ? "" : accept.errors.join("; "));
  });
});
