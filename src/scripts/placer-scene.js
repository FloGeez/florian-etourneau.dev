/* La place de la scène de l’accueil, sur grand écran : elle remonte sous le texte, le fil visible sans défiler, sans que l’oiseau,
   le ballon ou l’indice ne passent sous une ligne de texte. Script classique, inséré tel quel juste après la scène (Accueil.astro) :
   la scène est placée avant le premier rendu, sans saut. Le module (scene-accueil.js) le rappelle au redimensionnement et aux polices. */
window.placerScene = function placerScene() {
  const sceneAccueil = document.querySelector('.scene-accueil'), intro = document.querySelector('.accueil .intro');
  if (innerWidth < 1000) { sceneAccueil.style.marginTop = ''; return; }
  // au-delà de 1000 px, la scène n’est jamais recadrée (scene-accueil.js) : son viewBox est celui d’origine
  const VB = { x: 0, y: 40, w: 1200 };
  sceneAccueil.style.marginTop = '0px';
  const s = sceneAccueil.getBoundingClientRect(), k = s.width / VB.w, haut0 = s.top + scrollY;
  const filY = (344 - VB.y) * k, finTexte = intro.getBoundingClientRect().bottom + scrollY;
  // où l’on voudrait le fil : juste au-dessus du bas de l’écran, jamais collé au texte
  const cible = Math.max(finTexte + 48, Math.min(innerHeight - 40, finTexte + 280));
  let haut = cible - filY;
  // l’oiseau, le ballon et l’indice (x de 640 à 1100 dans la scène) restent sous les lignes qu’ils croisent :
  // les lignes réellement écrites (nœuds texte), pas les boîtes des éléments
  const gx = (640 - VB.x) * k + s.left, dx = (1100 - VB.x) * k + s.left, zoneHaut = (95 - VB.y) * k;
  [document.querySelector('.accueil h1'), intro].forEach((el) => {
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n;
    while ((n = w.nextNode())) {
      if (!n.textContent.trim()) continue;
      const r = document.createRange(); r.selectNodeContents(n);
      for (const l of r.getClientRects()) if (l.right > gx && l.left < dx) haut = Math.max(haut, l.bottom + scrollY + 8 - zoneHaut);
    }
  });
  sceneAccueil.style.marginTop = Math.round(haut - haut0) + 'px';
};
window.placerScene();
