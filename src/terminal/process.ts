/* A terminal app inside a Web Worker, as far as tui needs it. Its streams go to runApp (`input`, `output`): what the
 * app writes goes to the page, which paints it in a terminal, and the page's keys, pointer and size come back. tui
 * still reads a little from `process` itself (its environment, exit, its signal and crash handlers): a small one, set
 * here, before tui loads. The same idea as the examples of tui-sdk.dev. */

type Listener = (...args: never[]) => void

const post = (message: unknown) => (self as unknown as Worker).postMessage(message)
const decoder = new TextDecoder()
const encoder = new TextEncoder()
const resized = new Set<Listener>()
const keyed = new Set<(chunk: Uint8Array) => void>()
let columns = 80
let rows = 24
// off and removeListener: one gesture under its two Node names
const unresize = (_event: string, listener: Listener) => (resized.delete(listener), output)
const unkey = (_event: string, listener: (chunk: Uint8Array) => void) => (keyed.delete(listener), input)

/** What the app draws: sent to the page. */
export const output = {
  isTTY: true,
  get columns() {
    return columns
  },
  get rows() {
    return rows
  },
  write(bytes: string | Uint8Array) {
    post({ type: "out", data: typeof bytes === "string" ? bytes : decoder.decode(bytes) })
    return true
  },
  on(event: string, listener: Listener) {
    if (event === "resize") resized.add(listener)
    return output
  },
  off: unresize,
  removeListener: unresize,
}

/** The page's keys and pointer. */
export const input = {
  isTTY: true,
  setRawMode: () => input,
  on(event: string, listener: (chunk: Uint8Array) => void) {
    if (event === "data") keyed.add(listener)
    return input
  },
  off: unkey,
  removeListener: unkey,
  resume: () => input,
  pause: () => input,
}

// signals, exit and crash handlers: a worker has none, so they are kept and never called
const noop = () => process
const process = {
  env: { TERM: "xterm-256color", COLORTERM: "truecolor" } as Record<string, string | undefined>,
  exitCode: undefined as number | undefined,
  // where a crash is told: on the screen
  stderr: output,
  on: noop,
  off: noop,
  exit(code = 0) {
    post({ type: "exit", code })
    self.close()
    throw new Error("exit")
  },
}

Object.assign(globalThis, {
  process,
  setImmediate: (callback: () => void) => setTimeout(callback, 0),
})

/** The page starts the app at its terminal's size, with what it knows of the visitor (a worker can't ask: it has no
 * matchMedia), then sends keys and resizes. */
export function listen(start: (visitor: { reduced: boolean }) => void) {
  self.addEventListener("message", (event: MessageEvent) => {
    const message = event.data
    if (message.type === "data") {
      const chunk = encoder.encode(message.data)
      for (const listener of keyed) listener(chunk)
    } else if (message.type === "resize" || message.type === "start") {
      columns = message.columns
      rows = message.rows
      if (message.type === "start") start({ reduced: Boolean(message.reduced) })
      else for (const listener of resized) (listener as () => void)()
    }
  })
}
