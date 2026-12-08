/* The brand's starling, perched (etourneau/starling), in braille: the logo of the site's header, filled on the dot grid
 * with the same scanline as the words (lettering.ts), each cell in the colour of the part most of its dots belong to.
 * The plumage is the dark theme's (etourneau/tokens), and the eye is left out, a dot of night. */
import { PERCHED, wing } from "etourneau/starling"
import { edgesOf, fill } from "./lettering.ts"

// The header's frame around the bird, in the starling's own units.
const VIEW = { x: 40, y: 24, width: 140, height: 176 }
// The dark theme's plumage: body, folded wing, belly and beak.
const BODY = 0xae92ea
const WING = 0x5b2a9e
const BELLY = 0xf7f4ef
const BEAK = 0xf7f4ef
const BRAILLE = 0x2800
const DOTS = [0x01, 0x08, 0x02, 0x10, 0x04, 0x20, 0x40, 0x80]

type Command = { type: string; x?: number; y?: number; x1?: number; y1?: number; x2?: number; y2?: number }

/** The starling's paths are absolute M, L, C and Z only. */
function commandsOf(d: string): Command[] {
  const tokens = d.match(/[MLCZ]|-?\d*\.?\d+/g) ?? []
  const commands: Command[] = []
  let i = 0
  const n = () => Number(tokens[i++])
  while (i < tokens.length) {
    const type = tokens[i++] as string
    if (type === "M" || type === "L") commands.push({ type, x: n(), y: n() })
    else if (type === "C") commands.push({ type, x1: n(), y1: n(), x2: n(), y2: n(), x: n(), y: n() })
    else commands.push({ type: "Z" })
  }
  return commands
}

/** A circle as a closed path. */
const circle = ({ cx, cy, r }: { cx: number; cy: number; r: number }) =>
  Array.from({ length: 16 }, (_, k) => `${k ? "L" : "M"}${cx + r * Math.cos((k * Math.PI) / 8)} ${cy + r * Math.sin((k * Math.PI) / 8)}`).join(" ") + " Z"

export interface Logo {
  columns: number
  rows: number
  /** Per cell, by row: its braille character, or 0 for none, and its colour. */
  chars: number[]
  colors: number[]
}

/** The starling `rows` cells high. */
export function logo(rows: number): Logo {
  const scale = (rows * 4) / VIEW.height
  const width = Math.ceil(VIEW.width * scale / 2) * 2
  const height = rows * 4
  const layer = (d: string) => {
    const edges = edgesOf(commandsOf(d)).map((v, k) => (k % 2 ? (v - VIEW.y) * scale : (v - VIEW.x) * scale))
    return fill(edges, 0, 0, width, height).data
  }
  const body = layer(PERCHED.BODY)
  const belly = layer(PERCHED.BELLY)
  const folded = layer(wing(0))
  const beak = layer(PERCHED.BEAK)
  const eye = layer(circle(PERCHED.EYE))
  // the colour of each dot: the beak, then inside the body its wing, its belly, or itself
  const colour = (k: number) =>
    eye[k] ? 0 : beak[k] ? BEAK : !body[k] ? 0 : folded[k] ? WING : belly[k] ? BELLY : BODY
  const columns = width / 2
  const chars: number[] = []
  const colors: number[] = []
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      let bits = 0
      const votes = new Map<number, number>()
      for (let y = 0; y < 4; y++) {
        for (let x = 0; x < 2; x++) {
          const c = colour((row * 4 + y) * width + column * 2 + x)
          if (!c) continue
          bits |= DOTS[y * 2 + x] as number
          votes.set(c, (votes.get(c) ?? 0) + 1)
        }
      }
      chars.push(bits ? BRAILLE + bits : 0)
      colors.push([...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0)
    }
  }
  return { columns, rows, chars, colors }
}
