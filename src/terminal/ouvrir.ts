/* Ouvre le terminal : une fenêtre sur la page floutée, où le moteur de Ghostty en wasm (@wterm/ghostty) peint ce
 * qu’écrit l’app tui, qui tourne dans un worker (worker.ts). Chargé à la demande : rien de tout ça ne pèse sur la page
 * tant qu’on ne l’a pas ouvert. La première pastille de sa barre, Échap ou exit le referme, et le focus revient où il était ;
 * derrière, la page ne défile plus. Il sort du bouton cliqué et y rentre quand on clique sa pastille ; au clavier, il
 * paraît et disparaît d’un coup, comme un geste qu’on répète. */
import { WTerm } from "@wterm/dom"
import { GhosttyCore } from "@wterm/ghostty"
import "@wterm/dom/css"
import "./terminal.css"

let term: WTerm | null = null
// pendant qu'il s'ouvre : un second Ctrl K n'en ouvre pas un autre
let enCours = false

/** Un élément, sa classe, ce qu’il contient. */
function el<K extends keyof HTMLElementTagNameMap>(tag: K, classe: string, ...contenu: (Node | string)[]) {
  const element = document.createElement(tag)
  element.className = classe
  element.append(...contenu)
  return element
}

// la pastille qui ferme : son rond et sa croix dans un même dessin, pour qu’ils restent concentriques à toute échelle
const CROIX = '<svg viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="6"/><path d="M4 4 L8 8 M8 4 L4 8"/></svg>'

/** La fenêtre, en verre : sa barre (les pastilles, dont la première ferme ; qui) et son écran, où wterm se pose
 * dans un élément à lui (il y met sa classe). */
function fenetre() {
  const fermer = el("button", "fermer")
  fermer.type = "button"
  fermer.ariaLabel = "Fermer le terminal"
  fermer.title = "Fermer (Échap)"
  fermer.innerHTML = CROIX
  const pastilles = el("div", "pastilles", fermer, el("span", ""), el("span", ""))
  const barre = el("div", "barre verre", pastilles, el("span", "titre", "florian@etourneau"))
  const surface = el("div", "")
  const vitre = el("div", "fenetre verre", barre, el("div", "ecran", surface))
  const cadre = el("div", "terminal", vitre)
  cadre.role = "dialog"
  cadre.ariaLabel = "Terminal"
  cadre.ariaModal = "true"
  return { cadre, vitre, barre, fermer, surface }
}

/** Ouvre le terminal, depuis `bouton` s’il y en a un : la fenêtre en sort, et y rentre à la fermeture ; d’un coup si on
 * l’ouvre au `clavier`. */
export async function ouvrir(bouton?: Element | null, clavier = false) {
  if (term) return term.focus()
  if (enCours) return
  enCours = true
  const racine = document.documentElement
  const avant = document.activeElement as HTMLElement | null
  const { cadre, vitre, barre, fermer: croix, surface } = fenetre()
  cadre.classList.toggle("instant", clavier)
  document.body.append(cadre)
  // la fenêtre fermée a la place du bouton, mesurée depuis ses bords à elle
  const place = bouton?.getBoundingClientRect()
  const bord = vitre.getBoundingClientRect()
  if (place?.width) {
    const depuis = [place.top - bord.top, bord.right - place.right, bord.bottom - place.bottom, place.left - bord.left]
    vitre.style.setProperty("--depuis", depuis.map((v) => `${Math.round(v)}px`).join(" "))
  }
  racine.dataset.terminal = ""
  racine.style.overflow = "hidden"
  // la barre du navigateur, sur un téléphone, prend le fond de la fenêtre, qui couvre l’écran ; elle revient à la fermeture
  const barres = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].map((meta) => [meta, meta.content] as const)

  let worker: Worker | null = null
  // le moteur peint dans les couleurs de la fenêtre, celles des jetons sombres (terminal.css)
  const jeton = (nom: string) => getComputedStyle(cadre).getPropertyValue(nom).trim()
  for (const [meta] of barres) meta.content = jeton("--fe-bg")
  const core = await GhosttyCore.load({ foregroundColor: jeton("--fe-text"), backgroundColor: jeton("--fe-bg") })
  const ouvert = new WTerm(surface, {
    core,
    // le DOM, pas WebGL : son fond suit --term-bg, transparent, et laisse voir le verre (terminal.css)
    renderer: "dom",
    onData: (data: string) => worker?.postMessage({ type: "data", data }),
    onResize: (columns: number, rows: number) => worker?.postMessage({ type: "resize", columns, rows }),
  })
  await ouvert.init()
  term = ouvert
  enCours = false

  let ferme = false
  /** Referme le terminal : la fenêtre rentre dans son bouton, sauf `instant` (Échap, exit). */
  function fermer(instant = false) {
    if (ferme) return
    ferme = true
    cadre.classList.toggle("instant", instant)
    for (const [meta, couleur] of barres) meta.content = couleur
    worker?.terminate()
    worker = null
    cadre.classList.remove("ouvert")
    delete racine.dataset.terminal
    racine.style.overflow = ""
    avant?.focus?.()
    // la fenêtre rentre dans le bouton, puis tout s’en va ; une transition coupée (mouvement réduit) aussi
    let fini = false
    const fin = () => {
      if (fini) return
      fini = true
      ouvert.destroy()
      cadre.remove()
      term = null
    }
    if (instant) return fin()
    vitre.addEventListener("transitionend", (event) => event.target === vitre && fin())
    setTimeout(fin, 600)
  }
  croix.addEventListener("click", () => fermer())
  // un clic ailleurs sur la barre laisse le clavier au terminal
  barre.addEventListener("mousedown", (event) => {
    if (event.target !== croix && !croix.contains(event.target as Node)) {
      event.preventDefault()
      ouvert.focus()
    }
  })

  worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" })
  worker.addEventListener("message", (event: MessageEvent) => {
    const message = event.data
    if (message.type === "out") ouvert.write(message.data)
    else if (message.type === "exit") fermer(true)
    else if (message.type === "main") cadre.classList.toggle("main", message.hand)
    else if (message.type === "ouvre") {
      // un mail s’ouvre sur place, un lien dans un nouvel onglet
      if (message.url.startsWith("mailto:")) location.href = message.url
      else window.open(message.url, "_blank", "noopener")
    }
  })
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches
  worker.postMessage({ type: "start", columns: ouvert.cols, rows: ouvert.rows, reduced })
  requestAnimationFrame(() => cadre.classList.add("ouvert"))
  ouvert.focus()
}
