// @ts-check
import { defineConfig, envField } from 'astro/config';
import vercel from '@astrojs/vercel';
import { cpSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';

// Les favicons viennent du paquet etourneau : recopiés dans public/favicon (ignoré par git) au lancement du dev et du build.
const favicons = {
  name: 'favicons',
  hooks: {
    'astro:config:setup': () => {
      const source = dirname(createRequire(import.meta.url).resolve('etourneau/favicon/favicon.svg'));
      cpSync(source, 'public/favicon', { recursive: true, filter: (f) => !f.endsWith('.html') });
    },
  },
};

// Le terminal (src/terminal) fait tourner tui dans un worker, qui n'a pas de node:fs : tui n'y écrit qu'au descripteur
// du terminal, pour le collage. Un module vide le remplace, dans le worker seulement.
const sansFs = {
  name: 'sans-fs',
  enforce: 'pre',
  resolveId: (id) => (id === 'node:fs' ? '\0sans-fs' : null),
  load: (id) => (id === '\0sans-fs' ? 'export const writeSync = () => {};' : null),
};

// Le site reste statique ; seule la route /api/contact tourne côté serveur (fonction Vercel).
export default defineConfig({
  site: 'https://florian-etourneau.dev',
  adapter: vercel(),
  integrations: [favicons],
  // Le build écrit dans .vercel/ : le serveur de dev ne doit pas recharger la page pour autant.
  // Le worker du terminal charge tui et la nuée à la demande : il lui faut des modules ES.
  // Le terminal n'est chargé qu'à l'approche de son bouton : ses dépendances sont préparées dès le lancement du dev,
  // sinon Vite les découvre en retard, les reprépare et la page garde des liens périmés (504 Outdated Optimize Dep).
  vite: {
    server: { watch: { ignored: ['**/.vercel/**'] } },
    optimizeDeps: { include: ['@wterm/dom', '@wterm/ghostty', 'tui', 'opentype.js/dist/opentype.mjs'] },
    worker: { format: 'es', plugins: () => [sansFs] },
  },
  env: {
    schema: {
      // Clé API Resend, à déclarer dans Vercel (Settings → Environment Variables) et dans .env en local.
      RESEND_API_KEY: envField.string({ context: 'server', access: 'secret', optional: true }),
      // Anti-robot du formulaire (ALTCHA) : une clé secrète qu’on invente, pour signer les défis.
      // Facultative : sans elle, la vérification est ignorée en production ; en local, une clé de développement sert.
      ALTCHA_HMAC_KEY: envField.string({ context: 'server', access: 'secret', optional: true }),
    },
  },
});
