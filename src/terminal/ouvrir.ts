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

/** Une traînée de brume : son centre et ses rayons (en part de la fenêtre), son angle, sa couleur (un jeton sombre) et
 * sa force. */
type Voile = [x: number, y: number, rx: number, ry: number, angle: number, jeton: string, force: number]

// les nuées du fond, comme une murmuration au loin : des voiles qui se chevauchent, ses violets discrets en haut et
// dans un coin, la chaleur du bec, en bas, un peu à droite
const NUEES: Voile[] = [
  [0.62, 1.02, 0.24, 0.13, -0.05, "--fe-dark-accent", 0.1],
  [0.74, 0.99, 0.13, 0.08, 0.12, "--fe-dark-accent", 0.06],
  [0.8, 0.14, 0.3, 0.09, -0.35, "--fe-dark-logo-wing", 0.12],
  [0.97, 0.06, 0.2, 0.08, -0.3, "--fe-dark-logo-wing", 0.08],
  [0.26, 0.1, 0.32, 0.11, 0.08, "--fe-dark-primary-soft", 0.2],
  [0.1, 0.84, 0.26, 0.08, -0.3, "--fe-dark-birds-2", 0.05],
  [0.03, 0.92, 0.16, 0.07, -0.2, "--fe-dark-birds-2", 0.04],
  [0.56, 0.58, 0.3, 0.035, -0.4, "--fe-dark-birds-2", 0.03],
]

/** Les nuées, au fond de la fenêtre : chaque voile, un dégradé elliptique incliné, qui s’efface comme un flou (le
 * navigateur les trame, en pleine résolution : pas de paliers sur un fond presque noir). */
function nuees() {
  const voiles = NUEES.map(([x, y, rx, ry, angle, jeton, force]) => {
    const voile = el("span", "")
    // le flou déborde de la forme : d’un huitième de la largeur, d’un cinquième de la hauteur
    const [l, h] = [rx + 0.12, ry + 0.2]
    const teinte = (part: number) => `color-mix(in srgb, var(${jeton}) ${Math.round(force * part * 1000) / 10}%, transparent)`
    voile.style.cssText = `left:${(x - l) * 100}%;top:${(y - h) * 100}%;width:${l * 200}%;height:${h * 200}%;` +
      `transform:rotate(${angle}rad);background:radial-gradient(closest-side, ${teinte(1)}, ${teinte(0.85)} 25%, ` +
      `${teinte(0.5)} 50%, ${teinte(0.18)} 75%, transparent)`
    return voile
  })
  const fond = el("div", "nuees", ...voiles)
  fond.ariaHidden = "true"
  return fond
}

/** La fenêtre : sa barre (les pastilles, dont la première ferme ; qui) et son écran, où wterm se pose
 * dans un élément à lui (il y met sa classe). */
function fenetre() {
  const fermer = el("button", "fermer")
  fermer.type = "button"
  fermer.ariaLabel = "Fermer le terminal"
  fermer.title = "Fermer (Échap)"
  fermer.innerHTML = CROIX
  const pastilles = el("div", "pastilles", fermer, el("span", ""), el("span", ""))
  const titre = el("span", "titre", "florian@etourneau")
  const barre = el("div", "barre", pastilles, titre)
  const surface = el("div", "")
  const vitre = el("div", "fenetre", nuees(), barre, el("div", "ecran", surface))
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

/** Un ressort à la façon d’Apple, sa durée perçue `d` en secondes et son `rebond`, lancé à la vitesse `elan` (par
 * seconde) : où il en est, image par image (60 par seconde), jusqu’à ce qu’il se pose. */
function ressort(d: number, rebond: number, elan = 0) {
  const raideur = (2 * Math.PI / d) ** 2
  const amorti = (4 * Math.PI * (1 - rebond)) / d
  const pas = 1 / 240
  let x = 0, v = elan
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

/** Une transformation en cours : ses animations (la première est le trajet), et où en sont sa barre et son store. */
type Transformation = { animations: Animation[]; etat: () => Elan }

/** Où en sont la barre `a` et le store `d` (de 0, le bouton, à 1, la fenêtre), et leurs vitesses, par seconde. */
type Elan = { a: number; d: number; va: number; vd: number }

/** Ce que montrent les animations d’une transformation, à l’instant (sauf le trajet, que l’élan reprend) : leurs
 * valeurs, par nom d’animation. */
function valeurs(animations: Animation[]) {
  const etat: Record<string, Record<string, string>> = {}
  for (const animation of animations) {
    const effet = animation.effect as KeyframeEffect
    const style = getComputedStyle(effet.target as Element, effet.pseudoElement) as unknown as Record<string, string>
    etat[animation.id] = {}
    for (const image of effet.getKeyframes())
      for (const propriete of Object.keys(image))
        if (!["offset", "computedOffset", "easing", "composite", "clipPath", "transform"].includes(propriete)) etat[animation.id][propriete] = style[propriete]
  }
  return etat
}

/** Une animation reprend d’où une autre en était : ses premières images prennent ces valeurs, tant qu’elles tiennent. */
function reprendre(animation: Animation, depuis: Record<string, string> = {}) {
  const effet = animation.effect as KeyframeEffect
  const images = effet.getKeyframes() as Record<string, unknown>[]
  for (const [propriete, valeur] of Object.entries(depuis)) {
    const premiere = images.find((image) => propriete in image)?.[propriete]
    for (const image of images) {
      if (!(propriete in image)) continue
      if (image[propriete] !== premiere) break
      image[propriete] = valeur
    }
  }
  effet.setKeyframes(images as Keyframe[])
}

/** Le bouton devient la fenêtre comme un store, en deux temps qu’on voit l’un après l’autre. Relâché, il s’allume d’un
 * coup aux couleurs du terminal : un petit terminal, cerné du violet de son `>_` ; il s’étire le long de l’en-tête et
 * devient la barre ; puis la fenêtre se déroule de cette barre jusqu’en bas, et ce qu’elle contient paraît derrière le
 * store. Le `>_` glisse dans la barre et descend avec le store jusqu’à l’invite de l’app, où sa `>` devient la ❯. À
 * rebours, la fenêtre s’enroule dans sa barre, qui redevient le bouton ; fermée pendant qu’elle s’ouvre, elle repart
 * d’où elle en est, sur sa lancée (`reprise`). La fenêtre ne bouge pas et ne change pas d’échelle : une découpe la
 * montre peu à peu, et un contour la suit. */
function transformation(bouton: HTMLElement, cadre: HTMLElement, vitre: HTMLElement, barre: HTMLElement, invite: Invite, ouvre: boolean, reprise?: Transformation | null): Transformation {
  // tout se mesure avant que rien ne bouge, et ce qu’on reprend, avant qu’on l’arrête
  const signe = bouton.firstElementChild as HTMLElement, ecran = barre.nextElementSibling as HTMLElement
  const b = boite(bouton), w = boite(vitre), s = signe.getBoundingClientRect()
  const sousBarre = barre.getBoundingClientRect().bottom
  const rayon = (element: Element) => parseFloat(getComputedStyle(element).borderTopLeftRadius) || 0
  const rBouton = rayon(bouton), rFenetre = rayon(vitre)
  // les couleurs du terminal (les jetons sombres) : le bouton les prend dès qu’il se transforme
  const { borderTopWidth: trait } = getComputedStyle(bouton)
  const bord = getComputedStyle(vitre).borderTopColor, violet = getComputedStyle(vitre).getPropertyValue("--fe-primary").trim()
  const depuis: Elan = reprise?.etat() ?? { a: 1, d: 1, va: 0, vd: 0 }
  const avant = reprise ? valeurs(reprise.animations) : {}
  for (const animation of reprise?.animations ?? []) animation.cancel()
  // le contour : sur toute la page, par-dessus la fenêtre
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg")
  const chemin = document.createElementNS("http://www.w3.org/2000/svg", "path")
  svg.classList.add("contour")
  svg.setAttribute("aria-hidden", "true")
  svg.append(chemin)
  vitre.after(svg)
  // le >_, à part, par-dessus, à sa taille, dans le violet du terminal
  const libelle = signe.cloneNode(true) as HTMLElement
  const { font, fontSize, letterSpacing } = getComputedStyle(signe)
  libelle.className = "libelle"
  libelle.style.cssText = `left:${s.left}px;top:${s.top}px;font:${font};letter-spacing:${letterSpacing};color:${violet}`
  cadre.append(libelle)
  cadre.classList.add("transforme")
  // en s’ouvrant, le store part quand la barre a fait l’essentiel de son chemin, pour qu’on la voie formée ; en se
  // fermant, il s’enroule d’abord, plus vite, et la barre ne se resserre qu’une fois le store remonté jusqu’à elle, à
  // quelques pixels près : avant, sur un écran étroit, elle avait la largeur du bouton qu’il remontait encore. Repris,
  // chacun repart de sa lancée : la barre qui bouge encore n’attend pas le store.
  const retour = (de: number, vitesse: number, retard: number) =>
    apres(retard, ressort(0.24, 0, de > 0.01 ? -vitesse / de : 0)).map((x) => Math.min(1, de * (1 - x)))
  // le store, court : un ressort sans rebond sur toute la hauteur traîne longtemps sur ses derniers pixels
  const store = w.y + w.h - sousBarre
  const pd = ouvre ? apres(14, ressort(0.3, 0)) : retour(depuis.d, depuis.vd, 0)
  const enroule = Math.max(0, pd.findIndex((x) => x * store <= 10))
  const pa = ouvre ? ressort(0.38, 0) : retour(depuis.a, depuis.va, Math.abs(depuis.va) > 0.05 ? 0 : enroule)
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
  const options = (id: string) => ({ id, duration: duree, easing: "linear", fill: "forwards" }) as const
  // la > du bouton, au quart de son >_, glisse dans la barre puis descend jusqu’à la ❯ de l’invite
  const depart = new DOMPoint(s.left + s.width / 4, s.top + s.height / 2)
  const echelle = invite.taille / parseFloat(fontSize)
  const animations = [
    vitre.animate(formes.map((f) => ({
      clipPath: `inset(${f.h - w.y}px ${w.x + w.l - f.d}px ${w.y + w.h - f.b}px ${f.g - w.x}px round ${f.rh}px ${f.rh}px ${f.rb}px ${f.rb}px)`,
    })), options("trajet")),
    libelle.animate(Array.from({ length: n }, (_, i) => {
      const x = (invite.x - depart.x) * a(pa, i), y = (invite.y - depart.y) * a(pd, i)
      return { transform: `translate(${x}px, ${y}px) scale(${1 + (echelle - 1) * a(pd, i)})` }
    }), options("glisse")),
    // la vraie ❯ prend le relais du >_
    libelle.animate(ouvre ? fondu(1, 0, 0.85, 1) : fondu(0, 1, 0, 0.15), options("libelle")),
    // son bord, violet le temps qu’il dessine la barre, prend celui de la fenêtre pendant que le store descend
    chemin.animate(ouvre
      ? [{ stroke: violet, strokeWidth: trait }, { stroke: violet, strokeWidth: trait, offset: 0.45 }, { stroke: bord, strokeWidth: "1px", offset: 0.9 }, { stroke: bord, strokeWidth: "1px" }]
      : [{ stroke: bord, strokeWidth: "1px" }, { stroke: violet, strokeWidth: trait, offset: 0.45 }, { stroke: violet, strokeWidth: trait }], options("bord")),
    // ce que la barre porte (pastilles, titre) paraît quand elle est formée ; ce que le terminal écrit, derrière le store
    barre.animate(ouvre ? fondu(0, 1, 0.25, 0.45) : fondu(1, 0, 0.5, 0.75), options("barre")),
    ecran.animate(ouvre ? fondu(0, 1, 0.35, 0.75) : fondu(1, 0, 0, 0.3), options("ecran")),
    // la page se floute pendant que la barre s’étire, et revient pendant que le store s’enroule
    cadre.animate(ouvre ? fondu(0, 1, 0, 0.4) : fondu(1, 0, 0, 0.6), { ...options("flou"), pseudoElement: "::before" }),
  ]
  for (const animation of animations) reprendre(animation, avant[animation.id])
  const [trajet] = animations
  const image = () => ((Number(trajet.currentTime) || 0) / duree) * (n - 1)
  // le contour suit la découpe, entre deux de ses images : un écran à 120 Hz en montre deux pour une
  const entre = (i: number): Forme => {
    const u = formes[Math.min(Math.floor(i), n - 1)], v = formes[Math.min(Math.ceil(i), n - 1)], p = i % 1
    return { g: mix(u.g, v.g, p), h: mix(u.h, v.h, p), d: mix(u.d, v.d, p), b: mix(u.b, v.b, p), rh: mix(u.rh, v.rh, p), rb: mix(u.rb, v.rb, p) }
  }
  const suivre = () => {
    if (!svg.isConnected) return
    chemin.setAttribute("d", contour(entre(Math.max(0, image()))))
    requestAnimationFrame(suivre)
  }
  suivre()
  // arrêtée pour être reprise, elle laisse la place ; finie, la fenêtre reprend son état à elle
  const range = () => {
    svg.remove()
    libelle.remove()
  }
  trajet.finished.then(() => {
    range()
    cadre.classList.remove("transforme")
    if (ouvre) for (const animation of animations) animation.cancel()
  }, range)
  const etat = (): Elan => {
    const i = Math.round(image())
    const vitesse = (p: number[]) => ((a(p, i + 1) - a(p, i - 1)) / 2) * 60
    return { a: a(pa, i), d: a(pd, i), va: vitesse(pa), vd: vitesse(pd) }
  }
  return { animations, etat }
}

/** Ouvre le terminal, depuis `bouton` s’il y en a un : le bouton devient la fenêtre, et la redevient à la fermeture ;
 * d’un coup si on l’ouvre au `clavier`, ou si l’on préfère moins de mouvement. Avec `depart`, il se prépare caché dès
 * l’appui sur le bouton (le moteur, l’app, son premier écran) et ne paraît qu’au relâché, quand `depart` donne vrai :
 * le temps d’appuyer couvre celui de se préparer. Un appui abandonné (faux) le défait sans qu’on l’ait vu. */
export async function ouvrir(bouton?: HTMLElement | null, clavier = false, depart?: Promise<boolean>) {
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
  // en attendant le relâché, il est là, à sa taille (wterm s’y mesure), mais ni vu ni touché
  cadre.classList.add("attente")
  document.body.append(cadre)
  // la barre du navigateur, sur un téléphone, prend le fond de la fenêtre, qui couvre l’écran ; elle revient à la fermeture
  const barres = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].map((meta) => [meta, meta.content] as const)

  let worker: Worker | null = null
  const core = await (pret ?? moteur())
  pret = null
  const ouvert = new WTerm(surface, {
    core,
    // le DOM, pas WebGL : son fond suit --term-bg, transparent, et laisse voir le fond de la fenêtre (terminal.css)
    renderer: "dom",
    onData: (data: string) => worker?.postMessage({ type: "data", data }),
    onResize: (columns: number, rows: number) => worker?.postMessage({ type: "resize", columns, rows }),
  })
  await ouvert.init()
  term = ouvert
  enCours = false
  // au doigt, le clavier de l’écran n’apparaît pas d’office : il cacherait la moitié de l’app, qui se parcourt d’un
  // toucher (ses onglets, ses liens). Il vient quand on touche l’invite, en bas, pour taper une commande.
  // wterm garde le focus (l’app le veut, et le prend à chaque toucher) : c’est son champ qui dit au téléphone de
  // sortir son clavier ou non. Un toucher sur l’invite le sort, un toucher plus haut le range.
  const tactile = matchMedia("(hover: none), (pointer: coarse)").matches
  const champ = surface.querySelector("textarea")
  if (tactile && champ) {
    champ.inputMode = "none"
    surface.addEventListener("click", (event) => {
      const lignes = surface.querySelectorAll(".term-row")
      const haut = lignes[Math.max(0, lignes.length - 4)]?.getBoundingClientRect().top ?? 0
      const mode = event.clientY >= haut ? "text" : "none"
      if (champ.inputMode === mode) return
      // le téléphone ne relit inputmode qu’au focus
      champ.inputMode = mode
      champ.blur()
      champ.focus({ preventScroll: true })
    })
  }

  // la transformation en cours, s’il y en a une : une fermeture pendant l’ouverture la reprend d’où elle en est
  let ouverture: Transformation | null = null

  // ce que l’app écrit en premier, que la transformation attend
  let premier = () => {}
  const ecrit = new Promise<void>((fini) => (premier = fini))
  // la fenêtre paraît (ou se transforme) : fermée avant, elle s’en va d’un coup
  let montre = false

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
    if (instant || !montre) return fin()
    if (morphe) {
      cadre.classList.add("instant")
      const reprise = ["running", "paused"].includes(ouverture?.animations[0].playState ?? "") ? ouverture : null
      const { animations: [trajet] } = transformation(bouton as HTMLElement, cadre, vitre, barre, invite(surface), false, reprise)
      // le bouton revient dessous : la barre s’y resserre, et s’efface sur lui
      bouton?.style.removeProperty("visibility")
      await trajet.finished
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
    if (message.type === "out") {
      ouvert.write(message.data)
      premier()
    }
    else if (message.type === "exit") fermer(true)
    else if (message.type === "main") cadre.classList.toggle("main", message.hand)
    else if (message.type === "ouvre") {
      // un mail s’ouvre sur place, un lien dans un nouvel onglet
      if (message.url.startsWith("mailto:")) location.href = message.url
      else window.open(message.url, "_blank", "noopener")
    }
  })
  worker.postMessage({ type: "start", columns: ouvert.cols, rows: ouvert.rows, reduced: reduit })
  // le premier écran de l’app, que wterm peint d’un bloc (70 ms, un long frame) : avant le trajet, qu’il figerait
  // au départ du store ; l’invite, mesurée ensuite, est alors à sa place. Il se fait pendant qu’on appuie.
  const peint = Promise.race([
    ecrit.then(() => new Promise((fini) => requestAnimationFrame(() => requestAnimationFrame(fini)))),
    new Promise((fini) => setTimeout(fini, 400)),
  ])
  if (depart && !(await depart)) return fermer(true)
  if (ferme) return
  cadre.classList.remove("attente")
  racine.dataset.terminal = ""
  racine.style.overflow = "hidden"
  for (const [meta] of barres) meta.content = getComputedStyle(cadre).getPropertyValue("--fe-bg").trim()
  ouvert.focus()
  if (morphe && !clavier) {
    await peint
    if (ferme) return
    // la fenêtre ne change jamais d’échelle : wterm, qui se mesure avec getBoundingClientRect, compterait 950 colonnes
    ouverture = transformation(bouton as HTMLElement, cadre, vitre, barre, invite(surface), true)
  }
  montre = true
  // le bouton est devenu la fenêtre : il n’est plus dans l’en-tête tant qu’elle est ouverte
  if (bouton) bouton.style.visibility = "hidden"
  if (ouverture) cadre.classList.add("ouvert")
  else requestAnimationFrame(() => cadre.classList.add("ouvert"))
  // la fenêtre posée, on ne voit plus la page que floutée, sur ses bords : ce qui y bouge peut s’arrêter (la nuée,
  // scenes.js) ; pendant qu’elle se déroule, la page vit encore autour
  const posee = () => { if (!ferme) racine.dataset.terminal = "ouvert" }
  if (ouverture) ouverture.animations[0].finished.then(posee, () => {})
  else posee()
}
