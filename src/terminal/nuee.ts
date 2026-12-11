/* The murmuration: etourneau/terminal's flock (@flogeez/murmuration in braille, in the dark theme's purples), drawn with
 * tui on the window's glass. It flies in whatever rect the app gives it, writes words in the brand's type, landing bird
 * by bird, and draws the brand's shapes. For the game (falcon.ts), it follows a lead point, and a falcon scatters it and
 * takes the birds it touches. */
import { type Frame, type Rect, setCell } from "tui"
import { createFlock } from "etourneau/terminal"
import type { shapes } from "etourneau/murmuration"

export { atCell, atDot, PX } from "etourneau/terminal"
export type Shape = keyof typeof shapes

const flock = createFlock()
export const {
  useFont, setCount, write, form, land, landed, shape, fly, calm, writing, world, centre, lead, hunt, size,
} = flock as {
  /** The brand's type, Bricolage Grotesque 800, as the bytes of its font file. */
  useFont(bytes: Uint8Array): void
  setCount(n: number): void
  write(text: string): void
  form(name: Shape): void
  land(key: string, places: [number, number][], spare: { x: number; y: number; rx: number; ry: number }): void
  landed(): string | null
  shape(): Shape | null
  fly(): void
  /** For those who asked their system for less motion: the flock at a bit more than a third of its speed. */
  calm(): void
  writing(): boolean
  world(): readonly [number, number]
  centre(): [number, number]
  lead(point: [number, number] | null): void
  hunt(at: [number, number] | null): number
  size(): number
}

/** One frame of the flock in `rect`: it steps, then draws there. The pointer pushes it when it is inside, unless `shy`
 * is false (in the game, the pointer leads). */
export function animate(frame: Frame, rect: Rect, shy = true) {
  const p = frame.pointer
  const inside = shy && p.x >= rect.x && p.y >= rect.y && p.x < rect.x + rect.columns && p.y < rect.y + rect.rows
  flock.step({ time: frame.time, delta: frame.delta, columns: rect.columns, rows: rect.rows, pointer: inside ? [p.x - rect.x, p.y - rect.y] : null })
  // on the window's glass (-1: no background of its own)
  flock.draw((column: number, row: number, char: number, colour: number) => setCell(frame.cells, rect.x + column, rect.y + row, char, frame.styles.colors(colour, -1)))
}
