# Osmart — boutique « L'eau pure, chez vous »

Site en HTML, CSS et JavaScript sans framework : boutique de 21 produits de filtration d'eau,
panier, commande avec paiement à la livraison (confirmée sur WhatsApp), **comptes clients** avec
suivi de commande, **application livreur** avec alertes et itinéraire, et **tableau de bord**
pour suivre les commandes, les livreurs et relancer les paniers abandonnés.

Trois sites séparés, reliés entre eux :

| Site | Adresse | Pour qui |
| --- | --- | --- |
| Boutique | <https://osmart-boutique.netlify.app> | vos clients (compte : `compte.html`) |
| Tableau de bord | <https://osmart-tableau-de-bord.netlify.app> | vous seul (mot de passe) |
| Application livreur | <https://osmart-livreur.netlify.app> | vos livreurs (numéro + code) |

La boutique enregistre les commandes et les comptes ; le tableau de bord et l'application livreur,
chacun à son adresse, passent par elle.

### Le parcours d'une commande

1. Le client commande (avec ou sans compte). Avec un compte, ses coordonnées sont déjà remplies
   et il peut partager sa position GPS en un geste.
2. Tous les livreurs actifs reçoivent une alerte « Nouvelle commande · Ville » sur leur téléphone.
3. Le premier qui touche « Prendre la commande » la reçoit (les autres ne peuvent plus la prendre).
   Il voit l'adresse, le téléphone du client, et ouvre l'itinéraire dans Google Maps ou Waze.
4. Le client voit dans « Mon compte » : reçue › confirmée › en livraison › livrée, avec le prénom
   et le numéro du livreur.
5. Le livreur touche « Livrée · X MAD encaissés ». Le tableau de bord suit tout en direct.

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
compte.html            Mon compte : connexion, inscription, suivi des commandes
tableau-de-bord/       LE TABLEAU DE BORD (site Netlify séparé, voir config.js)
livreur/               L'APPLICATION LIVREUR (site Netlify séparé, installable, voir config.js)
netlify/functions/     Fonctions serveur de la boutique :
                         commandes.mjs  enregistre et lit les commandes, prévient les livreurs
                         compte.mjs     comptes clients (inscription, connexion, suivi)
                         livreur.mjs    application livreur (commandes, prendre, livrée, alertes)
                         livreurs.mjs   gestion des livreurs depuis le tableau de bord
netlify/lib/           Outils partagés par les fonctions (jetons signés, alertes push)
netlify.toml           Réglages Netlify de la boutique
outils/construire.mjs  Copie les fichiers publics de la boutique dans _site
css/style.css          Tous les styles (couleurs et polices en variables en haut du fichier)
js/catalogue.js        LES PRODUITS ET LES PRIX (un seul endroit pour tout le site)
js/illustrations.js    Dessins des produits sans photo
js/boutique.js         Panier, boutique, fiche produit, quiz
js/compte.js           Compte client, suivi, position GPS, création de compte après commande
js/main.js             Menu, FAQ, calculateur, galerie, compte à rebours, formulaire
js/water-ripple-button.js  Bouton « goutte d'eau » (WebGL)
js/caustics.js         Fond « caustiques » de l'appel à l'action final (WebGL 2)
images/                Images WebP optimisées, favicons, image de partage (og-image.jpg)
images/originaux/      Copies des images d'origine utilisées (non chargées par le site)
```

## Les trois sites sur Netlify

Les trois sites sont créés et en ligne sur votre compte Netlify :
`osmart-boutique`, `osmart-tableau-de-bord` et `osmart-livreur`.

**Réglages de la boutique** (Netlify › osmart-boutique › Site configuration › Environment variables) :

| Variable | Rôle |
| --- | --- |
| `OSMART_ADMIN_PASSWORD` | mot de passe du tableau de bord ; changez-le ici quand vous voulez, puis redéployez |
| `OSMART_TABLEAU_ORIGINE` | adresse du tableau de bord autorisée à lire les commandes (`https://osmart-tableau-de-bord.netlify.app`) |
| `OSMART_LIVREUR_ORIGINE` | adresse de l'application livreur (`https://osmart-livreur.netlify.app`) |
| `OSMART_SECRET` | longue clé au hasard (32 caractères ou plus) qui signe les connexions des clients et des livreurs. La changer déconnecte tout le monde |
| `OSMART_VAPID_PUBLIC` et `OSMART_VAPID_PRIVATE` | clés des alertes sur téléphone (`npx web-push generate-vapid-keys`) |
| `OSMART_VAPID_SUJET` | facultatif : `mailto:` de contact envoyé avec les alertes |

**Réglages des deux autres sites** : `tableau-de-bord/config.js` et `livreur/config.js`
contiennent l'adresse de la boutique (et celle de l'application livreur pour le tableau de bord).
Si vous branchez un nom de domaine (ex. `osmart.ma`), changez l'adresse dans ces fichiers et dans
les variables `…_ORIGINE` de la boutique.

Les commandes, les comptes et les livreurs sont stockés dans Netlify Blobs, sur le site de la
boutique (inclus, rien à installer). Les mots de passe des clients et les codes des livreurs sont
enregistrés chiffrés (scrypt). Aucun mot de passe ni clé n'est écrit dans le code. `…/#demo` à la fin de l'adresse du
tableau de bord montre des commandes **fictives** pour essayer sans risque.

### Mettre à jour les sites automatiquement (facultatif)

Pour que chaque modification poussée sur GitHub se mette en ligne seule, reliez chaque site au
dépôt dans Netlify (**Site configuration › Build & deploy › Link repository**) :

- `osmart-boutique` : dossier de base vide (racine du dépôt) ; tout est lu dans `netlify.toml`.
- `osmart-tableau-de-bord` : **Base directory** = `tableau-de-bord`.
- `osmart-livreur` : **Base directory** = `livreur`.

### Ce que fait le tableau de bord

- Chiffre d'affaires, commandes validées, panier moyen, paniers abandonnés et commandes à traiter,
  sur aujourd'hui, 7, 30, 90 jours ou tout, avec l'évolution par rapport à la période précédente.
- Graphique des commandes et des paniers abandonnés par jour (survol ou flèches du clavier,
  données aussi en tableau), produits les plus vendus, villes.
- Liste filtrable par statut, recherche par nom, téléphone, ville ou numéro.
- Fiche de chaque commande : appel, message WhatsApp pré-rédigé (confirmation, relance d'un panier
  abandonné, envoi), position GPS du client sur Google Maps, livreur en charge, changement de
  statut (à traiter › confirmée › en livraison › livrée, ou annulée), note interne, historique,
  suppression.
- **Livreurs** (bouton camion en haut) : ajouter un livreur (nom + téléphone), son code à 6 chiffres
  s'affiche une fois avec un bouton « Envoyer par WhatsApp » qui lui envoie le code et le lien de
  l'application ; nouveau code, désactiver, supprimer ; qui a activé les alertes, nombre de
  livraisons. Sur une commande pas encore prise : « Prévenir un livreur sur WhatsApp ».
- Export CSV (Excel), actualisation automatique chaque minute, alerte « Nouvelle commande ».

### Application livreur

- Le livreur ouvre le lien reçu, se connecte avec son numéro et son code, puis touche
  « Activer les alertes ». **Sur iPhone**, il faut d'abord l'ajouter à l'écran d'accueil
  (Partager › Sur l'écran d'accueil) et l'ouvrir de là : Apple n'envoie les alertes qu'à ce
  moment-là (iOS 16.4 ou plus récent). Sur Android, les alertes marchent directement.
- Onglets « Disponibles », « En cours », « Livrées » (avec le total encaissé du jour),
  actualisation toutes les 20 secondes et bip quand une commande arrive pendant que l'appli est
  ouverte.
- Commande en cours : Google Maps, Waze, Appeler, WhatsApp, « Livrée », ou « rendre la commande »
  si le livreur ne peut pas la livrer (les autres livreurs sont alors prévenus).

### Comptes clients

Sur `compte.html` : inscription avec nom, téléphone et mot de passe, connexion, liste des
commandes avec leur avancement et le livreur, modification des coordonnées. Un client qui commande
sans compte peut en créer un juste après, depuis la confirmation : sa commande y est rattachée.
Il n'y a pas de vérification du numéro par SMS.

### Paniers abandonnés

Dès qu'un visiteur a mis un produit au panier et saisi un nom et un téléphone valides, la commande
est enregistrée en brouillon. S'il ne valide pas dans les 30 minutes, elle apparaît dans
« Paniers abandonnés » avec un bouton « Relancer sur WhatsApp ». Le formulaire l'annonce au
visiteur et la politique de confidentialité l'explique (loi 09-08).

### Tester en local avec les commandes

```bash
npm install
node outils/construire.mjs
npx netlify-cli dev --dir _site   # avec les variables ci-dessus dans un fichier .env
```

Pour le tableau de bord en local, copiez `js/catalogue.js` dans `tableau-de-bord/` et mettez
l'adresse locale de la boutique dans `tableau-de-bord/config.js`. Même chose pour
`livreur/config.js`. Mettez les adresses locales de ces deux sites dans `OSMART_TABLEAU_ORIGINE`
et `OSMART_LIVREUR_ORIGINE`.

## À remplacer avant la mise en ligne

- **Produits et prix** : uniquement dans `js/catalogue.js` (nom, prix, prix barré, badge, textes,
  caractéristiques, produits associés). La boutique, les fiches, le panier, le quiz, le calculateur
  et la fonction serveur s'y mettent à jour seuls. Les 21 produits sont des **exemples** inspirés
  des prix observés au Maroc : gardez ceux que vous vendez vraiment. Pour une vraie photo,
  mettez `visuel: { photo: "images/….webp", alt: "…" }`.
- **Numéro WhatsApp, email, fin de promotion** : bloc `CONFIG` en haut de `js/main.js`.

| Élément | Valeur d'exemple | Où |
| --- | --- | --- |
| Numéro WhatsApp | `212612345678` | `CONFIG.whatsapp` + liens `https://wa.me/…` des pages + `livreur/config.js` |
| Email | `contact@osmart.ma` | `CONFIG.email` + pages |
| Catalogue | 21 produits d'exemple | `js/catalogue.js` ; supprimez ensuite la mention `note-exemple` de `produits.html` |
| Caractéristiques | volumes, durées, garanties | `js/catalogue.js` (champ `specs`) ; supprimez ensuite la mention `note-exemple` de `js/boutique.js` |
| Prix de l'accueil | 299 / 149 / 499 MAD | lus dans `js/catalogue.js` ; texte de secours dans les pages et données structurées (JSON-LD) de `index.html` |
| Avis clients | 6 avis d'exemple | `index.html`, section `#avis` ; supprimez ensuite la mention `note-exemple` |
| Fiche technique accueil | 3,5 L, 150 L par cartouche, etc. | `index.html`, section `#caracteristiques` ; supprimez ensuite la mention `note-exemple` |
| Coût par litre | ≈ 0,33 / 4 / < 0,01 MAD | `index.html`, section `#comparaison` |
| Réseaux sociaux | `instagram.com/osmart.ma`, etc. | pied de page des pages |
| Adresse du site | `https://osmart-boutique.netlify.app` (à changer si vous prenez un nom de domaine, ex. `osmart.ma`) | balises `canonical` et `og:` des pages, `robots.txt`, `sitemap.xml` |
| Horaires | Lundi–samedi, 9h–20h | `contact.html` |
| Mentions légales | `[RAISON SOCIALE]`, ICE, RC, CNDP, durée de conservation… | `mentions-legales.html` (passages surlignés) |

## Apparaître sur Google

1. Ouvrez <https://search.google.com/search-console> avec votre compte Google.
2. « Ajouter une propriété » › **Préfixe de l'URL** › `https://osmart-boutique.netlify.app/`.
3. Choisissez la méthode **Balise HTML** et copiez le code `content="…"`. Il se colle dans
   `index.html`, à la place de la ligne `google-site-verification` (commentée), puis on republie.
4. Touchez « Valider », puis menu **Sitemaps** › ajoutez `sitemap.xml`.
5. « Inspection de l'URL » › collez l'adresse du site › **Demander l'indexation**.

Comptez quelques jours à quelques semaines. Un nom de domaine à vous (ex. `osmart.ma`) et une
fiche **Google Business Profile** aident beaucoup à sortir en premier sur « Osmart ».

## Composants d'interface

Les composants React « Water Ripple Button » et « Caustics Background » (Kokonut UI) ont été
portés en JavaScript simple pour respecter le choix « sans framework ». Leur licence MIT est
rappelée en tête de `js/water-ripple-button.js` et `js/caustics.js`. Sans WebGL, ou avec
« réduire les animations » activé, ils s'affichent comme un bouton et un fond en dégradé classiques.
