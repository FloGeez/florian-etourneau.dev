#!/usr/bin/env node
/* The site's terminal, in a real one: the same app (src/terminal/app.ts), its font inlined, and links opened in the
 * browser. Built into one file with no dependency (build.mjs). */
import { spawn } from "node:child_process"
import { runApp } from "tui"
import font from "etourneau/terminal/bricolage-grotesque-800.woff"
import { keys, onOpen, useFont, view } from "../src/terminal/app.ts"
import { hearMouse } from "./mouse.ts"

// The dark theme's night and text (etourneau/tokens): the app is drawn for them, so it takes them for the terminal's
// own background and text while it runs, light themes included, and gives the terminal its colours back when it quits.
const NIGHT = "#0D0912"
const TEXT = "#F2EEF7"

/** Opens a web or mail link in the default app; anything else is ignored. */
function open(url: string) {
  if (!/^(https?:|mailto:)/.test(url)) return
  const [command, ...args] =
    process.platform === "win32" ? ["rundll32", "url.dll,FileProtocolHandler", url] : [process.platform === "darwin" ? "open" : "xdg-open", url]
  spawn(command as string, args, { stdio: "ignore", detached: true }).on("error", () => {}).unref()
}

process.stdout.write(`\x1b]11;${NIGHT}\x07\x1b]10;${TEXT}\x07`)
process.on("exit", () => process.stdout.write("\x1b]111\x07\x1b]110\x07"))
useFont(font)
onOpen(open)
runApp({ view, keys, fps: 60, mouse: true, colors: "truecolor" })
hearMouse()
