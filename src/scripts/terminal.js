/* Le terminal du site : un bouton >_ dans l’en-tête, à côté de la bascule de thème, et Ctrl K (⌘ K sur Mac) partout.
   Le terminal n’est chargé qu’à l’ouverture, et préchargé dès que le pointeur approche du bouton ; il se prépare dès
   qu’on appuie dessus. Il s’ouvre depuis le bouton, s’il est cliqué ; au clavier (Ctrl K, ou Entrée sur le bouton), il est là tout de suite : un geste
   qu’on répète ne s’anime pas. */
export function initTerminal() {
  const bouton = document.querySelector('.terminal-bouton');
  if (!bouton) return;
  const mac = /Mac|iPhone|iPad/.test(navigator.platform);
  bouton.title = `Un vrai terminal (${mac ? '⌘' : 'Ctrl'} K)`;

  const charger = () => import('../terminal/ouvrir.ts');
  const ouvrir = (clavier, depart) => charger().then((m) => m.ouvrir(bouton, clavier, depart));
  // Dès l’appui, il se prépare caché ; il paraît au relâché, le clic. Un appui qui ne finit pas en clic (le doigt
  // glisse, la page défile, on relâche ailleurs) le défait.
  let decider = null;
  const conclure = (oui) => { decider?.(oui); decider = null; };
  bouton.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || decider) return;
    ouvrir(false, new Promise((r) => { decider = r; }));
  });
  bouton.addEventListener('pointercancel', () => conclure(false));
  // relâché hors du bouton, pas de clic ; dessus, le clic suit, et s’il ne vient pas, l’appui n’a rien donné
  addEventListener('pointerup', (e) => {
    if (!decider) return;
    if (!bouton.contains(document.elementFromPoint(e.clientX, e.clientY))) conclure(false);
    else { const appui = decider; setTimeout(() => decider === appui && conclure(false), 1000); }
  }, true);
  // un clic venu du clavier n’a pas de position : detail vaut 0
  bouton.addEventListener('click', (e) => (decider ? conclure(true) : ouvrir(e.detail === 0)));
  bouton.addEventListener('pointerenter', charger, { once: true });
  bouton.addEventListener('focus', charger, { once: true });

  addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      ouvrir(true);
    }
  });
}
