/* Builds the terminal into dist/main.js: one file, the font and every dependency inside. */
import { fileURLToPath } from "node:url"
import * as esbuild from "esbuild"

await esbuild.build({
  entryPoints: [fileURLToPath(new URL("main.ts", import.meta.url))],
  outfile: fileURLToPath(new URL("dist/main.js", import.meta.url)),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  minify: true,
  loader: { ".woff": "binary" },
  // some dependencies still call require() on Node's own modules
  banner: { js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' },
  logLevel: "info",
})
