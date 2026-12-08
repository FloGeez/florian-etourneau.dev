/* Le terminal du site : un bouton >_ dans l’en-tête, à côté de la bascule de thème, et Ctrl K (⌘ K sur Mac) partout.
   Le terminal n’est chargé qu’à l’ouverture, et préchargé dès que le pointeur approche du bouton. Il s’ouvre depuis
   le bouton. */
export function initTerminal() {
  const bouton = document.querySelector('.terminal-bouton');
  if (!bouton) return;
  const mac = /Mac|iPhone|iPad/.test(navigator.platform);
  bouton.title = `Un vrai terminal (${mac ? '⌘' : 'Ctrl'} K)`;

  const charger = () => import('../terminal/ouvrir.ts');
  const ouvrir = () => charger().then((m) => m.ouvrir(bouton));
  bouton.addEventListener('click', ouvrir);
  bouton.addEventListener('pointerenter', charger, { once: true });
  bouton.addEventListener('focus', charger, { once: true });

  addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      ouvrir();
    }
  });
}
