/* Words in the brand's type, as places for the flock: Bricolage Grotesque 800 (etourneau/tokens, font.heading), laid out
 * glyph by glyph, filled on the braille dot grid, then sampled as @flogeez/murmuration samples its shapes: the outline
 * tight, for legibility, and the inside sparse, for the matter, with as many places as there are birds.
 * Pure JavaScript, no canvas: it runs the same under Node and in a Web Worker. */
import { parse } from "opentype.js/dist/opentype.mjs"

export interface Mask {
  width: number
  height: number
  data: Uint8Array
}

/** Lines of an outline, flattened: x0, y0, x1, y1, one after the other. */
export function edgesOf(commands: { type: string; x?: number; y?: number; x1?: number; y1?: number; x2?: number; y2?: number }[]) {
  const edges: number[] = []
  let sx = 0
  let sy = 0
  let px = 0
  let py = 0
  const to = (x: number, y: number) => {
    edges.push(px, py, x, y)
    px = x
    py = y
  }
  for (const c of commands) {
    if (c.type === "M") {
      sx = px = c.x as number
      sy = py = c.y as number
    } else if (c.type === "L") to(c.x as number, c.y as number)
    else if (c.type === "Q") {
      const [x0, y0] = [px, py]
      for (let i = 1; i <= 8; i++) {
        const t = i / 8
        const u = 1 - t
        to(u * u * x0 + 2 * u * t * (c.x1 as number) + t * t * (c.x as number), u * u * y0 + 2 * u * t * (c.y1 as number) + t * t * (c.y as number))
      }
    } else if (c.type === "C") {
      const [x0, y0] = [px, py]
      for (let i = 1; i <= 10; i++) {
        const t = i / 10
        const u = 1 - t
        const a = u * u * u
        const b = 3 * u * u * t
        const d = 3 * u * t * t
        const e = t * t * t
        to(
          a * x0 + b * (c.x1 as number) + d * (c.x2 as number) + e * (c.x as number),
          a * y0 + b * (c.y1 as number) + d * (c.y2 as number) + e * (c.y as number),
        )
      }
    } else if (c.type === "Z") to(sx, sy)
  }
  return edges
}

/** An outline filled on a `width` × `height` dot grid whose corner is at (`left`, `top`): a dot is in when its middle
 * is inside the outline (non-zero winding). */
export function fill(edges: number[], left: number, top: number, width: number, height: number): Mask {
  const data = new Uint8Array(width * height)
  const crossings: [number, number][] = []
  for (let row = 0; row < height; row++) {
    const y = top + row + 0.5
    crossings.length = 0
    for (let i = 0; i < edges.length; i += 4) {
      const [x0, y0, x1, y1] = [edges[i], edges[i + 1], edges[i + 2], edges[i + 3]] as number[]
      if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) crossings.push([x0 + ((y - y0) / (y1 - y0)) * (x1 - x0), y1 > y0 ? 1 : -1])
    }
    crossings.sort((a, b) => a[0] - b[0])
    let winding = 0
    for (let i = 0; i < crossings.length - 1; i++) {
      winding += (crossings[i] as [number, number])[1]
      if (!winding) continue
      const from = Math.max(0, Math.ceil((crossings[i] as [number, number])[0] - left - 0.5))
      const to = Math.min(width - 1, Math.floor((crossings[i + 1] as [number, number])[0] - left - 0.5))
      for (let col = from; col <= to; col++) data[row * width + col] = 1
    }
  }
  return { width, height, data }
}

export function createLettering(bytes: Uint8Array) {
  const font = parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))
  const unit = 1 / font.unitsPerEm

  /** The outline of `text` at `size` dots to the em, glyph by glyph with the font's kerning (opentype.js's shaping
   * stops on this font's ccmp table), and its bounds. */
  function outline(text: string, size: number) {
    const edges: number[] = []
    let x = 0
    let previous: ReturnType<typeof font.charToGlyph> | null = null
    for (const char of text) {
      const glyph = font.charToGlyph(char)
      if (previous) x += font.getKerningValue(previous, glyph) * unit * size
      edges.push(...edgesOf(glyph.getPath(x, 0, size).commands))
      x += (glyph.advanceWidth ?? 0) * unit * size
      previous = glyph
    }
    let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity]
    for (let i = 0; i < edges.length; i += 2) {
      left = Math.min(left, edges[i] as number)
      right = Math.max(right, edges[i] as number)
      top = Math.min(top, edges[i + 1] as number)
      bottom = Math.max(bottom, edges[i + 1] as number)
    }
    return { edges, left, top, width: right - left, height: bottom - top }
  }

  /** `text` filled on the dot grid, as large as fits in `width` × `height` dots. */
  function mask(text: string, width: number, height: number): Mask {
    const probe = outline(text, 100)
    const size = 100 * Math.min(width / probe.width, height / probe.height)
    const { edges, left, top, width: w, height: h } = outline(text, size)
    return fill(edges, left, top, Math.ceil(w) + 1, Math.ceil(h) + 1)
  }

  return { mask }
}

/** Places on a mask, in dots, about `count` of them: the outline tight (no two closer than a spacing), then the inside
 * on a triangular grid twice as loose. The spacing is searched so that there are no more places than birds. */
export function placesOf({ width, height, data }: Mask, count: number): [number, number][] {
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height && data[y * width + x] === 1
  const fill = (spacing: number) => {
    const points: [number, number][] = []
    const cells = new Map<number, [number, number][]>()
    const near = (x: number, y: number, r: number) => {
      const cx = Math.floor(x / spacing)
      const cy = Math.floor(y / spacing)
      const n = Math.ceil(r / spacing)
      for (let i = -n; i <= n; i++) {
        for (let j = -n; j <= n; j++) {
          for (const [qx, qy] of cells.get((cx + i) * 4099 + cy + j) ?? []) if ((qx - x) ** 2 + (qy - y) ** 2 < r * r) return true
        }
      }
      return false
    }
    const add = (x: number, y: number) => {
      const k = Math.floor(x / spacing) * 4099 + Math.floor(y / spacing)
      const l = cells.get(k)
      if (l) l.push([x, y])
      else cells.set(k, [[x, y]])
      points.push([x, y])
    }
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (!inside(x, y) || (inside(x + 1, y) && inside(x - 1, y) && inside(x, y + 1) && inside(x, y - 1))) continue
        if (!near(x, y, spacing)) add(x, y)
      }
    }
    const loose = spacing * 2.1
    const dy = loose * 0.866
    for (let y = loose / 2, r = 0; y < height; y += dy, r++) {
      for (let x = (r % 2 ? loose / 2 : 0) + loose / 4; x < width; x += loose) {
        const [ix, iy] = [Math.round(x), Math.round(y)]
        if (inside(ix, iy) && !near(ix, iy, spacing * 1.1)) add(ix, iy)
      }
    }
    return points
  }
  // a spacing under a dot gives no more places: each dot is one
  let [low, high] = [1, 32]
  let best = fill(high)
  if (fill(low).length <= count) return fill(low)
  for (let i = 0; i < 10; i++) {
    const spacing = (low + high) / 2
    const points = fill(spacing)
    if (points.length > count) low = spacing
    else {
      high = spacing
      best = points
    }
  }
  return best
}
