/// <reference types="node" />
/**
 * Loads esptool-js's single-file build (node_modules/esptool-js/bundle.js, the file the app bundles) for Jest.
 * The file is plain ES2020 with one `export { … }` at the end and no imports, so that statement is turned into a
 * return value instead of adding esptool-js to Jest's transform list for every test.
 */
import { readFileSync } from "fs";

type Exports = Record<string, any>;
let cached: Exports | null = null;

export function loadEsptoolBundle(): Exports {
  if (cached) return cached;
  const src = readFileSync(require.resolve("esptool-js/bundle.js"), "utf8");
  const m = /export\s*\{([^}]*)\}\s*;?\s*$/.exec(src);
  if (!m) throw new Error("esptool-js/bundle.js: no export statement at the end");
  const names = m[1].split(",").map((part) => {
    const [local, exported] = part.trim().split(/\s+as\s+/);
    return `${JSON.stringify(exported ?? local)}: ${local}`;
  });
  cached = new Function(`${src.slice(0, m.index)}\nreturn { ${names.join(", ")} };`)() as Exports;
  return cached;
}
