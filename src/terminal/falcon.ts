/* The falcon, a game in the flock's tab (`play`, or ./falcon in ~/flock). A peregrine circles high, marks the heart of
 * the flock, then dives. The birds burst away when it is close, but late, as the real ones do: it is the player who
 * leads the flock out of its way, with the arrows or the pointer. Forty seconds; what is left of the flock is the
 * score, and the flock writes it. */
import { type Frame, type Key, matchesShortcut, type Rect, text, widthOf } from "tui"
import { animate, centre, fly, hunt, lead, PX, setCount, size, world, write } from "./nuee.ts"

const BIRDS = 400
const LENGTH = 40_000
const ORANGE = "#DC8F6C"
const MUTED = "#B5AFBE"
const PALE = "#6F6879"
const NIGHT = "#0D0912"
// How high the falcon circles, in pixels from the top of the frame.
const HIGH = 16

type Phase = "circle" | "aim" | "dive" | "climb"
interface Game {
  /** When it started (ms), and when the phase ends. */
  start: number
  until: number
  phase: Phase
  /** The falcon, its speed, and where it aims. */
  x: number
  y: number
  vx: number
  vy: number
  target: [number, number]
  /** The point the flock follows. */
  lx: number
  ly: number
  over: boolean
}

let game: Game | null = null
let best = 0
let pointer = { x: -1, y: -1 }

export const playing = () => game !== null

/** A new game: the flock lets go of its word, and the falcon takes its first dive in two seconds. */
export function play() {
  fly()
  setCount(BIRDS)
  const [vw, vh] = world()
  game = { start: -1, until: 0, phase: "circle", x: vw / 2, y: HIGH, vx: 0, vy: 0, target: [vw / 2, vh / 2], lx: vw / 2, ly: vh * 0.6, over: false }
}

/** The game stops at once, without a score: one left its tab. */
export function stop() {
  game = null
  lead(null)
  hunt(null)
}

/** The arrows lead the flock; Échap ends the game. Returns whether the key was the game's. */
export function steer(key: Key) {
  if (!game) return false
  if (matchesShortcut(key, "escape")) {
    game.over = true
    return true
  }
  const [vw, vh] = world()
  const step = Math.max(24, vw * 0.05)
  const moves: [string, number, number][] = [
    ["left", -step, 0],
    ["right", step, 0],
    ["up", 0, -step],
    ["down", 0, step],
  ]
  for (const [name, dx, dy] of moves) {
    if (!matchesShortcut(key, name)) continue
    game.lx = Math.max(40, Math.min(vw - 40, game.lx + dx))
    game.ly = Math.max(40, Math.min(vh - 40, game.ly + dy))
    return true
  }
  return false
}

/** One frame of the game in `rect`. Returns, once it is over, what to say of it. */
export function tick(frame: Frame, rect: Rect): { saved: number; best: boolean } | null {
  const g = game
  if (!g) return null
  const now = frame.time
  if (g.start < 0) {
    g.start = now
    g.until = now + 2000
  }
  const [vw, vh] = world()
  const dt = frame.delta ? Math.min(3, frame.delta / (1000 / 60)) : 1
  // the pointer leads, once it moves in the frame
  const p = frame.pointer
  if ((p.x !== pointer.x || p.y !== pointer.y) && p.x >= rect.x && p.y >= rect.y && p.x < rect.x + rect.columns && p.y < rect.y + rect.rows) {
    g.lx = ((p.x - rect.x) * 2 + 1) * PX
    g.ly = ((p.y - rect.y) * 4 + 2) * PX
  }
  pointer = { x: p.x, y: p.y }
  // the longer it lasts, the faster and the more often the falcon dives
  const progress = Math.min(1, (now - g.start) / LENGTH)
  const t = now / 1000
  if (g.phase === "circle") {
    g.x = vw / 2 + Math.cos(t * 0.6) * vw * 0.38
    g.y = HIGH + Math.sin(t * 1.3) * 6
    if (now > g.until) {
      g.phase = "aim"
      g.until = now + 650 - progress * 250
    }
  } else if (g.phase === "aim") {
    // it marks the heart of the flock; the player sees the mark, and has a moment to move away
    g.target = centre()
    if (now > g.until) {
      g.phase = "dive"
      const d = Math.hypot(g.target[0] - g.x, g.target[1] - g.y) || 1
      g.vx = ((g.target[0] - g.x) / d) * 3
      g.vy = ((g.target[1] - g.y) / d) * 3
    }
  } else if (g.phase === "dive") {
    const speed = Math.hypot(g.vx, g.vy)
    const top = 9 + progress * 6
    const next = Math.min(top, speed + 0.45 * dt)
    g.vx = (g.vx / speed) * next
    g.vy = (g.vy / speed) * next
    g.x += g.vx * dt
    g.y += g.vy * dt
    // past its mark, or out of the frame, it climbs back
    const past = (g.x - g.target[0]) * g.vx + (g.y - g.target[1]) * g.vy > 90 * next
    if (past || g.x < 0 || g.x > vw || g.y > vh) g.phase = "climb"
  } else {
    g.y -= 5 * dt
    g.x += (vw / 2 - g.x) * 0.01 * dt
    if (g.y <= HIGH) {
      g.phase = "circle"
      g.until = now + 2200 - progress * 1300 + Math.random() * 600
    }
  }
  lead([g.lx, g.ly])
  hunt(g.phase === "dive" ? [g.x, g.y] : null)
  animate(frame, rect, false)
  // the falcon, its mark, and the score at the top of the frame
  const cell = (x: number, y: number) => [rect.x + Math.floor(x / PX / 2), rect.y + Math.floor(y / PX / 4)] as const
  const bold = { fg: ORANGE, bg: NIGHT, bold: true }
  if (g.phase === "aim" && Math.floor(now / 120) % 2 === 0) {
    const [cx, cy] = cell(g.target[0], g.target[1])
    text(frame, cx, cy, "×", bold)
  }
  const [fx, fy] = cell(g.x, g.y)
  const look = g.phase === "dive" ? "\\▼/" : "─v─"
  if (fy >= rect.y && fy < rect.y + rect.rows) text(frame, Math.max(rect.x, fx - 1), fy, look, bold)
  const left = Math.max(0, Math.ceil((LENGTH - (now - g.start)) / 1000))
  const score = `faucon   0:${String(left).padStart(2, "0")}   ${size()}/${BIRDS}`
  text(frame, rect.x + rect.columns - widthOf(score), rect.y, score, { fg: MUTED, bg: NIGHT })
  text(frame, rect.x, rect.y, "←↑↓→ ou la souris : guide la nuée · échap arrête", { fg: PALE, bg: NIGHT })
  if (!g.over && now - g.start < LENGTH && size() > 0) return null
  // over: the flock writes what is left of it
  game = null
  lead(null)
  hunt(null)
  const saved = size()
  const record = best > 0 && saved > best
  best = Math.max(best, saved)
  write(String(saved))
  return { saved, best: record }
}

export const total = BIRDS
