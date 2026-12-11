/* La scène de l’accueil : le fil, l’oiseau et le panier. Son cadrage, sa place sous le texte, et le moment où l’oiseau s’envole.
   Partagée par la nuée (le fil), le tir et l’envol. */

// La scène, en unités du viewBox : le fil (Y0, flèche SAG), l’oiseau (BX), le panier (HX)
export const G = {"W": 1200, "Y0": 340, "SAG": 10, "BX": 720, "HX": 1030, "K": 0.95};

export function initSceneAccueil() {
  const scene = document.querySelector('.scene'), sceneAccueil = document.querySelector('.scene-accueil');
  /* Sur petit écran, on recadre la scène sur l’oiseau et le panier : tout est deux fois plus grand, le jeu devient jouable. */
  const VB = { x: 0, y: 40, w: 1200, h: 330 };
  const cadrer = () => {
    const serre = innerWidth < 700;
    Object.assign(VB, serre ? { x: 590, y: 40, w: 610, h: 330 } : { x: 0, y: 40, w: 1200, h: 330 });
    scene.setAttribute('viewBox', `${VB.x} ${VB.y} ${VB.w} ${VB.h}`);
    sceneAccueil.style.setProperty('--poteau-x', ((1089.4 - VB.x) / VB.w * 100).toFixed(2) + '%');
    sceneAccueil.style.setProperty('--panneau-bas', ((1 - (77.8 - VB.y) / VB.h) * 100).toFixed(2) + '%');
  };
  cadrer(); addEventListener('resize', cadrer);
  // Sur grand écran, la scène remonte sous le texte : placée avant le premier rendu (placer-scene.js, en ligne dans Accueil.astro),
  // puis de nouveau quand la page change de largeur ou que les polices arrivent
  addEventListener('resize', window.placerScene);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(window.placerScene);
  // L’oiseau ne s’envole que lorsque sa scène commence à sortir par le haut
  const seuilEnvol = () => { const r = scene.getBoundingClientRect(); return Math.max(innerHeight * 0.2, r.top + scrollY + r.height * 0.45 - innerHeight * 0.3); };
  return { scene, VB, seuilEnvol };
}
