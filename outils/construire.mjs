/* ==========================================================================
   OSMART — Prépare le dossier publié de la BOUTIQUE (_site)
   --------------------------------------------------------------------------
   Copie seulement ce que les clients doivent voir : les pages, css, js et
   images. Le tableau de bord (tableau-de-bord/), le code serveur, le README
   et les photos d'origine ne sont PAS publiés avec la boutique.
   Lancé automatiquement par Netlify (voir netlify.toml).
   ========================================================================== */
import { cpSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";

const racine = new URL("..", import.meta.url).pathname;
const sortie = join(racine, "_site");
const fichiers = ["robots.txt", "sitemap.xml", "site.webmanifest"];
const dossiers = ["css", "js"];

rmSync(sortie, { recursive: true, force: true });
mkdirSync(sortie, { recursive: true });

for (const nom of readdirSync(racine)) {
  if (nom.endsWith(".html") || fichiers.includes(nom)) cpSync(join(racine, nom), join(sortie, nom));
}
for (const dossier of dossiers) cpSync(join(racine, dossier), join(sortie, dossier), { recursive: true });

// Images : seulement les fichiers du premier niveau (pas images/originaux)
mkdirSync(join(sortie, "images"));
for (const nom of readdirSync(join(racine, "images"))) {
  const chemin = join(racine, "images", nom);
  if (statSync(chemin).isFile()) cpSync(chemin, join(sortie, "images", nom));
}

console.log("Boutique prête dans _site/");
