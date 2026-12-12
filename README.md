# Osmart — boutique « L'eau pure, chez vous »

Site en HTML, CSS et JavaScript sans framework : boutique de 21 produits de filtration d'eau,
panier, commande avec paiement à la livraison (confirmée sur WhatsApp), et **tableau de bord**
pour suivre les commandes et relancer les paniers abandonnés.

Deux sites séparés, reliés entre eux :

| Site | Adresse | Pour qui |
| --- | --- | --- |
| Boutique | <https://osmart-boutique.netlify.app> | vos clients |
| Tableau de bord | <https://osmart-tableau-de-bord.netlify.app> | vous seul (mot de passe) |

La boutique enregistre les commandes ; le tableau de bord, à une autre adresse, les lit.

## Ouvrir le site en local

Double-cliquez sur `index.html`. La boutique, le panier et WhatsApp fonctionnent aussi en ouvrant
le fichier directement ; seul l'enregistrement des commandes demande Netlify.

Pour un rendu identique à la mise en ligne, lancez un petit serveur dans ce dossier :

```bash
python3 -m http.server 8080
```

puis ouvrez <http://localhost:8080>.

## Structure

```
index.html             Page d'accueil (14 sections + vitrine de la gamme)
produits.html          Boutique : quiz « Trouvez votre filtre », filtres, recherche, tri
produit.html           Fiche produit (produit.html#carafe, produit.html#douche…)
contact.html           Panier + formulaire de commande (enregistrement + WhatsApp)
mentions-legales.html  Mentions légales, confidentialité, conditions de vente
tableau-de-bord/       LE TABLEAU DE BORD (site Netlify séparé, voir config.js)
netlify/functions/     Fonction serveur de la boutique : enregistre et lit les commandes
netlify.toml           Réglages Netlify de la boutique
outils/construire.mjs  Copie les fichiers publics de la boutique dans _site
css/style.css          Tous les styles (couleurs et polices en variables en haut du fichier)
js/catalogue.js        LES PRODUITS ET LES PRIX (un seul endroit pour tout le site)
js/illustrations.js    Dessins des produits sans photo
js/boutique.js         Panier, boutique, fiche produit, quiz
js/main.js             Menu, FAQ, calculateur, galerie, compte à rebours, formulaire
js/water-ripple-button.js  Bouton « goutte d'eau » (WebGL)
js/caustics.js         Fond « caustiques » de l'appel à l'action final (WebGL 2)
images/                Images WebP optimisées, favicons, image de partage (og-image.jpg)
images/originaux/      Copies des images d'origine utilisées (non chargées par le site)
```

## Les deux sites sur Netlify

Les deux sites sont déjà créés et en ligne sur votre compte Netlify :
`osmart-boutique` et `osmart-tableau-de-bord`.

**Réglages de la boutique** (Netlify › osmart-boutique › Site configuration › Environment variables) :

| Variable | Rôle |
| --- | --- |
| `OSMART_ADMIN_PASSWORD` | mot de passe du tableau de bord ; changez-le ici quand vous voulez, puis redéployez |
| `OSMART_TABLEAU_ORIGINE` | adresse du tableau de bord autorisée à lire les commandes (`https://osmart-tableau-de-bord.netlify.app`) |

**Réglage du tableau de bord** : `tableau-de-bord/config.js` contient l'adresse de la boutique.
Si vous branchez un nom de domaine (ex. `osmart.ma`), changez l'adresse à ces deux endroits.

Les commandes sont stockées dans Netlify Blobs, sur le site de la boutique (inclus, rien à
installer). Le mot de passe n'est jamais écrit dans le code. `…/#demo` à la fin de l'adresse du
tableau de bord montre des commandes **fictives** pour essayer sans risque.

### Mettre à jour les sites automatiquement (facultatif)

Pour que chaque modification poussée sur GitHub se mette en ligne seule, reliez chaque site au
dépôt dans Netlify (**Site configuration › Build & deploy › Link repository**) :

- `osmart-boutique` : dossier de base vide (racine du dépôt) ; tout est lu dans `netlify.toml`.
- `osmart-tableau-de-bord` : **Base directory** = `tableau-de-bord`.

### Ce que fait le tableau de bord

- Chiffre d'affaires, commandes validées, panier moyen, paniers abandonnés et commandes à traiter,
  sur aujourd'hui, 7, 30, 90 jours ou tout, avec l'évolution par rapport à la période précédente.
- Graphique des commandes et des paniers abandonnés par jour (survol ou flèches du clavier,
  données aussi en tableau), produits les plus vendus, villes.
- Liste filtrable par statut, recherche par nom, téléphone, ville ou numéro.
- Fiche de chaque commande : appel, message WhatsApp pré-rédigé (confirmation, relance d'un panier
  abandonné, envoi), changement de statut (à traiter › confirmée › expédiée › livrée, ou annulée),
  note interne, historique, suppression.
- Export CSV (Excel), actualisation automatique chaque minute, alerte « Nouvelle commande ».

### Paniers abandonnés

Dès qu'un visiteur a mis un produit au panier et saisi un nom et un téléphone valides, la commande
est enregistrée en brouillon. S'il ne valide pas dans les 30 minutes, elle apparaît dans
« Paniers abandonnés » avec un bouton « Relancer sur WhatsApp ». Le formulaire l'annonce au
visiteur et la politique de confidentialité l'explique (loi 09-08).

### Tester en local avec les commandes

```bash
npm install
node outils/construire.mjs
npx netlify-cli dev --dir _site   # avec OSMART_ADMIN_PASSWORD=... dans un fichier .env
```

Pour le tableau de bord en local, copiez `js/catalogue.js` dans `tableau-de-bord/` et mettez
l'adresse locale de la boutique dans `tableau-de-bord/config.js`.

## À remplacer avant la mise en ligne

- **Produits et prix** : uniquement dans `js/catalogue.js` (nom, prix, prix barré, badge, textes,
  caractéristiques, produits associés). La boutique, les fiches, le panier, le quiz, le calculateur
  et la fonction serveur s'y mettent à jour seuls. Les 21 produits sont des **exemples** inspirés
  des prix observés au Maroc : gardez ceux que vous vendez vraiment. Pour une vraie photo,
  mettez `visuel: { photo: "images/….webp", alt: "…" }`.
- **Numéro WhatsApp, email, fin de promotion** : bloc `CONFIG` en haut de `js/main.js`.

| Élément | Valeur d'exemple | Où |
| --- | --- | --- |
| Numéro WhatsApp | `212612345678` | `CONFIG.whatsapp` + liens `https://wa.me/…` des pages |
| Email | `contact@osmart.ma` | `CONFIG.email` + pages |
| Catalogue | 21 produits d'exemple | `js/catalogue.js` ; supprimez ensuite la mention `note-exemple` de `produits.html` |
| Caractéristiques | volumes, durées, garanties | `js/catalogue.js` (champ `specs`) ; supprimez ensuite la mention `note-exemple` de `js/boutique.js` |
| Prix de l'accueil | 299 / 149 / 499 MAD | lus dans `js/catalogue.js` ; texte de secours dans les pages et données structurées (JSON-LD) de `index.html` |
| Avis clients | 6 avis d'exemple | `index.html`, section `#avis` ; supprimez ensuite la mention `note-exemple` |
| Fiche technique accueil | 3,5 L, 150 L par cartouche, etc. | `index.html`, section `#caracteristiques` ; supprimez ensuite la mention `note-exemple` |
| Coût par litre | ≈ 0,33 / 4 / < 0,01 MAD | `index.html`, section `#comparaison` |
| Réseaux sociaux | `instagram.com/osmart.ma`, etc. | pied de page des pages |
| Nom de domaine | `www.osmart.ma` | balises `canonical` et `og:` des pages, `robots.txt`, `sitemap.xml` |
| Horaires | Lundi–samedi, 9h–20h | `contact.html` |
| Mentions légales | `[RAISON SOCIALE]`, ICE, RC, CNDP, durée de conservation… | `mentions-legales.html` (passages surlignés) |

## Composants d'interface

Les composants React « Water Ripple Button » et « Caustics Background » (Kokonut UI) ont été
portés en JavaScript simple pour respecter le choix « sans framework ». Leur licence MIT est
rappelée en tête de `js/water-ripple-button.js` et `js/caustics.js`. Sans WebGL, ou avec
« réduire les animations » activé, ils s'affichent comme un bouton et un fond en dégradé classiques.
