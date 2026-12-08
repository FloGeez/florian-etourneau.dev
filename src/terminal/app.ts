/* The site's terminal: tabs as tmux shows them, a home tab as neofetch shows a machine (the starling in braille, a card,
 * the flock flying beside it), the projects to browse, the career, and a tab where the flock takes the whole room and
 * writes, or flees a falcon (falcon.ts). Behind the tabs, folders and files (contenu.ts): `cd` goes from one to the
 * other. A prompt under them, in a box, with a menu of the commands as one types, Tab to complete and ↑↓ for the
 * history; what a command prints shows above it. Everything answers the mouse too: the tabs, the chips, the projects,
 * the links, the folders. A status line at the bottom, as tmux keeps one. It runs in a Web Worker
 * (worker.ts), on the whole screen the site gives it from its header button or Ctrl K (ouvrir.ts). */
import { type Frame, Input, type Key, matchesShortcut, paint, type Rect, setCell, text, truncate, widthOf, wrap } from "tui"
import { answer, card, type Ink, type Line, parcours, pathOf, PROJECTS, type Suggestion, suggestions, TABS, type Tab } from "./contenu.ts"
import { play, playing, steer, stop, tick, total } from "./falcon.ts"
import { type Logo, logo } from "./logo.ts"
import { animate, fly, setCount, size, write, writing } from "./nuee.ts"

export { calm, useFont } from "./nuee.ts"

// The brand, dark theme (etourneau/tokens). A style takes a colour as "#rrggbb" (a number there is a palette index).
const NIGHT = "#0D0912"
const BAR = "#160F1F"
const LINE = "#2A2036"
const TEXT = "#F2EEF7"
const MUTED = "#B5AFBE"
const PALE = "#6F6879"
const PRIMARY = "#C8B3FA"
const VIOLET = "#AE92EA"
const ORANGE = "#DC8F6C"
// The palette under the card, as neofetch shows the terminal's colours: the flock's purples, then the accent.
const SWATCHES = ["#7D4FC8", "#9571DA", "#AE92EA", "#C8B3FA", "#DFD3FF", "#DC8F6C"]
// Under this many columns (a phone), the views stack instead of sitting side by side.
const NARROW = 72
// From this many columns (a computer's screen), the home spreads out and the text tabs keep a reading width.
const WIDE = 120
const MEASURE = 100
// The most lines the menu shows: every command
const MENU = 20
const WELCOME: Line[] = [
  [["Un vrai terminal : tui (Vercel Labs) tourne dans un Web Worker, et le moteur de Ghostty, compilé en wasm, le peint dans ta page.", "muted"]],
  [["help", "accent"], [" pour les commandes, ", "pale"], ["ls", "accent"], [" pour les fichiers, ou clique un onglet.", "pale"]],
]
// The company names the site spells out.
const NAMES: Record<string, string> = { OBS: "Orange Business Services" }

const style = (fg: string, bg = NIGHT, bold = false) => ({ fg, bg, bold })

// What the app shows: the tab, the chosen project, what is typed and what was said, the history.
let tab: Tab = "home"
let chosen = 0
let typed = ""
let said: Line[] = WELCOME
const history: string[] = []
let back = -1
// The menu over the prompt: what it offers for what is typed, the one chosen, and whether Échap closed it.
let offered: Suggestion[] = []
let pick = 0
let moved = false
let hushed = false
// Tab on an empty prompt opens the menu with every command
let listing = false
// The number of birds asked for with `flock <n>`; otherwise it follows the room the flock has.
let asked: number | null = null
let input: { setValue: (value: string) => void } | null = null
// What a click does, where it was drawn this frame.
let zones: { x: number; y: number; width: number; act: () => void }[] = []
const logos = new Map<number, Logo>()
let open = (_url: string) => {}
// Whether the pointer is on something to click, as the page last heard it: it shows a hand there.
let hand = false
let point = (_hand: boolean) => {}

/** Where links go: the page opens them, the worker can't. */
export function onOpen(handler: (url: string) => void) {
  open = handler
}

/** Told when the pointer comes onto something to click, and when it leaves it. */
export function onPoint(handler: (hand: boolean) => void) {
  point = handler
}

/** Under the pointer: a link is underlined, the rest lights up, a chip on the bar a shade lighter. */
const lit = (look: ReturnType<typeof style>) =>
  look.fg === ORANGE ? { ...look, underline: true } : look.bg === PRIMARY ? look : { ...look, fg: TEXT, bg: look.bg === BAR ? LINE : look.bg }

/** Text that does something when clicked, lit while the pointer is on it. Returns the column after it. */
function link(frame: Frame, x: number, y: number, label: string, look: ReturnType<typeof style>, act: () => void) {
  const width = widthOf(label)
  const { x: px, y: py } = frame.pointer
  text(frame, x, y, label, py === y && px >= x && px < x + width ? lit(look) : look)
  zones.push({ x, y, width, act })
  return x + width
}

function show(next: Tab) {
  if (tab === "flock" && next !== "flock") {
    stop()
    fly()
  }
  // the flock's tab never opens empty: it greets, and says how to make it write
  else if (next === "flock" && tab !== "flock" && !writing()) {
    write("bonjour")
    said = [[["Fais-leur écrire ce que tu veux : write <mot>. Et fly pour les faire repartir, ou ./falcon pour jouer.", "muted"]]]
  }
  tab = next
}

function run(line: string) {
  const a = answer(line, tab, size())
  if (!a) return
  const trimmed = line.trim()
  if (history[0] !== trimmed) history.unshift(trimmed)
  if (a.exit) process.exit(0)
  said = []
  if (a.count) asked = a.count
  if (a.project != null) chosen = a.project
  if (a.tab) show(a.tab)
  if (a.lines) said = a.lines
  if (a.word) write(a.word)
  else if (a.fly) fly()
  if (a.play) {
    play()
    said = [[["Un faucon pèlerin chasse la nuée. Guide-la loin de lui, à la souris ou aux flèches : 40 secondes.", "text"]]]
  }
  if (a.url) open(a.url)
}

/** The flock in `rect`, as many birds as the room asks for, or as `flock <n>` said; or the game, while it lasts. */
function flock(frame: Frame, rect: Rect) {
  if (rect.columns < 8 || rect.rows < 3) return
  if (playing()) {
    const end = tick(frame, rect)
    if (end) {
      said = [
        [[`${end.saved}`, "accent"], [` étourneaux sur ${total} sauvés du faucon.`, "text"], [end.best && end.saved ? "  Ton record." : "", "program"]],
        [["play pour rejouer, fly pour les libérer.", "pale"]],
      ]
    }
    return
  }
  const wanted = asked ?? Math.max(80, Math.min(1100, Math.round(rect.columns * rect.rows * 0.35)))
  if (wanted !== size()) setCount(wanted)
  animate(frame, rect)
}

/** The tabs, on the top row; the close button at its right. */
function bar(frame: Frame, columns: number, narrow: boolean) {
  paint(frame, { x: 0, y: 0, columns, rows: 1 }, { bg: BAR })
  let x = 1
  if (!narrow) {
    text(frame, x, 0, "florian", style(PRIMARY, BAR, true))
    text(frame, x + 7, 0, "@", style(MUTED, BAR))
    text(frame, x + 8, 0, "etourneau", style(PRIMARY, BAR, true))
    x += 19
  }
  TABS.forEach((name, i) => {
    const label = narrow ? ` ${name} ` : ` ${i + 1} ${name} `
    const look = name === tab ? style(NIGHT, PRIMARY, true) : style(MUTED, BAR)
    x = link(frame, x, 0, label, look, () => show(name)) + 1
  })
  if (!narrow) text(frame, columns - 11, 0, "échap", style(PALE, BAR))
  link(frame, columns - 4, 0, " ✕ ", style(MUTED, BAR), () => process.exit(0))
}

function home(frame: Frame, body: Rect, narrow: boolean, wide: boolean) {
  // on a whole screen, a bigger bird, and the bird and its card a little above the middle, as a title page
  const large = wide && body.rows >= 24
  const rows = narrow ? 9 : large ? 15 : 11
  const left = large ? body.x + 4 : body.x
  const top = large ? body.y + Math.floor((body.rows - rows) / 2.4) : body.y
  const bird = logos.get(rows) ?? logos.set(rows, logo(rows)).get(rows)!
  for (let k = 0; k < bird.chars.length; k++) {
    const char = bird.chars[k] as number
    if (char) setCell(frame.cells, left + (k % bird.columns), top + Math.floor(k / bird.columns), char, frame.styles.colors(bird.colors[k] as number, 0x0d0912))
  }
  // the card: beside the bird, or under it on a phone
  const x = narrow ? left : left + bird.columns + (large ? 5 : 3)
  let y = narrow ? top + bird.rows + 1 : top + (large ? 1 : 0)
  text(frame, x, y, "florian", style(PRIMARY, NIGHT, true))
  text(frame, x + 7, y, "@", style(MUTED))
  text(frame, x + 8, y, "etourneau", style(PRIMARY, NIGHT, true))
  text(frame, x, ++y, "─".repeat(17), style(LINE))
  let right = x + 17
  for (const [key, value, note] of card(size())) {
    y++
    text(frame, x, y, key, style(VIOLET))
    const look = key === "contact" ? style(ORANGE) : style(TEXT)
    const clickable = key === "contact" || key === "projects" || key === "terminal"
    const command = key === "terminal" ? "about" : key
    let end = clickable ? link(frame, x + 10, y, value, look, () => run(command)) : x + 10 + widthOf(value)
    if (!clickable) text(frame, x + 10, y, value, look)
    if (note) {
      text(frame, end + 1, y, note, style(PALE))
      end += 1 + widthOf(note)
    }
    right = Math.max(right, end)
  }
  y += 2
  SWATCHES.forEach((colour, i) => text(frame, x + i * 3, y, "   ", { bg: colour }))
  // the flock: to the right of the card when there is room for it, otherwise in the room left under it
  const bottom = body.y + body.rows
  const gap = large ? 8 : 4
  const beside = body.x + body.columns - right - gap
  if (!narrow && beside >= 20) flock(frame, { x: right + gap, y: body.y, columns: beside, rows: body.rows })
  else flock(frame, { x: body.x, y: y + 2, columns: body.columns, rows: bottom - y - 2 })
}

function projects(frame: Frame, body: Rect, narrow: boolean) {
  PROJECTS.forEach((project, i) => {
    const y = body.y + i
    const on = i === chosen
    if (on) paint(frame, { x: body.x, y, columns: narrow ? body.columns : 24, rows: 1 }, { bg: BAR })
    text(frame, body.x, y, on ? "▸ " : "  ", style(PRIMARY, on ? BAR : NIGHT, true))
    link(frame, body.x + 2, y, truncate(project.title, 21), style(on ? TEXT : MUTED, on ? BAR : NIGHT, on), () => {
      chosen = i
    })
  })
  // the project: beside the list behind a rule, or under it
  const x = narrow ? body.x : body.x + 27
  let y = narrow ? body.y + PROJECTS.length + 1 : body.y
  const width = body.x + body.columns - x
  if (narrow) text(frame, body.x, y++, "─".repeat(body.columns), style(LINE))
  const project = PROJECTS[chosen] as (typeof PROJECTS)[number]
  text(frame, x, y, project.title, style(TEXT, NIGHT, true))
  for (const line of wrap(project.kind, width)) text(frame, x, ++y, line, style(VIOLET))
  y++
  for (const line of wrap(project.text, width)) text(frame, x, ++y, line, style(MUTED))
  y += 2
  if (!project.links.length) text(frame, x, y, "un outil interne, sans lien public", style(PALE))
  let at = x
  project.links.forEach(({ label, url }, i) => {
    if (i === 0) at = link(frame, at, y, `⏎ ${label}`, style(ORANGE), () => open(url))
    else {
      text(frame, at, y, "  ·  ", style(PALE))
      at = link(frame, at + 5, y, label, style(ORANGE), () => open(url))
    }
  })
  // the rule between the list and the project, as tall as what it separates
  if (!narrow) for (let row = body.y; row <= Math.min(y, body.y + body.rows - 1); row++) text(frame, x - 2, row, "│", style(LINE))
}

function career(frame: Frame, body: Rect) {
  const lines: [string, string][][] = []
  const width = body.columns
  parcours.forEach((job, i) => {
    const last = i === parcours.length - 1
    lines.push([[i ? "○ " : "● ", i ? PALE : PRIMARY], [NAMES[job.boite] ?? job.boite, "bold"], ["  " + job.periode, VIOLET]])
    lines.push([["│ ", LINE], [job.poste, MUTED]])
    job.missions?.forEach((mission, j) => {
      const end = j === (job.missions?.length ?? 0) - 1
      lines.push([["│  " + (end ? "└ " : "├ "), LINE], [mission.boite, "bold"], ["  " + mission.periode, VIOLET]])
      lines.push([["│  " + (end ? "  " : "│ "), LINE], [mission.poste, MUTED]])
    })
    if (!last) lines.push([["│", LINE]])
  })
  lines.slice(0, body.rows).forEach((parts, row) => {
    let x = body.x
    for (const [words, colour] of parts) {
      const room = body.x + width - x
      if (room <= 0) break
      const shown = truncate(words, room)
      text(frame, x, body.y + row, shown, colour === "bold" ? style(TEXT, NIGHT, true) : style(colour))
      x += widthOf(shown)
    }
  })
}

/** Puts `value` in the prompt, as if it had been typed. */
function fill(value: string) {
  input?.setValue(value)
  typed = value
}

/** The prompt, in a box over the status line; the said line above it, the menu over all when one types. */
function prompt(frame: Frame, columns: number, rows: number, narrow: boolean) {
  const top = rows - 4
  const y = top + 1
  // what was printed, just above the box; the menu takes its place while it is open
  offered = hushed || !(typed.trim() || listing) ? [] : suggestions(typed, tab)
  if (!offered.length) printed(frame, top, columns)
  // the box: violet while one types, as a field that has the focus
  const edge = style(typed ? "#5B2A9E" : LINE)
  const inner = columns - 4
  text(frame, 1, top, `╭${"─".repeat(inner)}╮`, edge)
  text(frame, 1, y, "│", edge)
  text(frame, columns - 2, y, "│", edge)
  text(frame, 1, top + 2, `╰${"─".repeat(inner)}╯`, edge)
  // where one is, as a shell shows its folder
  const path = pathOf(tab)
  text(frame, 3, y, path, style(VIOLET))
  text(frame, 4 + widthOf(path), y, "❯", style(PRIMARY, NIGHT, true))
  const x = 6 + widthOf(path)
  // the keys, on the right of the box, while there is room for them
  const keys = offered.length ? "↑↓ choisir · tab compléter · ⏎ lancer" : `tab commandes · ↑↓ ${tab === "projects" ? "projets" : "historique"}`
  const room = columns - 4 - x
  const showKeys = !narrow && room - widthOf(keys) - 2 > widthOf(typed) + 24
  if (showKeys) text(frame, columns - 4 - widthOf(keys), y, keys, style(PALE))
  Input.Root(
    frame,
    {
      id: "commande",
      label: "Commande",
      value: typed,
      placeholder: "tape une commande, ou Tab",
      autoFocus: true,
      // out of Tab's order: Tab completes the command
      tabIndex: -1,
      onValueChange: (value) => {
        // a digit on an empty prompt shows its tab
        if (!typed && /^[1-4]$/.test(value)) return show(TABS[Number(value) - 1] as Tab)
        typed = value
        back = -1
        pick = 0
        moved = false
        hushed = false
        listing = false
      },
      onSubmit: (value) => {
        // Enter takes the menu's choice when one moved to it, or when what is typed can't run as it is (a command half
        // typed, or one waiting for its word); a choice that wants a word waits for it
        const choice = offered[pick]
        if (choice && (moved || !value.trim() || unknown(value) || /^\S+\s+$/.test(value))) {
          if (choice.value.endsWith(" ")) return fill(choice.value)
          value = choice.value
        }
        typed = ""
        listing = false
        // Enter on the projects with nothing typed opens the chosen one
        if (!value.trim() && tab === "projects") {
          const first = PROJECTS[chosen]?.links[0]
          if (first) open(first.url)
        } else run(value)
      },
      style: style(TEXT),
      theme: { muted: style(PALE) },
    },
    (root) => {
      input = root.api
      Input.Field(root, { x, y, columns: Math.max(1, (showKeys ? columns - 6 - widthOf(keys) : columns - 3) - x), rows: 1 })
    },
  )
  offered = hushed || !(typed.trim() || listing) ? [] : suggestions(typed, tab)
  if (pick >= offered.length) pick = 0
  // the rest of the chosen command, in grey after the cursor
  const ghost = offered[pick]?.value
  if (ghost && bare(ghost).startsWith(bare(typed))) text(frame, x + widthOf(typed), y, ghost.slice(typed.length), style(PALE))
  if (offered.length) menu(frame, x - 1, top, columns)
  status(frame, columns, rows - 1, narrow)
}

/** Without capitals or accents: `neo` is the start of `neofetch`, `nue` of `nuée`. */
const bare = (value: string) => value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "")

/** Whether the first word typed is no command: Enter then takes the menu's. */
const unknown = (value: string) => (answer(value, tab, size())?.lines?.[0]?.[0]?.[0] ?? "").startsWith("Je ne connais pas")

// The colour of each ink, and whether it is bold.
const INKS: Record<Ink, [string, boolean]> = {
  text: [TEXT, false],
  bold: [TEXT, true],
  muted: [MUTED, false],
  pale: [PALE, false],
  folder: [VIOLET, true],
  program: [ORANGE, true],
  link: [ORANGE, false],
  accent: [VIOLET, false],
}

/** What a piece of printed text does when clicked: a folder is gone into, a program runs, a link opens. */
function action(piece: string, ink: Ink): (() => void) | null {
  const name = piece.trim()
  if (ink === "folder") return () => run(`cd ${name}`)
  if (ink === "program") return name.endsWith("*") ? () => run(`./${name.slice(0, -1)}`) : null
  if (ink === "link") return () => open(name.includes("@") ? `mailto:${name}` : name.startsWith("http") ? name : `https://${name}`)
  return null
}

/** What the last command printed, above the box: a line or two as is; more, over the view, under a rule. */
function printed(frame: Frame, top: number, columns: number) {
  const width = columns - 4
  // a line of one piece wraps; a line of several (a listing, a table) is cut at the edge
  const rows: Line[] = said.flatMap((line) =>
    line.length === 1 ? wrap(line[0]![0], width).map((part): Line => [[part, line[0]![1]]]) : line.length ? [line] : [[]],
  )
  if (!rows.length) return
  const room = Math.max(2, top - 4)
  const shown = rows.length > room ? [...rows.slice(0, room - 1), [[`… ${rows.length - room + 1} lignes de plus`, "pale"]] as Line] : rows
  const y0 = top - shown.length
  if (shown.length > 2) {
    paint(frame, { x: 0, y: y0 - 1, columns, rows: shown.length + 1 }, { bg: NIGHT })
    text(frame, 2, y0 - 1, "─".repeat(width), style(LINE))
  }
  shown.forEach((line, i) => {
    let x = 2
    for (const [piece, ink] of line) {
      const room = 2 + width - x
      if (room <= 0) break
      const shownPiece = truncate(piece, room)
      const [fg, bold] = INKS[ink]
      const act = action(shownPiece, ink)
      if (act && shownPiece.trim()) {
        const lead = shownPiece.length - shownPiece.trimStart().length
        const label = shownPiece.trim()
        link(frame, x + lead, y0 + i, label, style(fg, NIGHT, bold), act)
      } else text(frame, x, y0 + i, shownPiece, style(fg, NIGHT, bold))
      x += widthOf(shownPiece)
    }
  })
}

/** The menu of what one can type, over the box, from its column `x` up to its row `bottom`. */
function menu(frame: Frame, x: number, bottom: number, columns: number) {
  const shown = offered.slice(0, MENU)
  const names = Math.max(...shown.map((s) => widthOf(s.name + (s.usage ? ` ${s.usage}` : ""))))
  const width = Math.min(columns - x - 2, names + 4 + Math.max(...shown.map((s) => widthOf(s.about))) + 2)
  shown.forEach((suggestion, i) => {
    const y = bottom - shown.length + i
    const on = i === pick
    const bg = on ? LINE : BAR
    paint(frame, { x, y, columns: width, rows: 1 }, { bg })
    text(frame, x, y, on ? "▸" : " ", style(PRIMARY, bg, true))
    const end = link(frame, x + 2, y, suggestion.name, style(on ? TEXT : MUTED, bg, on), () => {
      // a command that wants a word waits for it in the prompt; the others run
      if (suggestion.value.endsWith(" ")) return fill(suggestion.value)
      fill("")
      run(suggestion.value)
    })
    if (suggestion.usage) text(frame, end + 1, y, suggestion.usage, style(VIOLET, bg))
    text(frame, x + 2 + names + 3, y, truncate(suggestion.about, Math.max(0, width - names - 6)), style(PALE, bg))
  })
}

/** The bottom row, as tmux keeps one: the commands one would try first on the left, the flock and the time on the right. */
function status(frame: Frame, columns: number, y: number, narrow: boolean) {
  paint(frame, { x: 0, y, columns, rows: 1 }, { bg: BAR })
  let x = 1
  for (const name of narrow ? ["projects", "career", "flock", "help"] : ["projects", "career", "flock", "about", "contact", "help"]) {
    x = link(frame, x, y, ` ${name} `, style(MUTED, BAR), () => run(name)) + 1
  }
  if (narrow) return
  const now = new Date()
  const time = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`
  const right = ` ${size()} étourneaux · ${frame.fps} fps │ ${time} `
  const at = columns - widthOf(right) - 1
  if (at > x + 2) text(frame, at, y, right, style(MUTED, BAR))
}

export function view(frame: Frame) {
  const { columns, rows } = frame.rect
  const narrow = columns < NARROW
  zones = []
  paint(frame, frame.rect, { bg: NIGHT })
  bar(frame, columns, narrow)
  const wide = columns >= WIDE
  // under the bar and over the said lines, the box and the status line
  const body = { x: 2, y: 2, columns: Math.max(1, columns - 4), rows: Math.max(1, rows - 9) }
  // the text tabs keep a reading width, in the middle of a wide screen,
  const measure = Math.min(body.columns, MEASURE)
  // and, short as they are, sit a little higher than the middle
  const lift = Math.max(1, Math.floor((body.rows - 14) / 3))
  const page = wide ? { x: body.x + Math.floor((body.columns - measure) / 2), y: body.y + lift, columns: measure, rows: body.rows - lift } : body
  if (tab === "home") home(frame, body, narrow, wide)
  else if (tab === "projects") projects(frame, page, narrow)
  else if (tab === "career") career(frame, page)
  else flock(frame, body)
  prompt(frame, columns, rows, narrow)
  const { x, y } = frame.pointer
  const over = zones.some((z) => z.y === y && x >= z.x && x < z.x + z.width)
  if (over !== hand) point((hand = over))
}

export function keys(key: Key) {
  // in the game, the arrows lead the flock, and Échap ends the game
  if (playing() && tab === "flock" && !offered.length && steer(key)) return true
  // Échap closes the menu first, then the terminal
  if (matchesShortcut(key, "escape")) {
    if (!offered.length) process.exit(0)
    hushed = true
    listing = false
    return true
  }
  if (key.mouse) {
    const { action, button, x, y } = key.mouse
    if (action !== "press" || button !== "left") return false
    const zone = zones.find((z) => z.y === y && x >= z.x && x < z.x + z.width)
    zone?.act()
    return Boolean(zone)
  }
  if (matchesShortcut(key, "tab")) {
    const choice = offered[pick]
    if (!typed && !listing) {
      listing = true
      hushed = false
      pick = 0
    } else if (choice) {
      fill(choice.value)
      pick = 0
      moved = false
    }
    return true
  }
  const up = matchesShortcut(key, "up")
  if (up || matchesShortcut(key, "down")) {
    const shown = Math.min(offered.length, MENU)
    // the menu opens upward: ↑ goes away from the prompt
    if (shown) {
      pick = (pick + (up ? shown - 1 : 1)) % shown
      moved = true
    }
    else if (tab === "projects") chosen = (chosen + (up ? PROJECTS.length - 1 : 1)) % PROJECTS.length
    else {
      const next = Math.max(-1, Math.min(history.length - 1, back + (up ? 1 : -1)))
      input?.setValue(next < 0 ? "" : (history[next] as string))
      back = next
    }
    return true
  }
  return false
}
