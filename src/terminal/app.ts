/* The site's terminal: tabs as tmux shows them, a home tab as neofetch shows a machine (the starling in braille, a card,
 * the flock flying beside it), the projects to browse, the career, and a tab where the flock takes the whole room and
 * writes, or flees a falcon (falcon.ts). Behind the tabs, folders and files (contenu.ts): `cd` goes from one to the
 * other. A prompt under them, in a box, with a menu of the commands as one types, Tab to complete and ↑↓ for the
 * history; what a command prints shows above it. Everything answers the mouse too: the tabs, the chips, the projects,
 * the links, the folders. A status line at the bottom, as tmux keeps one. It runs in a Web Worker
 * (worker.ts), on the whole screen the site gives it from its header button or Ctrl K (ouvrir.ts). */
import { type Frame, Input, type Key, matchesShortcut, paint, type Rect, setCell, text, truncate, widthOf, wrap } from "tui"
import { answer, card, FOLDERS, type Ink, type Line, parcours, pathOf, PROJECTS, type Suggestion, suggestions, TABS, type Tab } from "./contenu.ts"
import { play, playing, steer, stop, tick, total } from "./falcon.ts"
import { type Logo, logo } from "./logo.ts"
import { animate, atCell, atDot, fly, form, land, landed, PX, setCount, shape, size, write, writing } from "./nuee.ts"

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
// From this many columns (a computer's screen), the home spreads out.
const WIDE = 120
// The most lines the menu shows: every command
const MENU = 20
const WELCOME: Line[] = [
  [["Un vrai terminal : tui (Vercel Labs) tourne dans un Web Worker, et le moteur de Ghostty, compilé en wasm, le peint dans ta page.", "muted"]],
  [["help", "accent"], [" pour les commandes, ", "pale"], ["ls", "accent"], [" pour les fichiers, ou clique un onglet.", "pale"]],
]
// The company names the site spells out.
const NAMES: Record<string, string> = { OBS: "Orange Business Services" }

// The window's glass: a cell on it keeps the terminal's default background, which lets the page show through, blurred
// (terminal.css). The night stays a colour of ink, on the lilac of a chosen tab.
const GLASS = "default"
const style = (fg: string, bg: string = GLASS, bold = false) => ({ fg, bg, bold })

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

// Where one is, as the window's title last heard it.
let titled = ""
let title = (_path: string) => {}

/** Told where one is, for the window's title, each time it changes. */
export function onTitle(handler: (path: string) => void) {
  title = handler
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
  // the welcome is for the first look; one goes elsewhere, it goes
  if (said === WELCOME && next !== tab) said = []
  if (tab === "flock" && next !== "flock") {
    stop()
    fly()
  }
  // the projects' flock draws the chosen one, the career's perches on its lines; elsewhere, it flies
  if ((tab === "projects" || tab === "career") && next !== tab) fly()
  // the flock's tab never opens empty: it greets, and says how to make it write
  if (next === "flock" && tab !== "flock" && !writing()) {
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
function flock(frame: Frame, rect: Rect, count?: number) {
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
  const wanted = count ?? asked ?? Math.max(80, Math.min(1100, Math.round(rect.columns * rect.rows * 0.35)))
  if (wanted !== size()) setCount(wanted)
  animate(frame, rect)
}

/** The tabs, on the top row; the close button at its right. */
function bar(frame: Frame, columns: number, narrow: boolean) {
  paint(frame, { x: 0, y: 0, columns, rows: 1 }, { bg: GLASS })
  // the tabs only: the window says who and where, and closes
  let x = 1
  TABS.forEach((name, i) => {
    const label = narrow ? ` ${name} ` : ` ${i + 1} ${name} `
    const look = name === tab ? style(NIGHT, PRIMARY, true) : style(MUTED)
    x = link(frame, x, 0, label, look, () => show(name)) + 1
  })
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
    if (char) setCell(frame.cells, left + (k % bird.columns), top + Math.floor(k / bird.columns), char, frame.styles.colors(bird.colors[k] as number, -1))
  }
  // the card: beside the bird, or under it on a phone
  const x = narrow ? left : left + bird.columns + (large ? 5 : 3)
  let y = narrow ? top + bird.rows + 1 : top + (large ? 1 : 0)
  text(frame, x, y, "florian", style(PRIMARY, GLASS, true))
  text(frame, x + 7, y, "@", style(MUTED))
  text(frame, x + 8, y, "etourneau", style(PRIMARY, GLASS, true))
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
    text(frame, body.x, y, on ? "▸ " : "  ", style(PRIMARY, on ? BAR : GLASS, true))
    link(frame, body.x + 2, y, truncate(project.title, 21), style(on ? TEXT : MUTED, on ? BAR : GLASS, on), () => {
      chosen = i
    })
  })
  // the project: beside the list behind a rule, or under it
  const x = narrow ? body.x : body.x + 27
  let y = narrow ? body.y + PROJECTS.length + 1 : body.y
  const width = body.x + body.columns - x
  if (narrow) text(frame, body.x, y++, "─".repeat(body.columns), style(LINE))
  const project = PROJECTS[chosen] as (typeof PROJECTS)[number]
  text(frame, x, y, project.title, style(TEXT, GLASS, true))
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

/** A pane, as lazygit draws them: a rounded border with its title in it, and a note in the bottom one. The pane that
 * has the keys is lit. Returns the room inside, one column of air on each side. */
function pane(frame: Frame, rect: Rect, title: string, lit: boolean, note = ""): Rect {
  const edge = style(lit ? "#7D4FC8" : LINE)
  const inner = rect.columns - 2
  const bottom = rect.y + rect.rows - 1
  text(frame, rect.x, rect.y, `╭${"─".repeat(inner)}╮`, edge)
  text(frame, rect.x + 2, rect.y, ` ${title} `, style(lit ? PRIMARY : MUTED, GLASS, true))
  for (let y = rect.y + 1; y < bottom; y++) {
    text(frame, rect.x, y, "│", edge)
    text(frame, rect.x + rect.columns - 1, y, "│", edge)
  }
  text(frame, rect.x, bottom, `╰${"─".repeat(inner)}╯`, edge)
  if (note) text(frame, rect.x + rect.columns - 3 - widthOf(note), bottom, ` ${note} `, style(PALE))
  return { x: rect.x + 2, y: rect.y + 1, columns: rect.columns - 4, rows: rect.rows - 2 }
}

/** The projects in panes: the list on the left, the chosen one's file on the right, its links under it. ↑↓ choose,
 * ⏎ opens the first link, a click chooses or opens. */
function projectPanes(frame: Frame, area: Rect) {
  const listWidth = Math.max(28, Math.min(40, Math.floor(area.columns * 0.28)))
  const list = pane(frame, { ...area, columns: listWidth }, "projects", true, `${chosen + 1} sur ${PROJECTS.length}`)
  PROJECTS.forEach((project, i) => {
    const y = list.y + 1 + i * 3
    if (y + 1 >= list.y + list.rows) return
    const on = i === chosen
    const bg = on ? BAR : GLASS
    if (on) {
      paint(frame, { x: list.x - 1, y, columns: list.columns + 2, rows: 2 }, { bg })
      text(frame, list.x - 1, y, "▌", style(PRIMARY, bg))
      text(frame, list.x - 1, y + 1, "▌", style(PRIMARY, bg))
    }
    text(frame, list.x + 1, y, `0${i + 1}`, style(on ? PRIMARY : PALE, bg, true))
    link(frame, list.x + 5, y, truncate(project.title, list.columns - 6), style(on ? TEXT : MUTED, bg, on), () => {
      chosen = i
    })
    text(frame, list.x + 5, y + 1, truncate(project.kind.split(" · ")[0] ?? "", list.columns - 6), style(PALE, bg))
  })
  // the file, and its links under it
  const project = PROJECTS[chosen]!
  const right = { x: area.x + listWidth + 1, y: area.y, columns: area.columns - listWidth - 1, rows: area.rows }
  const linksHeight = Math.max(1, project.links.length) + 2
  const file = FOLDERS.projects[chosen]!.name
  const preview = pane(frame, { ...right, rows: right.rows - linksHeight }, `~/projects/${file}`, false)
  // the flock draws the project beside the text, or under it: where the shape (720 × 640, in dots) comes out larger
  const fits = (columns: number, rows: number) => Math.min((columns * 2) / 720, (rows * 4) / 640)
  const beside = preview.columns >= 100 && fits(preview.columns - 58, preview.rows) > fits(preview.columns, preview.rows - 12)
  const measure = beside ? 54 : Math.min(preview.columns - 2, 88)
  let y = preview.y + 1
  text(frame, preview.x + 1, y, project.title, style(TEXT, GLASS, true))
  for (const line of wrap(project.kind, measure)) text(frame, preview.x + 1, ++y, line, style(VIOLET))
  y++
  for (const line of wrap(project.text, measure)) if (++y < preview.y + preview.rows) text(frame, preview.x + 1, y, line, style(MUTED))
  const sky = beside
    ? { x: preview.x + 58, y: preview.y, columns: preview.columns - 58, rows: preview.rows }
    : { x: preview.x, y: y + 2, columns: preview.columns, rows: preview.y + preview.rows - y - 2 }
  if (sky.rows >= 8) {
    flock(frame, sky)
    if (shape() !== project.shape) form(project.shape)
  }
  const links = pane(frame, { ...right, y: right.y + right.rows - linksHeight, rows: linksHeight }, "links", false, project.links.length ? "⏎ ouvre le premier" : "")
  if (!project.links.length) text(frame, links.x + 1, links.y, "un outil interne, sans lien public", style(PALE))
  project.links.forEach(({ label, url }, i) => {
    text(frame, links.x + 1, links.y + i, i === 0 ? "⏎" : "·", style(i === 0 ? ORANGE : PALE))
    link(frame, links.x + 3, links.y + i, label, style(ORANGE), () => open(url))
    text(frame, links.x + 16, links.y + i, truncate(url.replace(/^https:\/\//, ""), Math.max(0, links.columns - 17)), style(PALE))
  })
}

// A line of the career: its pieces of text, each in its colour ("bold" for the names).
type Pieces = [string, string][]
interface Entry {
  name: Pieces
  periode: string
  poste: Pieces
  /** How long it lasted, for the birds that perch on it. */
  years: number
}

/** The career as `tree` shows a folder: each company, its role, its missions under it, and the thread between. */
function careerEntries(): Entry[] {
  return parcours.flatMap((job, i) => {
    const missions = job.missions ?? []
    // the company that sent its missions lasted as long as they did, as on the site
    const years = job.annees ?? missions.reduce((sum, m) => sum + m.annees, 0)
    return [
      { name: [[i ? "○ " : "● ", i ? PALE : PRIMARY], [NAMES[job.boite] ?? job.boite, "bold"]], periode: job.periode, poste: [["│ ", LINE], [job.poste, MUTED]], years },
      ...missions.map((m, j): Entry => {
        const end = j === missions.length - 1
        return { name: [["│  " + (end ? "└ " : "├ "), LINE], [m.boite, "bold"]], periode: m.periode, poste: [["│  " + (end ? "  " : "│ "), LINE], [m.poste, MUTED]], years: m.annees }
      }),
      ...(i < parcours.length - 1 ? [{ name: [["│", LINE]], periode: "", poste: [], years: 0 } as Entry] : []),
    ]
  })
}

/** The career's tree in the middle of its room, airier when the room is tall, the periods in a column as a listing
 * has its dates. As on the site, the flock perches on each line, a bird for two months, two to a cell on its bottom
 * row of dots; the spare birds circle in the margin, or over the tree when there is none. */
function career(frame: Frame, body: Rect) {
  const entries = careerEntries()
  const birds = (years: number) => Math.round(years * 6)
  const width = (pieces: Pieces) => pieces.reduce((w, [words]) => w + widthOf(words), 0)
  const names = Math.max(...entries.map((e) => width(e.name))) + 4
  const periods = names + Math.max(...entries.map((e) => widthOf(e.periode))) + 3
  const block = Math.min(body.columns, Math.max(...entries.map((e) => Math.max(periods + Math.ceil(birds(e.years) / 2), width(e.poste)))))
  // a row between the entries when the room has it, on top of the role under each
  const lines = entries.reduce((n, e) => n + (e.poste.length ? 2 : 1), 0)
  const air = body.rows >= lines + entries.length + 2
  const height = lines + (air ? entries.filter((e) => e.poste.length).length - 1 : 0) + 2
  const x0 = body.x + Math.max(0, Math.floor((body.columns - block) / 2))
  const top = body.y + Math.max(0, Math.floor((body.rows - height) / 2.4))
  // the text is drawn after the flock, so that a bird flying by never hides a letter
  const later: (() => void)[] = []
  const put = (x: number, y: number, words: string, look: ReturnType<typeof style>) => {
    if (y < body.y + body.rows) later.push(() => text(frame, x, y, truncate(words, x0 + block - x), look))
  }
  const pieces = (row: Pieces, y: number) =>
    row.reduce((x, [words, colour]) => (put(x, y, words, colour === "bold" ? style(TEXT, GLASS, true) : style(colour)), x + widthOf(words)), x0)
  const places: [number, number][] = []
  let y = top
  entries.forEach((e, k) => {
    pieces(e.name, y)
    put(x0 + names, y, e.periode, style(VIOLET))
    const room = 2 * Math.max(0, block - periods)
    for (let i = 0; i < Math.min(room, birds(e.years)); i++) places.push(atDot((x0 + periods - body.x) * 2 + i, (y - body.y) * 4 + 3))
    y++
    if (!e.poste.length) return
    pieces(e.poste, y++)
    // the air: the tree's thread goes on through it
    if (air && entries[k + 1]?.poste.length) put(x0, y++, e.poste[0]![0].replace(/[^│ ]/g, " ").trimEnd(), style(LINE))
  })
  const key = "⡀ un oiseau posé, deux mois"
  put(Math.max(x0, Math.min(x0 + periods, x0 + block - widthOf(key))), y + 1, key, style(PALE))
  const margin = body.x + body.columns - (x0 + block)
  const beside = margin >= 16
  const [sx, sy] = beside ? atCell(x0 + block + margin / 2 - body.x, top - body.y + 3) : atCell(x0 + block / 2 - body.x, Math.max(2, top - body.y - 2))
  const spare = { x: sx, y: sy, rx: (beside ? margin * 0.5 : block * 0.6) * PX, ry: (beside ? 12 : 6) * PX }
  flock(frame, body, places.length + 40)
  const where = `${body.columns}×${body.rows} ${x0},${top}`
  if (landed() !== where) land(where, places, spare)
  for (const draw of later) draw()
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
  text(frame, 4 + widthOf(path), y, "❯", style(PRIMARY, GLASS, true))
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
/** What was said, a row a line: a line of one piece wraps, a line of several (a listing, a table) is cut at the edge. */
function saidRows(columns: number): Line[] {
  const width = columns - 4
  return said.flatMap((line) =>
    line.length === 1 ? wrap(line[0]![0], width).map((part): Line => [[part, line[0]![1]]]) : line.length ? [line] : [[]],
  )
}

function printed(frame: Frame, top: number, columns: number) {
  const width = columns - 4
  const rows = saidRows(columns)
  if (!rows.length) return
  const room = Math.max(2, top - 4)
  const shown = rows.length > room ? [...rows.slice(0, room - 1), [[`… ${rows.length - room + 1} lignes de plus`, "pale"]] as Line] : rows
  const y0 = top - shown.length
  if (shown.length > 2) {
    paint(frame, { x: 0, y: y0 - 1, columns, rows: shown.length + 1 }, { bg: GLASS })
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
        link(frame, x + lead, y0 + i, label, style(fg, GLASS, bold), act)
      } else text(frame, x, y0 + i, shownPiece, style(fg, GLASS, bold))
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
  paint(frame, { x: 0, y, columns, rows: 1 }, { bg: GLASS })
  let x = 1
  for (const name of narrow ? ["projects", "career", "flock", "help"] : ["projects", "career", "flock", "about", "contact", "help"]) {
    x = link(frame, x, y, ` ${name} `, style(MUTED), () => run(name)) + 1
  }
  if (narrow) return
  const now = new Date()
  const time = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`
  const right = ` ${size()} étourneaux · ${frame.fps} fps │ ${time} `
  const at = columns - widthOf(right) - 1
  if (at > x + 2) text(frame, at, y, right, style(MUTED))
}

export function view(frame: Frame) {
  const { columns, rows } = frame.rect
  const narrow = columns < NARROW
  zones = []
  if (pathOf(tab) !== titled) title((titled = pathOf(tab)))
  paint(frame, frame.rect, { bg: GLASS })
  bar(frame, columns, narrow)
  const wide = columns >= WIDE
  // under the bar and over the said lines, the box and the status line
  const body = { x: 2, y: 2, columns: Math.max(1, columns - 4), rows: Math.max(1, rows - 9) }
  // the projects in panes on a computer, from a row under the tabs to over the printed lines, as wide as the prompt's
  // box; what was said takes two rows; past that, its rows and its rule come out of the panes, as long as they keep twenty
  const spoken = saidRows(columns).length
  const area = { x: 1, y: 2, columns: columns - 2, rows: spoken > 2 ? Math.max(Math.min(body.rows, 20), body.rows - spoken + 2) : body.rows }
  if (tab === "home") home(frame, body, narrow, wide)
  else if (tab === "projects") narrow ? projects(frame, body, narrow) : projectPanes(frame, area)
  else if (tab === "career") career(frame, narrow ? body : { ...body, x: body.x + 2, columns: body.columns - 4 })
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
