/* ==========================================================================
   OSMART — Catalogue des produits
   --------------------------------------------------------------------------
   C'est ICI que se trouvent tous les produits et tous les prix du site
   (boutique, fiches produit, panier, formulaire de commande, calculateur).
   Le même fichier est lu par la fonction serveur qui enregistre les
   commandes : les totaux du tableau de bord sont donc toujours justes.

   [À REMPLACER] Les produits, descriptions, caractéristiques et prix
   ci-dessous sont des EXEMPLES inspirés des prix observés au Maroc.
   Gardez seulement ce que vous vendez vraiment, et adaptez les textes.

   Champs d'un produit :
     id          identifiant court (lettres, chiffres, tirets) — ne pas changer
                 une fois des commandes enregistrées
     nom         nom complet (fiche, panier, message WhatsApp)
     court       nom court (listes déroulantes, cartes compactes)
     categorie   une des catégories ci-dessous
     prix        prix de vente en MAD
     prixBarre   ancien prix barré (ou null)
     badge       petite étiquette (« Best-seller »…) ou null
     visuel      { photo, alt } pour une vraie photo (detouree: true si fond blanc),
                 sinon { dessin }
                 (illustration dessinée par js/illustrations.js)
     atout       argument chiffré affiché sur la carte
     resume      une phrase pour la carte produit
     description paragraphe de la fiche produit
     points      avantages en liste
     specs       caractéristiques [libellé, valeur]
     contenu     pour un pack : [[id, quantité], …]
     associes    produits proposés en complément
     pour        mots-clés utilisés par le quiz « Trouvez votre filtre »
   ========================================================================== */
(function (racine) {
  "use strict";

  // accroche = phrase affichée sous le titre de la catégorie dans la boutique
  var CATEGORIES = [
    { id: "carafes", nom: "Carafes & fontaines", court: "Carafes", accroche: "L'eau filtrée toujours prête au réfrigérateur, du studio à la grande famille." },
    { id: "packs", nom: "Packs économiques", court: "Packs", accroche: "Les bons assortiments, moins chers que les produits achetés séparément." },
    { id: "robinet", nom: "Robinet & évier", court: "Robinet", accroche: "L'eau filtrée directement au robinet de la cuisine." },
    { id: "douche", nom: "Douche", court: "Douche", accroche: "Moins de chlore et de calcaire sur la peau et les cheveux." },
    { id: "nomade", nom: "Nomade", court: "Nomade", accroche: "Au bureau, à l'école ou en voyage, sans acheter de bouteille." },
    { id: "cartouches", nom: "Cartouches de rechange", court: "Cartouches", accroche: "Toutes les recharges, pour ne jamais être à court." },
    { id: "accessoires", nom: "Accessoires", court: "Accessoires", accroche: "Pour mesurer, entretenir et servir votre eau pure." },
  ];

  var PRODUITS = [
    /* ----------------------------- Carafes ----------------------------- */
    {
      id: "carafe",
      nom: "Carafe filtrante Osmart 3,5 L",
      court: "Carafe filtrante 3,5 L",
      categorie: "carafes",
      prix: 299,
      prixBarre: 399,
      badge: "Best-seller",
      visuel: { photo: "images/carafe-osmart-produit.webp", detouree: true, alt: "Carafe filtrante Osmart 3,5 L avec sa cartouche, sur fond blanc" },
      atout: "≈ 0,33 MAD le litre filtré",
      resume: "Notre carafe signature : 2 litres d'eau filtrée, fraîche et légère, toujours prête au réfrigérateur.",
      description: "La carafe qui remplace les packs de bouteilles. Remplissez-la au robinet : la cartouche réduit le chlore, le calcaire et les impuretés pendant que l'eau s'écoule. Son couvercle à clapet se remplit sans être retiré et son indicateur rappelle quand changer la cartouche.",
      points: ["3,5 L au total, dont 2 L d'eau filtrée", "1 cartouche incluse (≈ 1 mois)", "Plastique alimentaire sans BPA", "Garantie 2 ans"],
      specs: [["Capacité totale", "3,5 litres"], ["Eau filtrée", "2 litres par remplissage"], ["Filtration", "Micro-filtre + charbon actif + résine anti-calcaire"], ["Durée d'une cartouche", "150 litres (≈ 1 mois)"], ["Dimensions", "27 × 11 × 26 cm"], ["Garantie", "2 ans"]],
      associes: ["cartouches", "cartouches-6", "verres", "testeur"],
      pour: ["boire", "foyer-3", "budget-1"],
    },
    {
      id: "carafe-mini",
      nom: "Carafe filtrante Osmart Mini 2,4 L",
      court: "Carafe Mini 2,4 L",
      categorie: "carafes",
      prix: 219,
      prixBarre: 279,
      badge: "Nouveau",
      visuel: { dessin: "carafe-mini" },
      atout: "Tient dans la porte du réfrigérateur",
      resume: "Compacte et légère, idéale pour une ou deux personnes, au bureau ou en studio.",
      description: "Toute la filtration Osmart dans un format fin qui se glisse dans la porte du réfrigérateur. Elle utilise les mêmes cartouches que la carafe 3,5 L : un seul modèle de recharge à acheter.",
      points: ["2,4 L au total, dont 1,2 L d'eau filtrée", "Compatible avec toutes les cartouches Osmart", "1 cartouche incluse", "Garantie 2 ans"],
      specs: [["Capacité totale", "2,4 litres"], ["Eau filtrée", "1,2 litre par remplissage"], ["Cartouche", "Cartouche Osmart standard"], ["Dimensions", "25 × 9 × 24 cm"], ["Garantie", "2 ans"]],
      associes: ["cartouches", "gourde", "kit-entretien"],
      pour: ["boire", "foyer-1", "budget-1"],
    },
    {
      id: "carafe-verre",
      nom: "Carafe filtrante Osmart Verre 2,5 L",
      court: "Carafe Verre 2,5 L",
      categorie: "carafes",
      prix: 389,
      prixBarre: null,
      badge: "Design",
      visuel: { dessin: "carafe-verre" },
      atout: "Corps en verre, belle sur la table",
      resume: "Une carafe en verre et poignée bois, assez belle pour passer du réfrigérateur à la table.",
      description: "Pour celles et ceux qui préfèrent le verre au plastique. Le corps en verre résistant ne garde ni goût ni odeur, et l'entonnoir accueille les cartouches Osmart standard.",
      points: ["Corps en verre borosilicate", "Poignée effet bois", "Compatible avec les cartouches Osmart", "Corps lavable au lave-vaisselle (hors cartouche)"],
      specs: [["Capacité totale", "2,5 litres"], ["Eau filtrée", "1,4 litre par remplissage"], ["Matériaux", "Verre borosilicate, plastique alimentaire sans BPA"], ["Garantie", "2 ans"]],
      associes: ["cartouches", "verres", "kit-entretien"],
      pour: ["boire", "foyer-1", "budget-2"],
    },
    {
      id: "fontaine",
      nom: "Fontaine filtrante Osmart 8 L",
      court: "Fontaine 8 L",
      categorie: "carafes",
      prix: 549,
      prixBarre: 649,
      badge: "Grande famille",
      visuel: { dessin: "fontaine" },
      atout: "5 L d'eau filtrée au robinet",
      resume: "Une réserve de 5 litres d'eau filtrée avec robinet, pour les grandes familles.",
      description: "Posée sur le plan de travail ou dans le réfrigérateur, la fontaine sert l'eau filtrée au robinet, sans soulever de carafe. Parfaite pour les familles nombreuses et le thé de toute la journée.",
      points: ["8 L au total, dont 5 L d'eau filtrée", "Robinet intégré, anti-goutte", "1 cartouche fontaine incluse (≈ 1 mois)", "Garantie 2 ans"],
      specs: [["Capacité totale", "8 litres"], ["Eau filtrée", "5 litres par remplissage"], ["Cartouche", "Cartouche fontaine Osmart (250 L)"], ["Dimensions", "33 × 17 × 28 cm"], ["Garantie", "2 ans"]],
      associes: ["cartouches-fontaine", "testeur", "verres"],
      pour: ["boire", "foyer-5", "budget-2"],
    },

    /* ---------------------------- Cartouches --------------------------- */
    {
      id: "cartouches",
      nom: "Lot de 3 cartouches Osmart",
      court: "3 cartouches",
      categorie: "cartouches",
      prix: 149,
      prixBarre: null,
      badge: null,
      visuel: { dessin: "cartouches" },
      atout: "≈ 3 mois d'eau pure",
      resume: "Trois cartouches de 150 L, compatibles avec toutes les carafes Osmart.",
      description: "Chaque cartouche réunit un micro-filtre, du charbon actif et une résine anti-calcaire. Elle se change en 10 secondes, sans outil. Emballage individuel hermétique.",
      points: ["3 cartouches de 150 L chacune", "Micro-filtre, charbon actif, résine anti-calcaire", "Emballage individuel hermétique", "Se change en 10 secondes"],
      specs: [["Contenu", "3 cartouches"], ["Durée", "150 litres ou ≈ 1 mois chacune"], ["Compatibilité", "Carafe 3,5 L, Mini, Verre"]],
      associes: ["carafe", "kit-entretien"],
      pour: ["recharge"],
    },
    {
      id: "cartouches-6",
      nom: "Lot de 6 cartouches Osmart",
      court: "6 cartouches",
      categorie: "cartouches",
      prix: 269,
      prixBarre: 298,
      badge: "Économique",
      visuel: { dessin: "cartouches", quantite: 6 },
      atout: "≈ 6 mois · 45 MAD la cartouche",
      resume: "Six mois de tranquillité au meilleur prix par cartouche.",
      description: "Le format malin pour ne plus y penser : six cartouches Osmart, soit environ six mois d'eau filtrée pour une famille.",
      points: ["6 cartouches de 150 L chacune", "Le meilleur prix par cartouche", "Compatibles avec toutes les carafes Osmart"],
      specs: [["Contenu", "6 cartouches"], ["Durée", "≈ 6 mois"], ["Compatibilité", "Carafe 3,5 L, Mini, Verre"]],
      associes: ["carafe", "carafe-mini"],
      pour: ["recharge"],
    },
    {
      id: "cartouches-fontaine",
      nom: "Cartouches fontaine 8 L (lot de 2)",
      court: "2 cartouches fontaine",
      categorie: "cartouches",
      prix: 159,
      prixBarre: null,
      badge: null,
      visuel: { dessin: "cartouches-fontaine" },
      atout: "250 L par cartouche",
      resume: "Deux grandes cartouches pour la fontaine filtrante 8 L.",
      description: "Des cartouches grand format, pensées pour le débit de la fontaine 8 L. Chacune filtre environ 250 litres.",
      points: ["2 cartouches de 250 L", "Pour la fontaine Osmart 8 L", "Emballage individuel hermétique"],
      specs: [["Contenu", "2 cartouches"], ["Durée", "250 litres chacune"], ["Compatibilité", "Fontaine 8 L"]],
      associes: ["fontaine"],
      pour: ["recharge"],
    },

    /* ------------------------- Robinet & évier ------------------------- */
    {
      id: "filtre-robinet",
      nom: "Filtre sur robinet Osmart Clip",
      court: "Filtre robinet Clip",
      categorie: "robinet",
      prix: 189,
      prixBarre: 229,
      badge: null,
      visuel: { dessin: "robinet" },
      atout: "Se pose en 2 minutes, sans outil",
      resume: "L'eau filtrée directement au robinet de la cuisine, pour boire, cuisiner et préparer le thé.",
      description: "Le filtre se visse sur la plupart des robinets grâce aux adaptateurs fournis. Un levier passe de l'eau filtrée à l'eau normale pour la vaisselle, afin de ménager la cartouche.",
      points: ["Pose sans outil, adaptateurs inclus", "2 positions : filtrée ou normale", "1 cartouche incluse (≈ 3 mois)", "Garantie 1 an"],
      specs: [["Durée d'une cartouche", "≈ 3 mois"], ["Compatibilité", "Robinets à embout fileté standard"], ["Garantie", "1 an"]],
      associes: ["cartouches-robinet", "testeur"],
      pour: ["cuisine", "budget-1"],
    },
    {
      id: "cartouches-robinet",
      nom: "Cartouches filtre robinet (lot de 2)",
      court: "2 cartouches robinet",
      categorie: "cartouches",
      prix: 99,
      prixBarre: null,
      badge: null,
      visuel: { dessin: "prefiltres", quantite: 2 },
      atout: "≈ 6 mois au total",
      resume: "Deux recharges pour le filtre sur robinet Osmart Clip.",
      description: "Deux cartouches de rechange pour le filtre Clip, soit environ six mois d'eau filtrée au robinet.",
      points: ["2 cartouches", "≈ 3 mois chacune", "Changement en quelques secondes"],
      specs: [["Contenu", "2 cartouches"], ["Compatibilité", "Filtre sur robinet Clip"]],
      associes: ["filtre-robinet"],
      pour: ["recharge"],
    },
    {
      id: "osmoseur",
      nom: "Osmoseur sous évier Osmart Pro 6 étapes",
      court: "Osmoseur Pro 6 étapes",
      categorie: "robinet",
      prix: 1990,
      prixBarre: 2390,
      badge: "Premium",
      visuel: { dessin: "osmoseur" },
      atout: "La filtration la plus poussée",
      resume: "Un système complet sous l'évier, avec son robinet dédié, pour l'eau la plus pure de la gamme.",
      description: "Six étapes de filtration, dont une membrane d'osmose inverse, et un réservoir qui garde de l'eau filtrée toujours disponible au robinet dédié. Notre équipe vous accompagne pour l'installation par appel vidéo WhatsApp.",
      points: ["6 étapes dont membrane d'osmose inverse", "Robinet dédié et réservoir inclus", "Installation guidée par appel vidéo", "Garantie 2 ans"],
      specs: [["Étapes", "6 (préfiltres, membrane, post-filtre)"], ["Débit", "≈ 75 GPD (≈ 280 L par jour)"], ["Réservoir", "8 litres"], ["Entretien", "Préfiltres tous les 6 à 12 mois"], ["Garantie", "2 ans"]],
      associes: ["prefiltres-osmoseur", "testeur"],
      pour: ["pure", "foyer-5", "budget-3"],
    },
    {
      id: "prefiltres-osmoseur",
      nom: "Kit de 3 préfiltres pour osmoseur",
      court: "3 préfiltres osmoseur",
      categorie: "cartouches",
      prix: 249,
      prixBarre: null,
      badge: null,
      visuel: { dessin: "prefiltres", quantite: 3 },
      atout: "6 à 12 mois d'entretien",
      resume: "Sédiments, charbon en grains et charbon compressé : l'entretien annuel de l'osmoseur.",
      description: "Les trois préfiltres protègent la membrane de l'osmoseur. Les remplacer régulièrement garde un bon débit et un goût net.",
      points: ["3 préfiltres standard 10 pouces", "À changer tous les 6 à 12 mois", "Pour l'osmoseur Osmart Pro"],
      specs: [["Contenu", "Sédiments 5 µm, charbon en grains, charbon compressé"], ["Compatibilité", "Osmoseur Osmart Pro"]],
      associes: ["osmoseur"],
      pour: ["recharge"],
    },

    /* ------------------------------ Douche ----------------------------- */
    {
      id: "douche",
      nom: "Pommeau de douche filtrant Osmart",
      court: "Pommeau filtrant",
      categorie: "douche",
      prix: 179,
      prixBarre: 229,
      badge: "Coup de cœur",
      visuel: { dessin: "douche" },
      atout: "Moins de calcaire sur la peau et les cheveux",
      resume: "Une douche plus douce : le pommeau réduit le chlore et le calcaire au contact de la peau et des cheveux.",
      description: "Les billes minérales du pommeau réduisent le chlore et une partie du calcaire. Trois types de jet, et il se visse sur tous les flexibles standard en une minute.",
      points: ["Recharge de billes minérales incluse", "3 types de jet", "Se monte sur tous les flexibles standard", "Recharge ≈ 3 mois"],
      specs: [["Jets", "Pluie, massage, mixte"], ["Recharge", "≈ 3 mois"], ["Compatibilité", "Flexibles standard 1/2 pouce"]],
      associes: ["recharge-douche", "filtre-robinet"],
      pour: ["peau", "budget-1"],
    },
    {
      id: "recharge-douche",
      nom: "Recharges de billes minérales (lot de 2)",
      court: "2 recharges douche",
      categorie: "cartouches",
      prix: 79,
      prixBarre: null,
      badge: null,
      visuel: { dessin: "recharge-douche" },
      atout: "≈ 6 mois au total",
      resume: "Deux recharges pour le pommeau de douche filtrant.",
      description: "Deux cartouches de billes minérales, prêtes à glisser dans la poignée du pommeau Osmart.",
      points: ["2 recharges", "≈ 3 mois chacune", "Sans outil"],
      specs: [["Contenu", "2 recharges"], ["Compatibilité", "Pommeau de douche filtrant Osmart"]],
      associes: ["douche"],
      pour: ["recharge"],
    },

    /* ------------------------------ Nomade ----------------------------- */
    {
      id: "gourde",
      nom: "Gourde filtrante Osmart 650 ml",
      court: "Gourde filtrante",
      categorie: "nomade",
      prix: 149,
      prixBarre: null,
      badge: null,
      visuel: { dessin: "gourde" },
      atout: "Remplissez-la à n'importe quel robinet",
      resume: "L'eau filtrée partout : au bureau, à l'école, à la salle de sport ou en voyage.",
      description: "Le filtre intégré travaille à chaque gorgée. Remplissez la gourde à un robinet ou une fontaine, et buvez une eau au goût net, sans acheter de bouteille.",
      points: ["Filtre intégré au bouchon", "650 ml, sans BPA", "Anneau de transport", "1 filtre inclus (≈ 2 mois)"],
      specs: [["Contenance", "650 ml"], ["Filtre", "≈ 2 mois ou 200 L"], ["Matériaux", "Plastique alimentaire sans BPA"]],
      associes: ["filtres-gourde", "carafe-mini"],
      pour: ["nomade", "budget-1"],
    },
    {
      id: "filtres-gourde",
      nom: "Filtres de gourde (lot de 3)",
      court: "3 filtres gourde",
      categorie: "cartouches",
      prix: 89,
      prixBarre: null,
      badge: null,
      visuel: { dessin: "filtres-gourde" },
      atout: "≈ 6 mois au total",
      resume: "Trois filtres de rechange pour la gourde Osmart.",
      description: "Trois filtres à clipser dans le bouchon de la gourde, environ deux mois chacun.",
      points: ["3 filtres", "≈ 2 mois chacun", "Se clipsent sans outil"],
      specs: [["Contenu", "3 filtres"], ["Compatibilité", "Gourde filtrante Osmart 650 ml"]],
      associes: ["gourde"],
      pour: ["recharge"],
    },

    /* --------------------------- Accessoires --------------------------- */
    {
      id: "testeur",
      nom: "Testeur de qualité d'eau TDS",
      court: "Testeur TDS",
      categorie: "accessoires",
      prix: 89,
      prixBarre: null,
      badge: null,
      visuel: { dessin: "testeur" },
      atout: "Comparez robinet et eau filtrée",
      resume: "Mesurez les minéraux dissous (TDS) et voyez la différence avant et après filtration.",
      description: "Plongez la pointe dans un verre : l'écran affiche la quantité de minéraux dissous en ppm. Un outil simple pour suivre l'efficacité de vos cartouches.",
      points: ["Mesure en ppm, résultat en 2 secondes", "Mesure aussi la température", "Piles incluses", "Étui de rangement"],
      specs: [["Plage", "0 – 9 990 ppm"], ["Précision", "± 2 %"], ["Alimentation", "Piles bouton incluses"]],
      associes: ["carafe", "osmoseur"],
      pour: ["mesure"],
    },
    {
      id: "verres",
      nom: "Coffret 4 verres « Zellige »",
      court: "4 verres Zellige",
      categorie: "accessoires",
      prix: 159,
      prixBarre: null,
      badge: null,
      visuel: { dessin: "verres" },
      atout: "Gravés d'un motif zellige",
      resume: "Quatre verres gravés d'une étoile de zellige, pour servir l'eau pure avec élégance.",
      description: "Un clin d'œil à l'artisanat marocain : quatre verres épais, gravés d'un motif zellige discret. Une jolie idée de cadeau avec une carafe.",
      points: ["4 verres de 33 cl", "Motif zellige gravé", "Passent au lave-vaisselle"],
      specs: [["Contenu", "4 verres"], ["Contenance", "33 cl"]],
      associes: ["carafe", "carafe-verre"],
      pour: ["cadeau"],
    },
    {
      id: "kit-entretien",
      nom: "Kit d'entretien carafe",
      court: "Kit d'entretien",
      categorie: "accessoires",
      prix: 49,
      prixBarre: null,
      badge: null,
      visuel: { dessin: "entretien" },
      atout: "Brosse + chiffon microfibre",
      resume: "Une brosse longue et un chiffon microfibre pour garder votre carafe impeccable.",
      description: "La brosse atteint le fond de la carafe et l'entonnoir, le chiffon sèche sans laisser de traces.",
      points: ["Brosse longue à poils souples", "Chiffon microfibre", "Pour toutes les carafes"],
      specs: [["Contenu", "1 brosse, 1 chiffon"]],
      associes: ["carafe", "cartouches"],
      pour: ["recharge"],
    },

    /* ------------------------------- Packs ----------------------------- */
    {
      id: "pack",
      nom: "Pack Installation Complet Osmart",
      court: "Pack Installation",
      categorie: "packs",
      prix: 499,
      prixBarre: 597,
      badge: "Le plus complet",
      visuel: { photo: "images/carafe-osmart-versee-sm.webp", alt: "Carafe Osmart versant de l'eau filtrée dans un verre" },
      atout: "7 mois d'eau pure",
      resume: "La carafe, 7 cartouches au total et notre accompagnement pour bien démarrer.",
      description: "Tout pour démarrer sereinement : la carafe 3,5 L, sa cartouche et deux lots de 3 cartouches, soit environ 7 mois d'eau filtrée, avec une mise en service guidée par appel vidéo WhatsApp.",
      points: ["1 carafe filtrante Osmart 3,5 L", "7 cartouches au total (≈ 7 mois)", "Guide de démarrage illustré", "Mise en service guidée par appel vidéo WhatsApp"],
      specs: [["Contenu", "1 carafe + 7 cartouches"], ["Durée", "≈ 7 mois"]],
      contenu: [["carafe", 1], ["cartouches", 2]],
      associes: ["verres", "testeur"],
      pour: ["boire", "foyer-3", "budget-2"],
    },
    {
      id: "pack-maison",
      nom: "Pack Maison pure",
      court: "Pack Maison pure",
      categorie: "packs",
      prix: 599,
      prixBarre: 667,
      badge: "Toute la maison",
      visuel: { dessin: "pack-maison" },
      atout: "Boire, cuisiner, se doucher",
      resume: "La carafe pour boire, le filtre robinet pour cuisiner et le pommeau pour la douche.",
      description: "Le pack pour toute la maison : de l'eau filtrée à boire, au robinet de la cuisine pour le thé et la cuisine, et sous la douche pour la peau et les cheveux.",
      points: ["Carafe filtrante Osmart 3,5 L", "Filtre sur robinet Osmart Clip", "Pommeau de douche filtrant", "Livraison gratuite"],
      specs: [["Contenu", "1 carafe, 1 filtre robinet, 1 pommeau de douche"]],
      contenu: [["carafe", 1], ["filtre-robinet", 1], ["douche", 1]],
      associes: ["cartouches", "recharge-douche", "cartouches-robinet"],
      pour: ["peau", "cuisine", "foyer-3", "budget-2"],
    },
    {
      id: "pack-famille",
      nom: "Pack Grande famille",
      court: "Pack Grande famille",
      categorie: "packs",
      prix: 699,
      prixBarre: 797,
      badge: null,
      visuel: { dessin: "pack-famille" },
      atout: "≈ 3 mois d'eau pour toute la famille",
      resume: "La fontaine 8 L, deux cartouches de plus et le testeur TDS pour suivre la qualité.",
      description: "La solution des familles nombreuses : la fontaine 8 L avec robinet, sa cartouche et deux cartouches de rechange, plus le testeur TDS pour voir la différence.",
      points: ["Fontaine filtrante Osmart 8 L", "3 cartouches fontaine au total", "Testeur de qualité d'eau TDS", "Livraison gratuite"],
      specs: [["Contenu", "1 fontaine, 2 cartouches fontaine, 1 testeur TDS"]],
      contenu: [["fontaine", 1], ["cartouches-fontaine", 1], ["testeur", 1]],
      associes: ["verres", "cartouches-fontaine"],
      pour: ["boire", "foyer-5", "budget-2"],
    },
  ];

  var index = {};
  PRODUITS.forEach(function (p) { index[p.id] = p; });

  var catalogue = {
    devise: "MAD",
    categories: CATEGORIES,
    produits: PRODUITS,
    /* Renvoie le produit d'identifiant id (ou null) */
    trouver: function (id) {
      return Object.prototype.hasOwnProperty.call(index, id) ? index[id] : null;
    },
    /* Remise en pourcentage arrondie (ou 0) */
    remise: function (p) {
      return p && p.prixBarre && p.prixBarre > p.prix ? Math.round((1 - p.prix / p.prixBarre) * 100) : 0;
    },
  };

  // Navigateur : window.OsmartCatalogue · Fonction serveur : module.exports
  if (typeof module === "object" && module.exports) module.exports = catalogue;
  else racine.OsmartCatalogue = catalogue;
})(typeof window !== "undefined" ? window : this);
