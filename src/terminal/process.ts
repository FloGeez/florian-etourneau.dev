/* The Node of a terminal app, as far as tui needs it, inside a Web Worker: stdout goes to the page, which paints it
 * in a terminal, and the page's keys, pointer and size come back through stdin. Imported before the app, so that the
 * app finds `process` when it loads. The same idea as the examples of tui-sdk.dev. */

type Listener = (...args: never[]) => void

const post = (message: unknown) => (self as unknown as Worker).postMessage(message)
const decoder = new TextDecoder()
const encoder = new TextEncoder()
const resized = new Set<Listener>()
const keyed = new Set<(chunk: Uint8Array) => void>()
let columns = 80
let rows = 24

const stdout = {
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
    return stdout
  },
  off(event: string, listener: Listener) {
    resized.delete(listener)
    return stdout
  },
  removeListener(event: string, listener: Listener) {
    resized.delete(listener)
    return stdout
  },
}

const stdin = {
  isTTY: true,
  fd: 0,
  setRawMode: () => stdin,
  on(event: string, listener: (chunk: Uint8Array) => void) {
    if (event === "data") keyed.add(listener)
    return stdin
  },
  off(event: string, listener: (chunk: Uint8Array) => void) {
    keyed.delete(listener)
    return stdin
  },
  removeListener(event: string, listener: (chunk: Uint8Array) => void) {
    keyed.delete(listener)
    return stdin
  },
  resume: () => stdin,
  pause: () => stdin,
}

// signals, exit and crash handlers: a worker has none, so they are kept and never called
const noop = () => process
const process = {
  env: { TERM: "xterm-256color", COLORTERM: "truecolor" } as Record<string, string | undefined>,
  argv: [] as string[],
  pid: 1,
  platform: "linux",
  execPath: "",
  exitCode: undefined as number | undefined,
  stdout,
  stderr: stdout,
  stdin,
  cwd: () => "/",
  getuid: () => 0,
  kill: () => true,
  on: noop,
  off: noop,
  once: noop,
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
