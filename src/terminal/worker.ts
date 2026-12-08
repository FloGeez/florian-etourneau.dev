/* The terminal in a Web Worker: `process` first (process.ts), then tui, the app and the brand's font, fetched together
 * once the page has given the terminal's size. Links go back to the page, which opens them, and so do the hand
 * the pointer shows on what can be clicked and where one is, for the window's title. */
import font from "./bricolage-grotesque-800.woff?url"
import { listen } from "./process.ts"

listen(async ({ reduced }) => {
  const [{ runApp }, { view, keys, useFont, calm, onOpen, onPoint, onTitle }, bytes] = await Promise.all([
    import("tui"),
    import("./app.ts"),
    fetch(font).then((response) => response.arrayBuffer()),
  ])
  useFont(new Uint8Array(bytes))
  if (reduced) calm()
  onOpen((url) => self.postMessage({ type: "ouvre", url }))
  onPoint((hand) => self.postMessage({ type: "main", hand }))
  onTitle((text) => self.postMessage({ type: "titre", text }))
  // in the build, Vite turns `process.env` into `{}`: tui would not see COLORTERM and fall back to 16 colours
  runApp({ view, keys, fps: 60, mouse: true, colors: "truecolor" })
})
