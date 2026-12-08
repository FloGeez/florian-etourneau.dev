/* The murmuration: @flogeez/murmuration in braille (the same rules, the same constants, in the same pixels): free flight,
 * landing on places, the stagger of a take-off, the birds that shy away from the pointer. Each bird is a braille dot,
 * two across and four down in each cell, in the purples of the dark theme on its night. It flies in whatever rect the
 * app gives it, and writes words in the brand's type (lettering.ts), landing bird by bird. For the game (falcon.ts), it
 * follows a lead point, and a falcon scatters it and takes the birds it touches. */
import { type Frame, type Rect, setCell } from "tui"
import { shapes } from "etourneau/murmuration"
import { createLettering, placesOf } from "./lettering.ts"

// The flock's purples, sparse to dense (etourneau/tokens, dark theme), on the window's glass (-1: no background of its
// own). A cell takes 0xrrggbb.
const SHADES = [0x7d4fc8, 0x9571da, 0xae92ea, 0xc8b3fa, 0xdfd3ff]
// A bird's shade is how crowded its neighbourhood is (birds within 40 px): the heart of the flock shines, its edge
// fades into the night, and the folds of the flock show as it turns. A bird on its place shines the most.
const CROWDED = 22

// The flock lives in pixels, as on the site: a braille dot stands for PX pixels (a 9 × 18 px cell has 4.5 px dots).
export const PX = 5
/** In the flock's pixels, from the corner of the rect it flies in: the middle of a dot, and the corner of a cell. */
export const atDot = (x: number, y: number): [number, number] => [(x + 0.5) * PX, (y + 0.5) * PX]
export const atCell = (column: number, row: number): [number, number] => [column * 2 * PX, row * 4 * PX]
// Flock speeds, 1 being the site's original setting at 60 frames/s: the free flight (0.8 on the site, so as not to
// draw the eye during the read; here it is the show), and the birds on their way to a place, as on the site.
const SPEED_FREE = 1.1
const SPEED_PERCH = 2
// With reduced motion asked for, the whole flock flies slower: it still flies, and still writes, gently.
let pace = 1
// The share of the birds that writes; the others circle above the word, as the site's spare birds circle their zone.
const WRITERS = 0.82
const BRAILLE = 0x2800
// The dot of each pixel of a braille cell, by row then column.
const DOTS = [0x01, 0x08, 0x02, 0x10, 0x04, 0x20, 0x40, 0x80]

interface Bird {
  x: number
  y: number
  vx: number
  vy: number
  /** Birds within 40 px, at the last step. */
  n: number
  /** Which of the two attraction points it leans to, from 0 to 1: what stretches the flock into a ribbon. */
  lean: number
  /** Its phase, so that startled birds don't circle in step. */
  ph: number
  /** Its place, in pixels, or null when it flies freely. */
  t: [number, number] | null
  perched: boolean
  /** Until when (ms) it stays on its old place before taking off, and that place. */
  wait: number
  ot: [number, number] | null
  /** Startled by the pointer: until when (ms) it circles above its place. */
  fright: number
  /** It has no place and circles above the word. */
  orb: boolean
}

const birds: Bird[] = []
// The world's size in pixels, and the cells it is drawn in.
let vw = 0
let vh = 0
let columns = 0
let rows = 0
// Per cell: its dots, and the most crowded bird in it.
let dots = new Uint8Array(0)
let crowd = new Uint8Array(0)
const grid = new Map<number, Bird[]>()
// The clock of the last frame, in ms.
let clock = 0
// The word written, the next one, and the zone where the spare birds circle.
let lettering: ReturnType<typeof createLettering> | null = null
let word: string | null = null
// The shape the flock draws, as the site's flock draws each project (etourneau/murmuration's shapes), or null.
let figure: Shape | null = null
export type Shape = keyof typeof shapes
// The places the app gave the flock to perch on, by the key it gave them, or null.
let perch: string | null = null
let zone: { x: number; y: number; rx: number; ry: number } | null = null
// The game: the point the flock follows instead of its wandering one, and the falcon, with the birds it took.
let leader: [number, number] | null = null
let hawk: [number, number] | null = null
let taken = 0

/** The brand's type, Bricolage Grotesque 800, as the bytes of its font file. */
export function useFont(bytes: Uint8Array) {
  lettering = createLettering(bytes)
  // the shapes that write (the editor's keys) take the brand's type too, when the worker can load it
  if (typeof FontFace !== "undefined" && "fonts" in self)
    new FontFace("Bricolage Grotesque", bytes.slice().buffer, { weight: "800" })
      .load()
      .then((face) => {
        ;(self as unknown as { fonts: FontFaceSet }).fonts.add(face)
        if (figure) form(figure)
      })
      .catch(() => {})
}

const bird = (): Bird => ({
  x: vw * (0.2 + Math.random() * 0.6),
  y: vh * (0.2 + Math.random() * 0.5),
  vx: Math.random() - 0.5,
  vy: Math.random() - 0.5,
  n: 0,
  lean: Math.random(),
  ph: Math.random() * 6.283,
  t: null,
  perched: false,
  wait: 0,
  ot: null,
  fright: 0,
  orb: false,
})

/** The flock flies in `c` × `r` cells; when they change, the birds keep their place in the frame. */
function resize(c: number, r: number) {
  const w = c * 2 * PX
  const h = Math.max(1, r) * 4 * PX
  for (const b of birds) {
    // born before the flock had a frame: scattered in the middle of it
    b.x = vw ? (b.x * w) / vw : w * (0.2 + Math.random() * 0.6)
    b.y = vh ? (b.y * h) / vh : h * (0.2 + Math.random() * 0.5)
  }
  ;[vw, vh, columns, rows] = [w, h, c, r]
  dots = new Uint8Array(c * r)
  crowd = new Uint8Array(c * r)
  if (word) write(word)
  else if (figure) form(figure)
}

/** As many birds as `n`, from 20 to 20,000. */
export function setCount(n: number) {
  const count = Math.max(20, Math.min(20000, Math.round(n)))
  while (birds.length < count) birds.push(bird())
  birds.length = count
  if (word) write(word)
  else if (figure) form(figure)
}

function takeOff(b: Bird) {
  b.wait = 0
  b.orb = false
  b.fright = 0
  if (b.perched) {
    b.vy -= 2 + Math.random() * 1.5
    b.vx += (Math.random() - 0.5) * 2
  }
  b.perched = false
  b.t = null
}

/** The flock re-forms: the birds on a place leave it one after the other, from left to right, within half a second;
 * then each one flies to its new place, or freely. As perch does on the site. */
function regroup(places: [number, number][]) {
  const before = birds.map((b) => (b.perched && b.t ? b.t : null))
  birds.forEach(takeOff)
  // more places than birds: keep places spread over the whole word, not only its left part
  const spread = places.length > birds.length ? Array.from({ length: birds.length }, (_, j) => places[Math.floor((j * places.length) / birds.length)] as [number, number]) : [...places]
  const targets = spread.sort((a, c) => a[0] - c[0])
  const n = Math.min(targets.length, birds.length)
  const order = birds.map((_, k) => k).sort((a, c) => (birds[a] as Bird).x - (birds[c] as Bird).x)
  const stride = order.length / Math.max(1, n)
  const taken = new Set<number>()
  for (let j = 0; j < n; j++) {
    const k = order[Math.floor(j * stride)] as number
    ;(birds[k] as Bird).t = targets[j] as [number, number]
    taken.add(k)
  }
  if (n) birds.forEach((b, k) => (b.orb = !taken.has(k)))
  const waiting = birds.map((_, k) => k).filter((k) => before[k]).sort((a, c) => (before[a] as [number, number])[0] - (before[c] as [number, number])[0])
  waiting.forEach((k, r) => {
    const b = birds[k] as Bird
    b.ot = before[k] as [number, number]
    b.wait = clock + (r / waiting.length) * 500 + Math.random() * 140
    b.perched = true
    b.vx = b.vy = 0
  })
}

/** Lands the flock on `text`, as large as fits in the middle of the frame; the spare birds circle above it. */
export function write(text: string) {
  if (!lettering) return
  word = text
  figure = null
  perch = null
  const dw = vw / PX
  const dh = vh / PX
  // a word is wide and short: in a wide frame, the height is what limits it, so it may take nearly half of it
  const mask = lettering.mask(text, dw * 0.86, dh * 0.46)
  const places = placesOf(mask, Math.round(birds.length * WRITERS))
  // the word a little under the middle, so that the zone above it has room
  const ox = (dw - mask.width) / 2
  const oy = dh * 0.6 - mask.height / 2
  zone = { x: vw / 2, y: (oy - mask.height * 0.55) * PX, rx: mask.width * PX * 0.36, ry: Math.max(24, mask.height * PX * 0.22) }
  regroup(places.map(([x, y]) => atDot(ox + x, oy + y)))
}

/** Lands the flock on a shape of the site, as large as fits, a little low; the spare birds circle above it. The
 * shape draws on a canvas: without one (not in a worker), the flock flies on. */
export function form(name: Shape) {
  const draw = shapes[name] as (g: OffscreenCanvasRenderingContext2D) => void
  if (!draw || typeof OffscreenCanvas === "undefined" || !vw) return
  word = null
  figure = name
  perch = null
  const dw = Math.floor(vw / PX)
  const dh = Math.floor(vh / PX)
  // the shapes' frame is 720 × 640; a dot is a pixel of it, scaled
  const k = Math.min((dw * 0.9) / 720, (dh * 0.84) / 640)
  const width = Math.max(1, Math.round(720 * k))
  const height = Math.max(1, Math.round(640 * k))
  const g = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true })
  if (!g) return
  g.scale(k, k)
  g.fillStyle = g.strokeStyle = "#000"
  draw(g)
  const pixels = g.getImageData(0, 0, width, height).data
  const data = new Uint8Array(width * height)
  for (let i = 0; i < data.length; i++) data[i] = (pixels[i * 4 + 3] as number) > 128 ? 1 : 0
  const places = placesOf({ width, height, data }, Math.round(birds.length * WRITERS))
  const ox = (dw - width) / 2
  const oy = (dh - height) * 0.75
  zone = { x: vw / 2, y: Math.max(12, oy * PX * 0.5), rx: width * PX * 0.3, ry: Math.max(12, oy * PX * 0.4) }
  regroup(places.map(([x, y]) => atDot(ox + x, oy + y)))
}

/** Perches the flock on `places`, in pixels, as the site's flock perches on the lines of the career; the spare birds
 * circle in `spare`. `key` says which places they are: the app gives them again when its key changes. */
export function land(key: string, places: [number, number][], spare: { x: number; y: number; rx: number; ry: number }) {
  word = null
  figure = null
  perch = key
  zone = spare
  regroup(places)
}

/** The key of the places the flock perches on, if it does. */
export const landed = () => perch

/** The shape the flock holds, if it holds one. */
export const shape = () => figure

/** The birds leave their places and fly freely. */
export function fly() {
  word = null
  figure = null
  perch = null
  zone = null
  regroup([])
}

/** One step of the flock, as on the site: dt is the elapsed time in frames at 60 Hz, now the time in seconds. */
function step(dt: number, now: number, mx: number | null, my: number | null) {
  const ms = clock
  // the attraction point wanders around the middle, like the zone the site's flock circles; a second one turns
  // around it, now close, now far, and each bird leans somewhere between the two: the flock gathers into a ball,
  // then pulls out into a ribbon that folds over itself
  // led, the flock gathers around its leader, in a ball that barely stretches, and is pulled harder
  const ax = leader ? leader[0] : vw / 2 + Math.cos(now * 0.33) * vw * 0.18 + Math.cos(now * 0.87) * vw * 0.05
  const ay = leader ? leader[1] : vh / 2 + Math.sin(now * 0.51) * vh * 0.12 + Math.sin(now * 1.13) * vh * 0.04
  const pull = leader ? 0.0016 : 0.0006
  const reach = leader ? 0.12 : 0.5 + 0.5 * Math.sin(now * 0.19)
  const bx = Math.cos(now * 0.41) * vw * 0.34 * reach
  const by = Math.sin(now * 0.29) * vh * 0.3 * reach
  // neighbourhood of the free birds: a 40 px grid
  grid.clear()
  for (const o of birds) {
    if (o.perched || o.t) continue
    const c = Math.floor(o.x / 40) * 100003 + Math.floor(o.y / 40)
    const l = grid.get(c)
    if (l) l.push(o)
    else grid.set(c, [o])
  }
  for (const b of birds) {
    if (b.perched) {
      if (b.wait) {
        if (ms < b.wait) {
          ;[b.x, b.y] = b.ot as [number, number]
          continue
        }
        b.wait = 0
        b.perched = false
        b.vy = -(1.5 + Math.random() * 2)
        b.vx = (Math.random() - 0.5) * 2
      } else {
        b.n = CROWDED
        // shy: a perched bird flies off when the pointer comes close, circles above its place, then lands again
        if (!(b.t && mx != null && my != null && Math.hypot(b.x - mx, b.y - my) < 56)) continue
        b.perched = false
        const a = Math.atan2(b.y - my, b.x - mx)
        b.vx = Math.cos(a) * 2.5 + (Math.random() - 0.5)
        b.vy = -2.5 - Math.random() * 1.5
        b.fright = ms + 900 + Math.random() * 500
      }
    }
    const k = dt * pace * (b.t && !b.fright ? SPEED_PERCH : SPEED_FREE)
    let fx = 0
    let fy = 0
    const tx = b.t ? b.t[0] : 0
    const ty = b.t ? b.t[1] : 0
    if (b.fright && b.t && (ms < b.fright || (mx != null && my != null && Math.hypot(tx - mx, ty - my) < 90))) {
      if (ms >= b.fright) b.fright = ms + 300
      const px = tx + Math.cos(now * 1.6 + b.ph) * 36
      const py = ty - 64 + Math.sin(now * 2.1 + b.ph) * 18
      fx = (px - b.x) * 0.006 - b.vx * 0.04
      fy = (py - b.y) * 0.006 - b.vy * 0.04
      b.n = CROWDED * 0.5
    } else if (b.t) {
      b.fright = 0
      const dx = tx - b.x
      const dy = ty - b.y
      const d = Math.hypot(dx, dy)
      if (d < 1.2) {
        b.perched = true
        ;[b.x, b.y] = b.t
        b.vx = b.vy = 0
        continue
      }
      const sp = Math.min(d > 300 ? 12 : 5.5, d * 0.08)
      // on the way, the flock swirls a little before landing
      const swirl = Math.min(0.75, Math.max(0, (d - 50) / 380))
      const ca = Math.cos(swirl)
      const sa = Math.sin(swirl)
      const ux = dx / d
      const uy = dy / d
      fx = (ux * ca - uy * sa) * sp - b.vx
      fy = (ux * sa + uy * ca) * sp - b.vy
      const lim = d > 300 ? 1.2 : 0.45
      const f = Math.hypot(fx, fy)
      if (f > lim) {
        fx = (fx / f) * lim
        fy = (fy / f) * lim
      }
      b.n = CROWDED * 0.6
    } else {
      let sx = 0
      let sy = 0
      let axx = 0
      let ayy = 0
      let cx = 0
      let cy = 0
      let n = 0
      const gx = Math.floor(b.x / 40)
      const gy = Math.floor(b.y / 40)
      for (let i = -1; i <= 1; i++) {
        for (let j = -1; j <= 1; j++) {
          const l = grid.get((gx + i) * 100003 + gy + j)
          if (!l) continue
          for (const o of l) {
            if (o === b) continue
            const dx = o.x - b.x
            const dy = o.y - b.y
            const d2 = dx * dx + dy * dy
            if (d2 < 1600) {
              n++
              axx += o.vx
              ayy += o.vy
              cx += o.x
              cy += o.y
              if (d2 < 420) {
                const d = Math.sqrt(d2) || 1
                sx -= (dx / d) * (1 - d / 20.5)
                sy -= (dy / d) * (1 - d / 20.5)
              }
            }
          }
        }
      }
      b.n = n
      if (n) {
        fx += (axx / n - b.vx) * 0.05 + (cx / n - b.x) * 0.0007
        fy += (ayy / n - b.vy) * 0.05 + (cy / n - b.y) * 0.0007
      }
      if (b.orb && zone) {
        // an attraction point wandering in the zone above the word, and the swarm's rules do the rest
        const px = zone.x + Math.cos(now * 0.33) * zone.rx * 0.7 + Math.cos(now * 0.87) * zone.rx * 0.2
        const py = zone.y + Math.sin(now * 0.51) * zone.ry * 0.7 + Math.sin(now * 1.13) * zone.ry * 0.2
        const far = Math.hypot((b.x - zone.x) / zone.rx, (b.y - zone.y) / zone.ry) > 1.8
        const pull = far ? 0.004 : 0.0011
        fx += sx * 0.35 + (px - b.x) * pull
        fy += sy * 0.35 + (py - b.y) * pull
      } else {
        fx += sx * 0.35 + (ax + bx * (b.lean * 2 - 1) - b.x) * pull
        fy += sy * 0.35 + (ay + by * (b.lean * 2 - 1) - b.y) * pull
      }
      // soft walls: a bird nearing an edge is turned back inside, so the flock is never cut by the frame
      const M = 48
      if (b.x < M) fx += (M - b.x) * 0.01
      else if (b.x > vw - M) fx -= (b.x - vw + M) * 0.01
      if (b.y < M) fy += (M - b.y) * 0.01
      else if (b.y > vh - M) fy -= (b.y - vh + M) * 0.01
    }
    // the pointer pushes away the birds without a place, and the startled ones
    if (mx != null && my != null && (!b.t || b.fright)) {
      const dx = b.x - mx
      const dy = b.y - my
      const d2 = dx * dx + dy * dy
      if (d2 < 7000) {
        const d = Math.sqrt(d2) || 1
        const f = (1 - d / 84) * 1.4
        fx += (dx / d) * f
        fy += (dy / d) * f
      }
    }
    // the falcon: the birds near it burst away, late, as the real ones do; the one it touches is taken
    if (hawk && !b.t) {
      const dx = b.x - hawk[0]
      const dy = b.y - hawk[1]
      const d = Math.hypot(dx, dy) || 1
      if (d < 12) {
        b.x = Number.NaN
        taken++
        continue
      }
      if (d < 64) {
        const f = (1 - d / 64) * 2.4
        fx += (dx / d) * f
        fy += (dy / d) * f
      }
    }
    b.vx += fx * k
    b.vy += fy * k
    const v = Math.hypot(b.vx, b.vy)
    const far = b.orb && zone && Math.hypot((b.x - zone.x) / zone.rx, (b.y - zone.y) / zone.ry) > 1.8
    const vmax = b.fright ? 3.2 : b.t ? 12 : far ? 9 : 3.2
    const vmin = b.t && !b.fright ? 0 : 1.3
    if (v > vmax) {
      b.vx = (b.vx / v) * vmax
      b.vy = (b.vy / v) * vmax
    } else if (v < vmin && v > 0) {
      b.vx = (b.vx / v) * vmin
      b.vy = (b.vy / v) * vmin
    }
    b.x += b.vx * k
    b.y += b.vy * k
  }
  if (taken) for (let i = birds.length - 1; i >= 0; i--) if (Number.isNaN(birds[i]!.x)) birds.splice(i, 1)
}

/** Each bird is one braille dot; each cell is drawn in the shade of its most crowded bird, from the rect's corner. */
function draw(frame: Frame, rect: Rect) {
  dots.fill(0)
  crowd.fill(0)
  const dw = columns * 2
  const dh = rows * 4
  for (const b of birds) {
    const x = Math.floor(b.x / PX)
    const y = Math.floor(b.y / PX)
    if (x < 0 || y < 0 || x >= dw || y >= dh) continue
    const at = (y >> 2) * columns + (x >> 1)
    dots[at] |= DOTS[((y & 3) << 1) | (x & 1)] as number
    if (b.n > (crowd[at] as number)) crowd[at] = Math.min(255, b.n)
  }
  const styles = SHADES.map((shade) => frame.styles.colors(shade, -1))
  for (let at = 0; at < dots.length; at++) {
    const d = dots[at] as number
    if (!d) continue
    const shade = Math.min(SHADES.length - 1, Math.floor(((crowd[at] as number) / CROWDED) * SHADES.length))
    setCell(frame.cells, rect.x + (at % columns), rect.y + Math.floor(at / columns), BRAILLE + d, styles[shade])
  }
}

/** For those who asked their system for less motion: the flock at a bit more than a third of its speed. */
export function calm() {
  pace = 0.4
}

/** Whether the flock holds a word. */
export const writing = () => word !== null

/** The world the flock flies in, in pixels, and the middle of the flock. */
export const world = () => [vw, vh] as const
export function centre(): [number, number] {
  let x = 0
  let y = 0
  for (const b of birds) {
    x += b.x
    y += b.y
  }
  return birds.length ? [x / birds.length, y / birds.length] : [vw / 2, vh / 2]
}

/** The point the flock follows, in pixels, or null to let it wander. */
export function lead(point: [number, number] | null) {
  leader = point
}

/** Where the falcon is, in pixels, or null when it is away; returns the birds it took since the last call. */
export function hunt(at: [number, number] | null) {
  hawk = at
  const n = taken
  taken = 0
  return n
}

/** How many birds fly. */
export const size = () => birds.length

/** One frame of the flock in `rect`: it steps, then draws there. The pointer pushes it when it is inside, unless `shy`
 * is false (in the game, the pointer leads). */
export function animate(frame: Frame, rect: Rect, shy = true) {
  clock = frame.time
  if (rect.columns !== columns || rect.rows !== rows) resize(rect.columns, rect.rows)
  const p = frame.pointer
  const inside = shy && p.x >= rect.x && p.y >= rect.y && p.x < rect.x + rect.columns && p.y < rect.y + rect.rows
  const mx = inside ? ((p.x - rect.x) * 2 + 1) * PX : null
  const my = inside ? ((p.y - rect.y) * 4 + 2) * PX : null
  const dt = frame.delta ? Math.min(3, frame.delta / (1000 / 60)) : 1
  step(dt, frame.time / 1000, mx, my)
  draw(frame, rect)
}
