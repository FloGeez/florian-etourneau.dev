/* What the terminal says, from the site's own words: the card of the home tab, the projects, the files, the commands.
 * The career, the e-mail and the home's words come from the site's data (data/parcours.ts, data/profil.ts). Plain
 * data and small functions, to be rewritten freely. */

import { experience, NOMS, parcours } from "../data/parcours.ts"
import { ACCROCHE, EMAIL, INTRO, SURTITRE } from "../data/profil.ts"
import type { Shape } from "./nuee.ts"

export { NOMS, parcours }

/** Without capitals or accents: `neo` is the start of `neofetch`, `nue` of `nuée`. */
export const bare = (text: string) => text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "")

// Where the terminal runs: in the site's page (a Web Worker, painted by Ghostty in wasm), or in a real one (npx
// florian-etourneau, under Node).
const IN_PAGE = typeof (globalThis as { WorkerGlobalScope?: unknown }).WorkerGlobalScope !== "undefined"

/** What this terminal is, as it says it when it opens and to `about`. */
export const ABOUT = IN_PAGE
  ? "Un vrai terminal : tui (Vercel Labs) tourne dans un Web Worker, et le moteur de Ghostty, compilé en wasm, le peint dans ta page."
  : "Le terminal de florian-etourneau.dev, dans le tien : tui (Vercel Labs) tourne dans Node, et ton terminal le peint."

/** In the page, under what it is: it opens in one's own terminal too (cli/), the command lit as the others. */
export const ELSEWHERE: Line[] = IN_PAGE ? [[["Il existe aussi dans le tien : ", "muted"], ["npx florian-etourneau", "accent"]]] : []

/** What a project without a public link says in its place. */
export const NO_LINK = "un outil interne, sans lien public"

/** The home tab's card, as neofetch shows a machine: its keys in English as neofetch has them, a value, a note after. */
export const card = (birds: number): [string, string, string?][] => [
  ["role", "Lead Product Engineer · MaxDS"],
  ["location", "Rennes"],
  ["uptime", `${experience()} ans`, "(depuis SFR, 2014)"],
  ["mission", "BPGO · lead dev, expert Angular"],
  ["also", "l’outillage IA de MaxDS"],
  ["stack", "TypeScript · Angular · Node"],
  IN_PAGE ? ["terminal", "tui · Ghostty en wasm", "(un vrai, tape about)"] : ["terminal", "tui · Node", "(celui du site, tape about)"],
  ["projects", `${PROJECTS.length}`, "→ onglet 2"],
  ["contact", EMAIL],
  ["flock", `${birds} étourneaux en vol`],
]

interface Project {
  title: string
  kind: string
  text: string
  links: { label: string; url: string }[]
  /** What the flock draws for it, as on the site: its logo. */
  shape: Shape
}

export const PROJECTS: Project[] = [
  {
    title: "Outillage IA",
    shape: "maxds",
    kind: "au sein de MaxDS",
    text: "Pour que Claude travaille comme nous, et que tout le monde puisse cooker ses idées sans prise de tête : maxtech, notre marketplace de plugins Claude Code, et Maxou, notre compagnon à la sauce MaxDS. Aussi des talks et des ateliers sur les agents IA.",
    links: [],
  },
  {
    title: "MaxDS CV",
    shape: "cv",
    kind: "outil interne · MaxDS",
    text: "L’app où vivent nos CV. Chacun y fait le sien, ou importe un CV existant, repris au format maison. Tous ressortent en page web au design léché, et se téléchargent en PDF.",
    links: [],
  },
  {
    title: "Angular Tiptap Editor",
    shape: "editor",
    kind: "open source · npm · Angular 18+ · MIT",
    text: "L’éditeur que je cherchais pour Angular, alors je l’ai fait : l’aisance de Notion et d’Obsidian, tout sur mesure, et on y glisse même ses composants Angular.",
    links: [
      { label: "la démo", url: "https://flogeez.github.io/angular-tiptap-editor/" },
      { label: "le code", url: "https://github.com/FloGeez/angular-tiptap-editor" },
      { label: "npm", url: "https://www.npmjs.com/package/@flogeez/angular-tiptap-editor" },
    ],
  },
  {
    title: "etourneau",
    shape: "starling",
    kind: "open source · npm",
    text: "Mon identité visuelle, un étourneau : sa silhouette, son plumage, son mouvement, et la nuée qui accompagne ce site. Et ce terminal. Le moteur de la nuée, sans la marque, est open source aussi.",
    links: [
      { label: "la planche", url: "https://flogeez.github.io/etourneau/" },
      { label: "le code", url: "https://github.com/FloGeez/etourneau" },
      { label: "la nuée", url: "https://github.com/FloGeez/murmuration" },
    ],
  },
]

/** The tabs, in order. */
export const TABS = ["home", "projects", "career", "flock"] as const
export type Tab = (typeof TABS)[number]

/** How a piece of text is drawn: the app gives each a colour. */
export type Ink = "text" | "bold" | "muted" | "pale" | "folder" | "program" | "link" | "accent"
/** A line of what a command prints: pieces of text, each in its ink. */
export type Line = [string, Ink][]
const say = (text: string, ink: Ink = "muted"): Line => [[text, ink]]

/** What a command does: a tab to show, lines printed above the prompt, a word the flock writes, a link to open. */
interface Answer {
  tab?: Tab
  lines?: Line[]
  word?: string
  /** The flock leaves its word. */
  fly?: boolean
  /** The number of birds, for `flock`. */
  count?: number
  /** The project to show in its tab. */
  project?: number
  url?: string
  /** The falcon's game starts. */
  play?: boolean
  exit?: boolean
  /** No command has this name: Enter then takes the menu's choice. */
  unknown?: boolean
}

// —— The files: a home with three folders, one per tab, so `cd` and the tabs are the same thing. ——

interface File {
  name: string
  /** What `cat` prints, from what the app knows now (the number of birds). */
  text: (birds: number) => Line[]
  /** What `open` opens; a program runs instead. */
  url?: string
  program?: boolean
  project?: number
}

const slug = (title: string) => bare(title).replace(/[^a-z0-9]+/g, "-")

const projectFile = (project: Project, i: number): File => ({
  name: `${slug(project.title)}.md`,
  project: i,
  url: project.links[0]?.url,
  text: () => [
    [[`# ${project.title}`, "bold"]],
    say(project.kind, "accent"),
    [],
    say(project.text, "text"),
    [],
    ...(project.links.length
      ? project.links.map(({ label, url }): Line => [["→ ", "pale"], [label.padEnd(11), "muted"], [url, "link"]])
      : [say(NO_LINK, "pale")]),
  ],
})

const careerFile = (job: (typeof parcours)[number]): File => ({
  name: `${slug(job.boite)}.md`,
  text: () => [
    [[`# ${NOMS[job.boite] ?? job.boite}`, "bold"], [`  ${job.periode}`, "accent"]],
    say(job.poste, "text"),
    ...(job.missions?.length ? [[] as Line, say("missions", "pale")] : []),
    ...(job.missions ?? []).map((m): Line => [["· ", "pale"], [m.boite.padEnd(6), "bold"], [m.periode.padEnd(14), "accent"], [m.poste, "muted"]]),
  ],
})

/** The folders, by the tab they stand for, and their files; a name starting with a dot only shows with `ls -a`. */
export const FOLDERS: Record<Tab, File[]> = {
  home: [
    {
      name: "about.md",
      text: () => [
        [["# Florian Etourneau", "bold"]],
        say(SURTITRE, "accent"),
        [],
        say(ACCROCHE.join(" "), "text"),
        [],
        say(INTRO, "muted"),
      ],
    },
    {
      name: "contact.txt",
      url: `mailto:${EMAIL}`,
      text: () => [[[EMAIL, "link"]], say("ou le formulaire en bas du site. open contact.txt pour m’écrire.", "pale")],
    },
    {
      name: ".flock.config",
      text: (birds) => [
        [["birds  ", "accent"], [`= ${birds}`, "text"]],
        [["speed  ", "accent"], ["= 1.1", "text"]],
        [["shades ", "accent"], ["= 5 violets, du bord au cœur", "text"]],
        say("# flock 3000 pour en lâcher plus", "pale"),
      ],
    },
    {
      name: ".plan",
      text: () => [say("Tu fouilles, j’aime ça.", "text"), say("Un faucon rôde dans ~/flock. cd flock, puis ./falcon.", "muted")],
    },
  ],
  projects: PROJECTS.map(projectFile),
  career: parcours.map(careerFile),
  flock: [
    {
      name: "README.md",
      text: () => [
        [["# flock", "bold"]],
        say("La nuée du site, en braille : un oiseau, un point.", "text"),
        [],
        [["write <mot>", "accent"], ["  elle l’écrit", "muted"]],
        [["fly        ", "accent"], ["  elle repart", "muted"]],
        [["./falcon   ", "accent"], ["  un faucon chasse, à toi de la sauver", "muted"]],
      ],
    },
    {
      name: "falcon",
      program: true,
      text: () => [say("ELF 64-bit, un faucon pèlerin. Ça se lance : ./falcon", "pale")],
    },
    {
      name: "murmuration.ts",
      url: "https://github.com/FloGeez/murmuration",
      text: () => [
        say("// les règles d’une nuée : chacun ne regarde que ses voisins", "pale"),
        [["separation", "accent"], [" = 0.35    ", "text"], ["// pas trop près", "pale"]],
        [["alignment ", "accent"], [" = 0.05    ", "text"], ["// voler comme eux", "pale"]],
        [["cohesion  ", "accent"], [" = 0.0007  ", "text"], ["// rester ensemble", "pale"]],
        [["neighbours", "accent"], [" = 40      ", "text"], ["// en pixels", "pale"]],
        [],
        [["open murmuration.ts", "muted"], ["  → ", "pale"], ["github.com/FloGeez/murmuration", "link"]],
      ],
    },
  ],
}

export const pathOf = (tab: Tab) => (tab === "home" ? "~" : `~/${tab}`)

/** Where `path` leads from the folder of `here`: a folder (by its tab), a file in one, or nowhere. */
function resolve(path: string, here: Tab): { folder?: Tab; file?: File } {
  let at: Tab | null = here
  const parts = path.replace(/\/+$/, "").split("/")
  if (parts[0] === "~" || parts[0] === "") {
    at = "home"
    parts.shift()
  }
  for (const [i, part] of parts.entries()) {
    if (!part || part === ".") continue
    if (part === "..") {
      at = "home"
      continue
    }
    if (at === "home" && (TABS as readonly string[]).includes(part) && part !== "home") {
      at = part as Tab
      continue
    }
    const file = FOLDERS[at].find((f) => f.name === part)
    return file && i === parts.length - 1 ? { file } : {}
  }
  return { folder: at }
}

const listing = (tab: Tab, all: boolean): Line => {
  const line: Line = []
  if (all) line.push(["./  ", "folder"], ["../  ", "folder"])
  if (tab === "home") for (const sub of TABS.slice(1)) line.push([`${sub}/  `, "folder"])
  for (const f of FOLDERS[tab]) {
    if (f.name.startsWith(".") && !all) continue
    line.push(f.program ? [`${f.name}*  `, "program"] : [`${f.name}  `, "text"])
  }
  return line
}

function tree(): Line[] {
  const lines: Line[] = [[["~", "folder"]]]
  const top = [...TABS.slice(1), ...FOLDERS.home.filter((f) => !f.name.startsWith(".")).map((f) => f.name)]
  top.forEach((name, i) => {
    const last = i === top.length - 1
    const folder = (TABS as readonly string[]).includes(name) ? (name as Tab) : null
    lines.push([[last ? "└── " : "├── ", "pale"], folder ? [`${name}/`, "folder"] : [name, "text"]])
    if (!folder) return
    FOLDERS[folder].forEach((f, j) => {
      const end = j === FOLDERS[folder].length - 1
      lines.push([[`${last ? "    " : "│   "}${end ? "└── " : "├── "}`, "pale"], f.program ? [`${f.name}*`, "program"] : [f.name, "text"]])
    })
  })
  return lines
}

/** What a file does when it is opened: its link, its program, or, for a text, what `cat` shows. */
function openFile(file: File, birds: number): Answer {
  if (file.program) return { play: true, tab: "flock" }
  if (file.url) return { url: file.url, project: file.project, tab: file.project != null ? "projects" : undefined, lines: [say(`Ouvert : ${file.url.replace(/^mailto:|^https:\/\//, "")}`)] }
  return { lines: file.text(birds), project: file.project }
}

interface Command {
  /** What it takes after its name, as the menu shows it. */
  usage?: string
  /** What it does, in a few words, for the menu. */
  about: string
  /** What the menu offers after the name and a space; `files` offers the folder's files and folders. */
  examples?: string[]
  files?: "all" | "folders"
  run: (rest: string, here: Tab, birds: number) => Answer
}

// The commands are in English, as a shell's are; what they say stays in French, as the site does.
const COMMANDS: Record<string, Command> = {
  help: { about: "toutes les commandes", run: () => ({ lines: manual() }) },
  ls: {
    usage: "[-a] [dossier]",
    about: "les fichiers d’ici",
    files: "folders",
    run: (rest, here) => {
      const words = rest.split(/\s+/).filter(Boolean)
      const all = words.some((w) => /^-\w*a/.test(w))
      const path = words.find((w) => !w.startsWith("-"))
      const { folder } = path ? resolve(path, here) : { folder: here }
      if (!folder) return { lines: [say(`ls: ${path} : aucun dossier de ce nom`)] }
      return { lines: [listing(folder, all)] }
    },
  },
  cd: {
    usage: "<dossier>",
    about: "aller ailleurs",
    files: "folders",
    run: (rest, here) => {
      if (!rest) return { tab: "home" }
      const { folder, file } = resolve(rest, here)
      if (file) return { lines: [say(`cd: ${rest} : pas un dossier. cat ${rest} pour le lire.`)] }
      return folder ? { tab: folder } : { lines: [say(`cd: ${rest} : aucun dossier de ce nom. ls pour voir.`)] }
    },
  },
  cat: {
    usage: "<fichier>",
    about: "lire un fichier",
    files: "all",
    run: (rest, here, birds) => {
      if (!rest) return { lines: [say("cat quoi ? ls pour voir les fichiers.")] }
      const { folder, file } = resolve(rest, here)
      if (folder) return { lines: [say(`cat: ${rest} : c’est un dossier. cd ${rest}, ou ls ${rest}.`)] }
      if (!file) return { lines: [say(`cat: ${rest} : aucun fichier de ce nom.`)] }
      return { lines: file.text(birds), project: file.project }
    },
  },
  open: {
    usage: "<fichier>",
    about: "ouvrir un lien, lancer un programme",
    files: "all",
    run: (rest, here, birds) => {
      const { folder, file } = resolve(rest || ".", here)
      if (folder && rest) return { tab: folder }
      if (!file) return { lines: [say(rest ? `open: ${rest} : aucun fichier de ce nom.` : "open quoi ? ls pour voir les fichiers.")] }
      return openFile(file, birds)
    },
  },
  tree: { about: "tout, d’un coup", run: () => ({ lines: tree() }) },
  pwd: { about: "où je suis", run: (_, here) => ({ lines: [say(`/home/florian${pathOf(here).slice(1)}`, "text")] }) },
  play: { about: "un faucon chasse la nuée", run: () => ({ play: true, tab: "flock" }) },
  projects: { about: "ce que je construis", run: () => ({ tab: "projects", lines: [say("↑↓ pour parcourir, ⏎ pour ouvrir.")] }) },
  career: { about: "d’où je viens", run: () => ({ tab: "career" }) },
  flock: {
    usage: "[nombre|mot]",
    about: "la nuée en grand",
    examples: ["200", "3000", "bonjour"],
    run: (rest) => {
      const n = Number(rest)
      if (n > 0) return { tab: "flock", count: n, lines: [say(`${Math.round(n)} étourneaux.`)] }
      // `flock bonjour`: what one tries first, and it should work
      return rest ? { tab: "flock", word: rest.slice(0, 24) } : { tab: "flock" }
    },
  },
  write: {
    usage: "<mot>",
    about: "la nuée écrit ce que tu veux",
    examples: ["bonjour", "merci", "rennes"],
    run: (rest) => (rest ? { tab: "flock", word: rest.slice(0, 24) } : { lines: [say("Écrire quoi ? Par exemple : write bonjour")] }),
  },
  fly: { about: "la nuée repart", run: () => ({ tab: "flock", fly: true, lines: [say("Et ils repartent.")] }) },
  about: {
    about: "ce terminal",
    run: () => ({ lines: [say(ABOUT), ...ELSEWHERE] }),
  },
  whoami: { about: "qui je suis", run: () => ({ tab: "home", lines: [say("Florian Etourneau, Lead Product Engineer chez MaxDS, à Rennes.")] }) },
  contact: { about: "m’écrire", run: () => ({ lines: [say(`${EMAIL}, ou le formulaire en bas du site.`)], url: `mailto:${EMAIL}` }) },
  github: { about: "mon code", run: () => ({ lines: [say("github.com/FloGeez")], url: "https://github.com/FloGeez" }) },
  home: { about: "la fiche", run: () => ({ tab: "home" }) },
  exit: { about: "fermer le terminal", run: () => ({ exit: true }) },
}
/** What `help` prints: every command, what it takes and what it does, as a man page lists them. */
function manual(): Line[] {
  const width = Math.max(...NAMES.map((name) => `${name} ${COMMANDS[name]!.usage ?? ""}`.length)) + 3
  return [
    [["Les commandes", "bold"], ["   en anglais, comme un shell ; les mots français marchent aussi", "pale"]],
    ...NAMES.map((name): Line => {
      const { usage, about } = COMMANDS[name]!
      return [[`  ${name}`, "text"], [` ${usage ?? ""}`.padEnd(width - name.length), "accent"], [about, "muted"]]
    }),
    [],
    say("Tab complète · ↑↓ l’historique · un chiffre change d’onglet · Échap ferme", "pale"),
  ]
}

// The French words still work, and a few habits from other shells.
const ALIASES: Record<string, string> = {
  aide: "help",
  "?": "help",
  accueil: "home",
  neofetch: "home",
  projets: "projects",
  dir: "ls",
  ll: "ls",
  less: "cat",
  more: "cat",
  parcours: "career",
  cv: "career",
  nuée: "flock",
  nuee: "flock",
  écris: "write",
  ecris: "write",
  echo: "write",
  vol: "fly",
  clear: "fly",
  uname: "about",
  jouer: "play",
  jeu: "play",
  game: "play",
  falcon: "play",
  faucon: "play",
  mail: "contact",
  quit: "exit",
}

/** The commands Tab completes, in the order they're offered. */
export const NAMES = Object.keys(COMMANDS)

/** What `input` does, typed in the folder of `here`, with `birds` flying. */
export function answer(input: string, here: Tab, birds: number): Answer | null {
  const trimmed = input.trim()
  const [name = "", ...words] = trimmed.split(/\s+/)
  if (!name) return null
  // a program, as a shell runs one: ./falcon, or its path from elsewhere
  if (name.includes("/") || name.startsWith(".")) {
    const { file } = resolve(name, here)
    if (file?.program) return openFile(file, birds)
    return { lines: [say(file ? `${name} : ce n’est pas un programme. cat ${name} pour le lire.` : `${name} : introuvable.`)] }
  }
  const key = name.toLowerCase()
  const command = COMMANDS[ALIASES[key] ?? key]
  return command ? command.run(words.join(" "), here, birds) : { unknown: true, lines: [say(`Je ne connais pas « ${name} ». Tab pour voir les commandes.`)] }
}

/** A line of the menu: what Tab puts in the prompt, and what the menu shows of it. */
export interface Suggestion {
  value: string
  name: string
  usage?: string
  about: string
}

/** The names `typed` may go on with, in the folder its path leads to: the folders, then the files. */
function paths(typed: string, here: Tab, kind: "all" | "folders" | "programs"): Suggestion[] {
  const cut = typed.lastIndexOf("/") + 1
  const { folder } = cut ? resolve(typed.slice(0, cut), here) : { folder: here }
  if (!folder) return []
  const start = bare(typed.slice(cut))
  const names: Suggestion[] = []
  if (folder === "home" && kind !== "programs") for (const sub of TABS.slice(1)) names.push({ value: `${sub}/`, name: `${sub}/`, about: "dossier" })
  if (kind !== "folders") {
    for (const f of FOLDERS[folder]) {
      if (kind === "programs" ? !f.program : f.name.startsWith(".") && !start.startsWith(".")) continue
      names.push({ value: f.name, name: f.program ? `${f.name}*` : f.name, about: f.program ? "programme" : f.url ? "lien" : "fichier" })
    }
  }
  return names
    .filter((n) => bare(n.value).startsWith(start) && n.value !== typed.slice(cut))
    .map((n) => ({ ...n, value: typed.slice(0, cut) + n.value }))
}

/** What the menu offers for `typed` in the folder of `here`: the commands it starts, accents or not, all of them for
 * nothing typed; after a command and a space, its examples or the names of files; for `./`, the programs. */
export function suggestions(typed: string, here: Tab): Suggestion[] {
  const text = bare(typed.trimStart())
  if (text.startsWith("./") || text === ".") return paths(typed.trimStart(), here, "programs")
  const space = text.indexOf(" ")
  if (space < 0) {
    // a French word, or another shell's, offers the command it stands for: `nue` offers flock
    const called = (name: string) =>
      bare(name).startsWith(text) || Object.entries(ALIASES).some(([alias, to]) => to === name && alias.length > 2 && bare(alias).startsWith(text))
    return NAMES.filter((name) => called(name) && name !== typed).map((name) => ({
      value: COMMANDS[name]!.usage ? `${name} ` : name,
      name,
      usage: COMMANDS[name]!.usage,
      about: COMMANDS[name]!.about,
    }))
  }
  const key = text.slice(0, space)
  const name = ALIASES[key] ?? NAMES.find((n) => bare(n) === key)
  const command = name ? COMMANDS[name] : undefined
  const head = typed.slice(0, typed.indexOf(" ") + 1)
  const rest = typed.slice(typed.indexOf(" ") + 1)
  if (command?.files) return paths(rest, here, command.files).map((s) => ({ ...s, value: head + s.value }))
  return (command?.examples ?? [])
    .filter((example) => example.startsWith(bare(rest)) && example !== rest)
    .map((example) => ({ value: head + example, name: example, about: command!.about }))
}
