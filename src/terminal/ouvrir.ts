/* Ouvre le terminal : tout l’écran, où le moteur de Ghostty en wasm
 * (@wterm/ghostty) peint ce qu’écrit l’app tui, qui tourne dans un worker (worker.ts). Chargé à la demande : rien de
 * tout ça ne pèse sur la page tant qu’on ne l’a pas ouvert. Échap, ✕ ou exit le referme, et le focus revient où il
 * était ; derrière, la page ne défile plus. */
import { WTerm } from "@wterm/dom"
import { GhosttyCore } from "@wterm/ghostty"
import "@wterm/dom/css"
import "./terminal.css"

let term: WTerm | null = null
// pendant qu'il s'ouvre : un second Ctrl K n'en ouvre pas un autre
let enCours = false

/** Ouvre le terminal, depuis `bouton` s’il y en a un : la fenêtre en sort, et y rentre à la fermeture. */
export async function ouvrir(bouton?: Element | null) {
  if (term) return term.focus()
  if (enCours) return
  enCours = true
  const racine = document.documentElement
  const avant = document.activeElement as HTMLElement | null
  const cadre = document.createElement("div")
  cadre.className = "terminal"
  cadre.setAttribute("role", "dialog")
  cadre.setAttribute("aria-label", "Terminal")
  cadre.setAttribute("aria-modal", "true")
  const ecran = document.createElement("div")
  cadre.append(ecran)
  const place = bouton?.getBoundingClientRect()
  if (place?.width) {
    const depuis = [place.top, innerWidth - place.right, innerHeight - place.bottom, place.left]
    cadre.style.setProperty("--depuis", depuis.map((v) => `${Math.round(v)}px`).join(" "))
  }
  document.body.append(cadre)
  racine.dataset.terminal = ""
  racine.style.overflow = "hidden"

  let worker: Worker | null = null
  const core = await GhosttyCore.load({ foregroundColor: "#F2EEF7", backgroundColor: "#0D0912" })
  const ouvert = new WTerm(ecran, {
    core,
    renderer: "webgl",
    onData: (data: string) => worker?.postMessage({ type: "data", data }),
    onResize: (columns: number, rows: number) => worker?.postMessage({ type: "resize", columns, rows }),
  })
  await ouvert.init()
  term = ouvert
  enCours = false

  function fermer() {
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
    cadre.addEventListener("transitionend", fin, { once: true })
    setTimeout(fin, 600)
  }

  worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" })
  worker.addEventListener("message", (event: MessageEvent) => {
    const message = event.data
    if (message.type === "out") ouvert.write(message.data)
    else if (message.type === "exit") fermer()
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
