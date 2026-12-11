/* Copier l’adresse — le ballon rebondit et trace la coche. Sans presse-papiers, l’adresse est sélectionnée. */
export function initCopier() {
  const copier = document.getElementById('copier'), adresse = document.getElementById('adresse'), statut = document.getElementById('statut-copie');
  const libelle = copier.querySelector('span');
  let minuterieCopie = 0;
  const confirmer = (texte) => {
    clearTimeout(minuterieCopie);
    copier.classList.remove('copie'); void copier.offsetWidth; copier.classList.add('copie'); copier.parentNode.classList.add('copie-ok');
    libelle.textContent = texte; statut.textContent = texte === 'Copié' ? 'Adresse copiée' : 'Adresse sélectionnée';
    minuterieCopie = setTimeout(() => { copier.classList.remove('copie'); copier.parentNode.classList.remove('copie-ok'); libelle.textContent = 'Copier'; statut.textContent = ''; }, 2400);
  };
  initNpx();
  copier.addEventListener('click', () => {
    const repli = () => { const sel = getSelection(), r = document.createRange(); r.selectNodeContents(adresse); sel.removeAllRanges(); sel.addRange(r); confirmer('Sélectionnée'); };
    try { navigator.clipboard.writeText(adresse.textContent.trim()).then(() => confirmer('Copié'), repli); } catch (err) { repli(); }
  });
}

/* Copier la commande de la carte de visite (cli/) — l'invite devient une coche, le temps de la lire. */
function initNpx() {
  const npx = document.getElementById('npx'), statut = document.getElementById('statut-npx');
  if (!npx) return;
  const commande = npx.querySelector('code');
  let minuterie = 0;
  npx.addEventListener('click', () => {
    const fait = (texte) => {
      clearTimeout(minuterie);
      npx.classList.add('copie'); statut.textContent = texte;
      minuterie = setTimeout(() => { npx.classList.remove('copie'); statut.textContent = ''; }, 2000);
    };
    const repli = () => { const sel = getSelection(), r = document.createRange(); r.selectNodeContents(commande); sel.removeAllRanges(); sel.addRange(r); fait('Commande sélectionnée'); };
    try { navigator.clipboard.writeText(commande.textContent.trim()).then(() => fait('Commande copiée'), repli); } catch (err) { repli(); }
  });
}
