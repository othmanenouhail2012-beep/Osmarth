# Osmart — site vitrine « L'eau pure, chez vous »

Site statique (HTML, CSS, JavaScript sans framework) pour la carafe filtrante Osmart, vendue partout au Maroc avec paiement à la livraison et commande par WhatsApp.

## Ouvrir le site en local

Double-cliquez sur `index.html`. Tout fonctionne aussi en ouvrant le fichier directement.

Pour un rendu identique à la mise en ligne, lancez un petit serveur dans ce dossier :

```bash
python3 -m http.server 8080
```

puis ouvrez <http://localhost:8080>.

## Structure

```
index.html             Page d'accueil (14 sections)
produits.html          Carafe, cartouches de rechange, pack installation
contact.html           Formulaire de commande qui ouvre WhatsApp, coordonnées
mentions-legales.html  Mentions légales, confidentialité, conditions de vente
css/style.css          Tous les styles (couleurs et polices en variables en haut du fichier)
js/main.js             Menu, FAQ, calculateur, galerie, compte à rebours, formulaire
js/water-ripple-button.js  Bouton « goutte d'eau » (WebGL)
js/caustics.js         Fond « caustiques » de l'appel à l'action final (WebGL 2)
images/                Images WebP optimisées, favicons, image de partage (og-image.jpg)
images/originaux/      Copies des images d'origine utilisées (non chargées par le site)
```

## À remplacer avant la mise en ligne

La plupart des valeurs se changent à un seul endroit : le bloc `CONFIG` en haut de `js/main.js`
(numéro WhatsApp, email, prix, prix barrés, fin de la promotion, hypothèses du calculateur).
Le HTML contient les mêmes valeurs en texte de secours, pour les visiteurs sans JavaScript et pour Google :
recherchez-les et remplacez-les aussi.

| Élément | Valeur d'exemple | Où |
| --- | --- | --- |
| Numéro WhatsApp | `212612345678` | `CONFIG.whatsapp` + liens `https://wa.me/…` dans les 4 pages |
| Email | `contact@osmart.ma` | `CONFIG.email` + pages |
| Prix | 299 / 149 / 499 MAD (barrés 399 / 597) | `CONFIG.produits` + pages + données structurées (JSON-LD) de `index.html` |
| Avis clients | 6 avis d'exemple | `index.html`, section `#avis` (commentaire « AVIS D'EXEMPLE ») ; supprimez ensuite la mention `note-exemple` |
| Fiche technique | 3,5 L, 150 L par cartouche, etc. | `index.html`, section `#caracteristiques` ; supprimez ensuite la mention `note-exemple` |
| Coût par litre | ≈ 0,33 / 4 / < 0,01 MAD | `index.html`, section `#comparaison` |
| Réseaux sociaux | `instagram.com/osmart.ma`, etc. | pied de page des 4 pages |
| Nom de domaine | `www.osmart.ma` | balises `canonical` et `og:` des pages, `robots.txt`, `sitemap.xml` |
| Horaires | Lundi–samedi, 9h–20h | `contact.html` |
| Mentions légales | `[RAISON SOCIALE]`, ICE, RC… | `mentions-legales.html` (passages surlignés) |

## Composants d'interface

Les composants React « Water Ripple Button » et « Caustics Background » (Kokonut UI) ont été
portés en JavaScript simple pour respecter le choix « sans framework ». Leur licence MIT est
rappelée en tête de `js/water-ripple-button.js` et `js/caustics.js`. Sans WebGL, ou avec
« réduire les animations » activé, ils s'affichent comme un bouton et un fond en dégradé classiques.
