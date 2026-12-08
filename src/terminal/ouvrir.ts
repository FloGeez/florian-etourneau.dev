/* Ouvre le terminal : une fenêtre sur la page floutée, où le moteur de Ghostty en wasm (@wterm/ghostty) peint ce
 * qu’écrit l’app tui, qui tourne dans un worker (worker.ts). Chargé à la demande : rien de tout ça ne pèse sur la page
 * tant qu’on ne l’a pas ouvert. La première pastille de sa barre, un clic à côté, Échap ou exit le referme, et le focus
 * revient où il était ; derrière, la page ne défile plus. Cliqué, le bouton devient la fenêtre, et elle redevient le
 * bouton quand on la ferme d’un clic ; au clavier, elle paraît et disparaît d’un coup, comme un geste qu’on répète. */
import { WTerm } from "@wterm/dom"
import { GhosttyCore } from "@wterm/ghostty"
import "@wterm/dom/css"
import "./terminal.css"

let term: WTerm | null = null

/** Le moteur, dans les couleurs de la fenêtre (les jetons sombres) : chargé dès qu’on approche du bouton (ce module
 * l’est), pour que le clic ne l’attende pas ; le suivant se prépare à la volée, le wasm déjà compilé. */
function moteur() {
  const jeton = (nom: string) => getComputedStyle(document.documentElement).getPropertyValue(nom).trim()
  return GhosttyCore.load({ foregroundColor: jeton("--fe-dark-text"), backgroundColor: jeton("--fe-dark-bg") })
}
let pret: Promise<GhosttyCore> | null = moteur()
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
  const titre = el("span", "titre", "florian@etourneau")
  const barre = el("div", "barre verre", pastilles, titre)
  const surface = el("div", "")
  const vitre = el("div", "fenetre verre", barre, el("div", "ecran", surface))
  const cadre = el("div", "terminal", vitre)
  cadre.role = "dialog"
  cadre.ariaLabel = "Terminal"
  cadre.ariaModal = "true"
  return { cadre, vitre, barre, fermer, surface }
}

type Boite = { x: number; y: number; l: number; h: number }

/** La boîte d’un élément, à l’écran. */
function boite(element: Element): Boite {
  const { left, top, width, height } = element.getBoundingClientRect()
  return { x: left, y: top, l: width, h: height }
}

/** Un ressort à la façon d’Apple, sa durée perçue `d` en secondes et son `rebond` : où il en est, image par image
 * (60 par seconde), jusqu’à ce qu’il se pose. */
function ressort(d: number, rebond: number) {
  const raideur = (2 * Math.PI / d) ** 2
  const amorti = (4 * Math.PI * (1 - rebond)) / d
  const pas = 1 / 240
  let x = 0, v = 0
  const points = [0]
  while (points.length < 240) {
    for (let i = 0; i < 4; i++) {
      v += (raideur * (1 - x) - amorti * v) * pas
      x += v * pas
    }
    points.push(x)
    // posé à l’œil : la fin d’un ressort sans rebond traîne, invisible, et ferait attendre le bouton
    if (Math.abs(1 - x) < 0.004 && Math.abs(v) < 0.1) break
  }
  points[points.length - 1] = 1
  return points
}

/** Une opacité qui passe de `de` à `vers` entre deux moments du trajet (de 0 à 1). */
const fondu = (de: number, vers: number, debut: number, fin: number) => [
  { opacity: de }, { opacity: de, offset: debut }, { opacity: vers, offset: fin }, { opacity: vers },
]

/** Une propriété qui passe de la valeur `de` à `vers` entre deux moments du trajet. */
const passe = (propriete: string, de: string, vers: string, debut: number, fin: number) => [
  { [propriete]: de }, { [propriete]: de, offset: debut }, { [propriete]: vers, offset: fin }, { [propriete]: vers },
]

/** Un ressort qui part `retard` images plus tard. */
const apres = (retard: number, points: number[]) => [...Array(retard).fill(0), ...points]

/** Où l’app pose son invite (app.ts, prompt) : le centre de sa ❯, et la taille de ses lettres. */
type Invite = { x: number; y: number; taille: number }

/** L’invite de l’app, trois lignes au-dessus du bas de la grille de wterm : sa ❯ là où elle est dessinée, sinon après
 * « ~ », où l’app s’ouvre. */
function invite(surface: HTMLElement): Invite {
  const lignes = surface.querySelectorAll<HTMLElement>(".term-row")
  const ligne = lignes[lignes.length - 3] ?? surface
  const { left, top, height } = ligne.getBoundingClientRect()
  const lettre = surface.querySelector(".term-size-probe")?.getBoundingClientRect().width || 8.4
  const colonne = Math.max(0, ligne.textContent?.indexOf("❯") ?? -1) || 5
  return { x: left + (colonne + 0.5) * lettre, y: top + height / 2, taille: parseFloat(getComputedStyle(ligne).fontSize) }
}

/** Une forme de la fenêtre, à l’écran : ses bords, l’arrondi de ses coins du haut et de ceux du bas. */
type Forme = { g: number; h: number; d: number; b: number; rh: number; rb: number }

/** Le contour d’une forme, en tracé SVG, sur la ligne du bord de la fenêtre (un demi-pixel en dedans). */
function contour({ g, h, d, b, rh, rb }: Forme) {
  const [x0, y0, x1, y1] = [g + 0.5, h + 0.5, d - 0.5, b - 0.5]
  return `M${x0 + rh} ${y0}H${x1 - rh}A${rh} ${rh} 0 0 1 ${x1} ${y0 + rh}V${y1 - rb}A${rb} ${rb} 0 0 1 ${x1 - rb} ${y1}` +
    `H${x0 + rb}A${rb} ${rb} 0 0 1 ${x0} ${y1 - rb}V${y0 + rh}A${rh} ${rh} 0 0 1 ${x0 + rh} ${y0}Z`
}

/** Le bouton devient la fenêtre comme un store, en deux temps qu’on voit l’un après l’autre. D’abord il s’étire le long
 * de l’en-tête, toujours aux couleurs de la page et cerné du violet de son `>_`, et devient la barre ; puis la fenêtre
 * se déroule de cette barre jusqu’en bas, prend la couleur du terminal, et ce qu’elle contient paraît derrière le
 * store. Le `>_` glisse dans la barre et descend avec le store jusqu’à l’invite de l’app, où sa `>` devient la ❯. À
 * rebours, la fenêtre s’enroule dans sa barre, qui redevient le bouton. La fenêtre ne bouge pas et ne change pas
 * d’échelle : une découpe la montre peu à peu, et un contour la suit. Rend ses animations : la première est le trajet. */
function transformation(bouton: HTMLElement, cadre: HTMLElement, vitre: HTMLElement, barre: HTMLElement, invite: Invite, ouvre: boolean) {
  // tout se mesure avant que rien ne bouge
  const signe = bouton.firstElementChild as HTMLElement, ecran = barre.nextElementSibling as HTMLElement
  const b = boite(bouton), w = boite(vitre), s = signe.getBoundingClientRect()
  const sousBarre = barre.getBoundingClientRect().bottom
  const rayon = (element: Element) => parseFloat(getComputedStyle(element).borderTopLeftRadius) || 0
  const rBouton = rayon(bouton), rFenetre = rayon(vitre)
  // les couleurs : celles de la page (le fond, le violet du >_) et celles du terminal (son fond, son bord)
  const page = getComputedStyle(document.documentElement).getPropertyValue("--fe-bg").trim()
  const { color: violet } = getComputedStyle(signe)
  const bord = getComputedStyle(vitre).borderTopColor, fond = getComputedStyle(vitre).getPropertyValue("--fe-bg").trim()
  // le contour : sur toute la page, par-dessus la fenêtre, de la couleur de son bord
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg")
  const chemin = document.createElementNS("http://www.w3.org/2000/svg", "path")
  svg.classList.add("contour")
  svg.setAttribute("aria-hidden", "true")
  svg.append(chemin)
  vitre.after(svg)
  // le >_, à part, par-dessus, à sa taille et dans ses couleurs (dans le terminal, les jetons sont sombres)
  const libelle = signe.cloneNode(true) as HTMLElement
  const { font, fontSize, letterSpacing } = getComputedStyle(signe)
  libelle.className = "libelle"
  libelle.style.cssText = `left:${s.left}px;top:${s.top}px;color:${violet};font:${font};letter-spacing:${letterSpacing}`
  cadre.append(libelle)
  // le temps du trajet, la fenêtre perd son flou (terminal.css)
  cadre.classList.add("transforme")
  // la barre `a`, puis le store `d`, où ils en sont de 0 (le bouton) à 1 (la fenêtre) : en s’ouvrant, le store part
  // quand la barre a fait l’essentiel de son chemin (200 ms), pour qu’on la voie formée ; en se fermant, il s’enroule
  // d’abord, plus vite
  const [pa, pd] = ouvre
    ? [ressort(0.38, 0), apres(12, ressort(0.45, 0))]
    : [apres(7, ressort(0.28, 0)), ressort(0.28, 0)].map((p) => p.map((x) => 1 - x))
  const n = Math.max(pa.length, pd.length)
  const a = (p: number[], i: number) => p[Math.min(Math.max(i, 0), p.length - 1)]
  const mix = (u: number, v: number, p: number) => u + (v - u) * p
  const formes: Forme[] = Array.from({ length: n }, (_, i) => {
    const ia = a(pa, i), id = a(pd, i)
    const bas = mix(b.y + b.h, sousBarre, ia)
    return {
      g: mix(b.x, w.x, ia), h: mix(b.y, w.y, ia), d: mix(b.x + b.l, w.x + w.l, ia),
      b: bas + (w.y + w.h - sousBarre) * id,
      rh: mix(rBouton, rFenetre, ia),
      // la barre seule garde des coins doux en bas ; déroulée, la fenêtre prend les siens
      rb: mix(mix(rBouton, 4, ia), rFenetre, id),
    }
  })
  const duree = ((n - 1) * 1000) / 60
  const options = { duration: duree, easing: "linear", fill: "forwards" } as const
  // la > du bouton, au quart de son >_, glisse dans la barre puis descend jusqu’à la ❯ de l’invite
  const depart = new DOMPoint(s.left + s.width / 4, s.top + s.height / 2)
  const echelle = invite.taille / parseFloat(fontSize)
  const animations = [
    vitre.animate(formes.map((f) => ({
      clipPath: `inset(${f.h - w.y}px ${w.x + w.l - f.d}px ${w.y + w.h - f.b}px ${f.g - w.x}px round ${f.rh}px ${f.rh}px ${f.rb}px ${f.rb}px)`,
    })), options),
    libelle.animate(Array.from({ length: n }, (_, i) => {
      const x = (invite.x - depart.x) * a(pa, i), y = (invite.y - depart.y) * a(pd, i)
      return { transform: `translate(${x}px, ${y}px) scale(${1 + (echelle - 1) * a(pd, i)})` }
    }), options),
    // la fenêtre paraît dans le bouton ; la vraie ❯ prend le relais du >_
    vitre.animate(ouvre ? fondu(0, 1, 0, 0.1) : fondu(1, 0, 0.9, 1), options),
    libelle.animate(ouvre ? fondu(1, 0, 0.85, 1) : fondu(0, 1, 0, 0.15), options),
    // la couleur du terminal part du bouton et coule le long de la barre, juste derrière son bord : sur la page claire,
    // elle la recouvre comme une encre, sans passer par le gris d’un fondu ; le store descend déjà sombre
    vitre.animate(Array.from({ length: n }, (_, i) => {
      const front = mix(b.x + b.l, w.x, a(pa, ouvre ? i - 4 : i + 4))
      return {
        backgroundColor: fond,
        backgroundImage: `linear-gradient(to right, ${page} calc(100% - 32px), transparent)`,
        backgroundRepeat: "no-repeat",
        backgroundSize: `${Math.max(0, front - w.x)}px 100%`,
      }
    }), options),
    chemin.animate(ouvre ? passe("stroke", violet, bord, 0.45, 0.9) : passe("stroke", bord, violet, 0.1, 0.45), options),
    // ce que la barre porte (pastilles, titre) paraît quand elle est formée ; ce que le terminal écrit, derrière le store
    barre.animate(ouvre ? fondu(0, 1, 0.25, 0.45) : fondu(1, 0, 0.5, 0.75), options),
    ecran.animate(ouvre ? fondu(0, 1, 0.35, 0.75) : fondu(1, 0, 0, 0.3), options),
  ]
  const [trajet] = animations
  // le contour suit la découpe, image par image, et la suit à rebours si elle s’y remet
  const suivre = () => {
    if (!svg.isConnected) return
    chemin.setAttribute("d", contour(formes[Math.round(((Number(trajet.currentTime) || 0) / duree) * (n - 1))] ?? formes[n - 1]))
    requestAnimationFrame(suivre)
  }
  suivre()
  const fini = () => {
    svg.remove()
    libelle.remove()
    cadre.classList.remove("transforme")
    // ouverte, elle reprend son état à elle
    if (ouvre) for (const animation of animations) animation.cancel()
  }
  trajet.finished.then(fini, fini)
  return animations
}

/** Ouvre le terminal, depuis `bouton` s’il y en a un : le bouton devient la fenêtre, et la redevient à la fermeture ;
 * d’un coup si on l’ouvre au `clavier`, ou si l’on préfère moins de mouvement. */
export async function ouvrir(bouton?: HTMLElement | null, clavier = false) {
  if (term) return term.focus()
  if (enCours) return
  enCours = true
  const racine = document.documentElement
  const avant = document.activeElement as HTMLElement | null
  const { cadre, vitre, barre, fermer: croix, surface } = fenetre()
  const reduit = matchMedia("(prefers-reduced-motion: reduce)").matches
  // le bouton se transforme s’il est là et qu’on accepte le mouvement ; à l’ouverture, s’il a été cliqué
  const morphe = Boolean(bouton?.getClientRects().length) && !reduit
  // « instant » : pas de fondu en CSS, la fenêtre paraît d’un coup, ou c’est la transformation qui la montre
  cadre.classList.toggle("instant", clavier || morphe)
  document.body.append(cadre)
  racine.dataset.terminal = ""
  racine.style.overflow = "hidden"
  // la barre du navigateur, sur un téléphone, prend le fond de la fenêtre, qui couvre l’écran ; elle revient à la fermeture
  const barres = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].map((meta) => [meta, meta.content] as const)

  let worker: Worker | null = null
  for (const [meta] of barres) meta.content = getComputedStyle(cadre).getPropertyValue("--fe-bg").trim()
  const core = await (pret ?? moteur())
  pret = null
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

  // la transformation en cours, s’il y en a une : une fermeture pendant l’ouverture la rejoue à rebours, d’où elle en est
  let ouverture: Animation[] | null = null

  let ferme = false
  /** Referme le terminal : la fenêtre redevient le bouton, sauf `instant` (Échap, exit). */
  async function fermer(instant = false) {
    if (ferme) return
    ferme = true
    worker?.terminate()
    worker = null
    delete racine.dataset.terminal
    racine.style.overflow = ""
    for (const [meta, teinte] of barres) meta.content = teinte
    let fini = false
    const fin = () => {
      if (fini) return
      fini = true
      ouvert.destroy()
      cadre.remove()
      term = null
      bouton?.style.removeProperty("visibility")
      avant?.focus?.()
    }
    if (instant) return fin()
    if (morphe) {
      cadre.classList.add("instant")
      const trajet = ouverture?.[0].playState === "running" ? ouverture : transformation(bouton as HTMLElement, cadre, vitre, barre, invite(surface), false)
      if (trajet === ouverture) for (const animation of trajet) animation.reverse()
      // le bouton revient dessous : la barre s’y resserre, et s’efface sur lui
      bouton?.style.removeProperty("visibility")
      await trajet[0].finished
      return fin()
    }
    // sans bouton, ou en mouvement réduit : un fondu (terminal.css)
    cadre.classList.remove("instant", "ouvert")
    vitre.addEventListener("transitionend", (event) => event.target === vitre && fin())
    setTimeout(fin, 600)
  }
  croix.addEventListener("click", () => fermer())
  // un appui sur le fond, autour de la fenêtre, la ferme ; à l’appui, pas au relâché : une sélection commencée dans la
  // fenêtre et lâchée dehors ne la ferme pas
  cadre.addEventListener("pointerdown", (event) => event.target === cadre && event.button === 0 && fermer())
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
  worker.postMessage({ type: "start", columns: ouvert.cols, rows: ouvert.rows, reduced: reduit })
  ouvert.focus()
  // la fenêtre ne change jamais d’échelle : wterm, qui se mesure avec getBoundingClientRect, compterait 950 colonnes
  if (morphe && !clavier) ouverture = transformation(bouton as HTMLElement, cadre, vitre, barre, invite(surface), true)
  // le bouton est devenu la fenêtre : il n’est plus dans l’en-tête tant qu’elle est ouverte
  if (bouton) bouton.style.visibility = "hidden"
  if (ouverture) cadre.classList.add("ouvert")
  else requestAnimationFrame(() => cadre.classList.add("ouvert"))
}
