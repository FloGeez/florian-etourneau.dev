/* Builds the terminal into dist/main.js: one file, the font and every dependency inside. */
import * as esbuild from "esbuild"

await esbuild.build({
  entryPoints: [new URL("main.ts", import.meta.url).pathname.slice(1)].map(decodeURIComponent),
  outfile: decodeURIComponent(new URL("dist/main.js", import.meta.url).pathname.slice(1)),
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
