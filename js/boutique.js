/* ==========================================================================
   OSMART — Boutique, panier, fiche produit et quiz
   --------------------------------------------------------------------------
   Chargé sur toutes les pages (après js/catalogue.js et js/illustrations.js).

   1. Outils
   2. Panier (enregistré dans le navigateur du visiteur)
   3. Compteur du panier dans l'en-tête
   4. Lignes du panier (tiroir et page de commande)
   5. Tiroir du panier
   6. Boutons « Ajouter au panier »
   7. Cartes produit
   8. Page boutique (filtres, recherche, tri)
   9. Fiche produit
   10. Quiz « Trouvez votre filtre »
   11. Vitrine (sélection de produits sur l'accueil)
   12. Démarrage
   ========================================================================== */
(function () {
  "use strict";

  var CAT = window.OsmartCatalogue;
  if (!CAT) return;

  /* ========================================================================
     1. OUTILS
     ======================================================================== */
  var $ = function (sel, ctx) { return (ctx || document).querySelector(sel); };
  var $$ = function (sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); };

  function nombre(n) {
    return Math.round(n).toLocaleString("fr-FR").replace(/[\u202f\u00a0 ]/g, "\u00a0");
  }
  function prix(n) {
    return nombre(n) + "\u00a0" + CAT.devise;
  }
  function echapper(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function categorie(id) {
    for (var i = 0; i < CAT.categories.length; i++) if (CAT.categories[i].id === id) return CAT.categories[i];
    return null;
  }
  function lienProduit(p) {
    return "produit.html#" + p.id;
  }

  /* Visuel d'un produit : vraie photo si elle existe, sinon illustration */
  function visuel(p, decoratif) {
    if (p.visuel && p.visuel.photo) {
      return '<img class="visuel-photo' + (p.visuel.detouree ? " visuel-photo--detouree" : "") + '" src="' + echapper(p.visuel.photo) + '" width="512" height="512" loading="lazy" decoding="async" alt="' +
        (decoratif ? "" : echapper(p.visuel.alt || p.nom)) + '">';
    }
    if (window.OsmartDessins) {
      return window.OsmartDessins.svg(p.visuel && p.visuel.dessin, {
        quantite: p.visuel && p.visuel.quantite,
        titre: decoratif ? null : "Illustration : " + p.nom,
      });
    }
    return "";
  }

  /* Message lu par les lecteurs d'écran (zone aria-live créée une fois) */
  var zoneAnnonce = null;
  function annoncer(texte) {
    if (!zoneAnnonce) {
      zoneAnnonce = document.createElement("p");
      zoneAnnonce.className = "sr-only";
      zoneAnnonce.setAttribute("aria-live", "polite");
      document.body.appendChild(zoneAnnonce);
    }
    zoneAnnonce.textContent = "";
    setTimeout(function () { zoneAnnonce.textContent = texte; }, 60);
  }

  /* ========================================================================
     2. PANIER — [{ id, q }] enregistré dans le navigateur (localStorage)
     ======================================================================== */
  var CLE = "osmart-panier-v1";
  var QUANTITE_MAX = 20;
  var memoire = [];
  var abonnes = [];

  function lire() {
    try {
      var brut = JSON.parse(window.localStorage.getItem(CLE) || "[]");
      if (!Array.isArray(brut)) return [];
      return brut.filter(function (l) { return l && CAT.trouver(l.id) && l.q > 0; })
        .map(function (l) { return { id: l.id, q: Math.min(QUANTITE_MAX, Math.floor(l.q)) }; });
    } catch (e) {
      return memoire.slice();
    }
  }
  function ecrire(lignes) {
    memoire = lignes.slice();
    try { window.localStorage.setItem(CLE, JSON.stringify(lignes)); } catch (e) { /* navigation privée : panier en mémoire */ }
    abonnes.forEach(function (fn) { fn(); });
  }

  var Panier = {
    contenu: lire,
    /* Lignes détaillées : produit, quantité, sous-total */
    lignes: function () {
      return lire().map(function (l) {
        var p = CAT.trouver(l.id);
        return { produit: p, q: l.q, sousTotal: p.prix * l.q };
      });
    },
    total: function () {
      return Panier.lignes().reduce(function (s, l) { return s + l.sousTotal; }, 0);
    },
    compte: function () {
      return lire().reduce(function (s, l) { return s + l.q; }, 0);
    },
    quantite: function (id) {
      var l = lire().filter(function (x) { return x.id === id; })[0];
      return l ? l.q : 0;
    },
    definir: function (id, q) {
      if (!CAT.trouver(id)) return;
      q = Math.max(0, Math.min(QUANTITE_MAX, Math.floor(q) || 0));
      var lignes = lire();
      var trouve = false;
      lignes = lignes.map(function (l) {
        if (l.id !== id) return l;
        trouve = true;
        return { id: id, q: q };
      }).filter(function (l) { return l.q > 0; });
      if (!trouve && q > 0) lignes.push({ id: id, q: q });
      ecrire(lignes);
    },
    ajouter: function (id, q) {
      Panier.definir(id, Panier.quantite(id) + (q || 1));
    },
    /* Garantit la présence d'un produit (lien « Commander » d'une page) */
    assurer: function (id) {
      if (CAT.trouver(id) && !Panier.quantite(id)) Panier.definir(id, 1);
    },
    retirer: function (id) {
      Panier.definir(id, 0);
    },
    vider: function () {
      ecrire([]);
    },
    surChangement: function (fn) {
      abonnes.push(fn);
    },
  };

  // Le panier reste synchronisé entre plusieurs onglets ouverts
  window.addEventListener("storage", function (e) {
    if (e.key === CLE) abonnes.forEach(function (fn) { fn(); });
  });

  /* ========================================================================
     3. COMPTEUR DU PANIER DANS L'EN-TÊTE
     ======================================================================== */
  function majCompteurs() {
    var n = Panier.compte();
    $$("[data-panier-compteur]").forEach(function (el) {
      el.textContent = n;
      el.hidden = n === 0;
    });
    $$("[data-panier-ouvrir]").forEach(function (b) {
      b.setAttribute("aria-label", "Ouvrir le panier (" + n + " article" + (n > 1 ? "s" : "") + ")");
    });
    $$("[data-panier-total]").forEach(function (el) { el.textContent = prix(Panier.total()); });
    $$("[data-panier-compte-texte]").forEach(function (el) {
      el.textContent = n ? "(" + n + ")" : "";
    });
    $$("[data-panier-articles]").forEach(function (el) {
      el.textContent = n + " article" + (n > 1 ? "s" : "");
    });
    $$("[data-panier-si-vide]").forEach(function (el) { el.hidden = n > 0; });
  }

  /* ========================================================================
     4. LIGNES DU PANIER — dans le tiroir et sur la page de commande
     ======================================================================== */
  function htmlLignes() {
    var lignes = Panier.lignes();
    if (!lignes.length) {
      return '<div class="panier-vide"><p><strong>Votre panier est vide.</strong></p>' +
        '<p>Découvrez nos carafes, filtres et recharges.</p>' +
        '<a class="btn btn--secondaire btn--petit" href="produits.html">Voir la boutique</a></div>';
    }
    return '<ul class="lignes-panier">' + lignes.map(function (l) {
      var p = l.produit;
      var nom = echapper(p.nom);
      return '<li class="ligne-panier">' +
        '<a class="ligne-panier__visuel" href="' + lienProduit(p) + '" tabindex="-1" aria-hidden="true">' + visuel(p, true) + "</a>" +
        '<div class="ligne-panier__infos"><a href="' + lienProduit(p) + '">' + nom + "</a>" +
        "<span>" + prix(p.prix) + " l'unité</span></div>" +
        '<div class="quantite quantite--mini" role="group" aria-label="Quantité de ' + nom + '">' +
        '<button type="button" data-panier-moins="' + p.id + '" aria-label="Retirer un ' + nom + '">−</button>' +
        "<output>" + l.q + "</output>" +
        '<button type="button" data-panier-plus="' + p.id + '" aria-label="Ajouter un ' + nom + '"' + (l.q >= QUANTITE_MAX ? " disabled" : "") + ">+</button></div>" +
        '<strong class="ligne-panier__total">' + prix(l.sousTotal) + "</strong>" +
        '<button type="button" class="ligne-panier__retirer" data-panier-retirer="' + p.id + '" aria-label="Retirer ' + nom + ' du panier">' +
        '<svg class="ico" aria-hidden="true"><use href="#i-croix"/></svg></button>' +
        "</li>";
    }).join("") + "</ul>";
  }

  /* Un produit complémentaire qui n'est pas encore dans le panier */
  function suggestion() {
    var dans = {};
    lire().forEach(function (l) { dans[l.id] = true; });
    var lignes = Panier.lignes();
    for (var i = 0; i < lignes.length; i++) {
      var a = lignes[i].produit.associes || [];
      for (var j = 0; j < a.length; j++) {
        var p = CAT.trouver(a[j]);
        if (p && !dans[p.id]) return p;
      }
    }
    return null;
  }

  function majLignes() {
    $$("[data-panier-lignes]").forEach(function (zone) {
      // Garde le focus sur le même bouton après la mise à jour
      var actif = document.activeElement;
      var cleFocus = null;
      if (actif && zone.contains(actif)) {
        ["data-panier-moins", "data-panier-plus", "data-panier-retirer"].forEach(function (a) {
          if (actif.hasAttribute(a)) cleFocus = "[" + a + '="' + actif.getAttribute(a) + '"]';
        });
      }
      zone.innerHTML = htmlLignes();
      if (cleFocus) {
        var cible = $(cleFocus, zone) || $("button, a", zone);
        if (cible) cible.focus();
      }
    });
    $$("[data-panier-suggestion]").forEach(function (zone) {
      var p = suggestion();
      zone.hidden = !p;
      if (!p) return;
      zone.innerHTML = '<p class="suggestion__titre">Souvent ajouté avec</p>' +
        '<div class="suggestion"><a class="suggestion__visuel" href="' + lienProduit(p) + '" tabindex="-1" aria-hidden="true">' + visuel(p, true) + "</a>" +
        '<div class="suggestion__infos"><a href="' + lienProduit(p) + '">' + echapper(p.nom) + "</a><span>" + prix(p.prix) + "</span></div>" +
        '<button type="button" class="btn-ajouter btn-ajouter--petit" data-ajouter="' + p.id + '" data-sans-tiroir aria-label="Ajouter ' + echapper(p.nom) + ' au panier">+ Ajouter</button></div>';
    });
    $$("[data-panier-commander]").forEach(function (b) {
      var vide = Panier.compte() === 0;
      b.classList.toggle("est-desactive", vide);
      b.setAttribute("aria-disabled", String(vide));
    });
  }

  // Clics sur − / + / retirer, où qu'ils soient
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-panier-moins], [data-panier-plus], [data-panier-retirer]");
    if (!b) return;
    if (b.hasAttribute("data-panier-moins")) {
      var id = b.getAttribute("data-panier-moins");
      Panier.definir(id, Panier.quantite(id) - 1);
    } else if (b.hasAttribute("data-panier-plus")) {
      Panier.ajouter(b.getAttribute("data-panier-plus"), 1);
    } else {
      var p = CAT.trouver(b.getAttribute("data-panier-retirer"));
      Panier.retirer(p.id);
      annoncer(p.nom + " retiré du panier.");
    }
  });

  /* ========================================================================
     5. TIROIR DU PANIER (fenêtre latérale)
     ======================================================================== */
  var tiroir = null;

  function creerTiroir() {
    if (tiroir || typeof HTMLDialogElement === "undefined") return tiroir;
    tiroir = document.createElement("dialog");
    tiroir.className = "tiroir-panier";
    tiroir.setAttribute("aria-labelledby", "tiroir-titre");
    tiroir.innerHTML =
      '<div class="tiroir-panier__entete"><h2 id="tiroir-titre">Votre panier <span data-panier-compte-texte></span></h2>' +
      '<button type="button" class="tiroir-panier__fermer" data-tiroir-fermer aria-label="Fermer le panier"><svg class="ico" aria-hidden="true"><use href="#i-croix"/></svg></button></div>' +
      '<p class="tiroir-panier__livraison"><svg class="ico" aria-hidden="true"><use href="#i-camion"/></svg>Livraison gratuite partout au Maroc · Paiement à la livraison</p>' +
      '<div class="tiroir-panier__lignes" data-panier-lignes></div>' +
      '<div class="tiroir-panier__suggestion" data-panier-suggestion hidden></div>' +
      '<div class="tiroir-panier__pied"><p class="tiroir-panier__total"><span>Total à payer à la livraison</span><strong data-panier-total>0 MAD</strong></p>' +
      '<a class="btn btn--primaire btn--bloc" href="contact.html#commande" data-panier-commander>Passer la commande</a>' +
      '<button type="button" class="btn btn--secondaire btn--bloc" data-tiroir-fermer>Continuer mes achats</button></div>';
    document.body.appendChild(tiroir);
    tiroir.addEventListener("click", function (e) {
      if (e.target === tiroir || e.target.closest("[data-tiroir-fermer]")) fermerTiroir();
      var commander = e.target.closest("[data-panier-commander]");
      if (commander && Panier.compte() === 0) e.preventDefault();
    });
    tiroir.addEventListener("close", function () {
      document.body.classList.remove("defilement-bloque");
    });
    majCompteurs();
    majLignes();
    return tiroir;
  }

  function ouvrirTiroir() {
    var t = creerTiroir();
    if (!t) { window.location.href = "contact.html#commande"; return; }
    if (!t.open) {
      t.showModal();
      document.body.classList.add("defilement-bloque");
    }
  }
  function fermerTiroir() {
    if (tiroir && tiroir.open) tiroir.close();
  }

  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-panier-ouvrir]");
    if (!b) return;
    e.preventDefault();
    ouvrirTiroir();
  });

  /* ========================================================================
     6. BOUTONS « AJOUTER AU PANIER »  — <button data-ajouter="id">
        data-quantite-de="#champ" : lit la quantité dans un champ
        data-sans-tiroir : n'ouvre pas le tiroir (déjà ouvert)
     ======================================================================== */
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-ajouter]");
    if (!b) return;
    e.preventDefault();
    var ids = b.getAttribute("data-ajouter").split(",");
    var q = 1;
    var source = b.getAttribute("data-quantite-de");
    if (source && $(source)) q = Math.max(1, parseInt($(source).value, 10) || 1);
    ids.forEach(function (id) { Panier.ajouter(id.trim(), q); });
    var noms = ids.map(function (id) { var p = CAT.trouver(id.trim()); return p ? p.nom : ""; }).join(" et ");
    annoncer(noms + " ajouté au panier.");
    b.classList.add("est-ajoute");
    setTimeout(function () { b.classList.remove("est-ajoute"); }, 1600);
    if (!b.hasAttribute("data-sans-tiroir")) ouvrirTiroir();
  });

  /* ========================================================================
     7. CARTES PRODUIT
     ======================================================================== */
  function carte(p, niveauTitre) {
    var h = niveauTitre || "h3";
    var remise = CAT.remise(p);
    var cat = categorie(p.categorie);
    return '<article class="produit" data-categorie="' + p.categorie + '">' +
      '<div class="produit__visuel">' + visuel(p, true) +
      (p.badge ? '<span class="produit__badge">' + echapper(p.badge) + "</span>" : "") +
      (remise ? '<span class="produit__remise">−' + remise + "&nbsp;%</span>" : "") + "</div>" +
      '<div class="produit__corps">' +
      '<p class="produit__categorie">' + echapper(cat ? cat.court : "") + "</p>" +
      "<" + h + ' class="produit__nom"><a href="' + lienProduit(p) + '">' + echapper(p.nom) + "</a></" + h + ">" +
      '<p class="produit__atout">' + echapper(p.atout || "") + "</p>" +
      '<div class="produit__bas"><p class="produit__prix"><strong>' + prix(p.prix) + "</strong>" +
      (p.prixBarre ? ' <s><span class="sr-only">au lieu de </span>' + prix(p.prixBarre) + "</s>" : "") + "</p>" +
      '<button type="button" class="btn-ajouter" data-ajouter="' + p.id + '" aria-label="Ajouter ' + echapper(p.nom) + ' au panier">' +
      '<span class="btn-ajouter__texte">Ajouter</span><span class="btn-ajouter__ok" aria-hidden="true">Ajouté ✓</span></button></div>' +
      "</div></article>";
  }

  /* ========================================================================
     8. PAGE BOUTIQUE — #boutique (filtres par catégorie, recherche, tri)
     ======================================================================== */
  function normaliser(s) {
    return String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  }

  function initBoutique() {
    var zone = $("#boutique");
    if (!zone) return;
    var puces = $("[data-boutique-puces]", zone);
    var champRecherche = $("#boutique-recherche", zone);
    var champTri = $("#boutique-tri", zone);
    var resultats = $("[data-boutique-resultats]", zone);
    var compteur = $("[data-boutique-compte]", zone);
    var etat = { cat: "tout", q: "", tri: "populaires" };

    var depuisAncre = function () {
      var h = window.location.hash.replace("#", "");
      etat.cat = categorie(h) ? h : "tout";
    };

    // Puces de catégories, avec le nombre de produits de chacune
    puces.innerHTML = [{ id: "tout", court: "Tout" }].concat(CAT.categories).map(function (c) {
      var n = c.id === "tout" ? CAT.produits.length : CAT.produits.filter(function (p) { return p.categorie === c.id; }).length;
      return '<button type="button" class="puce" data-cat="' + c.id + '" aria-pressed="false">' + echapper(c.court) +
        ' <span class="puce__nombre">' + n + "</span></button>";
    }).join("");

    var trier = function (liste) {
      var l = liste.slice();
      if (etat.tri === "prix-croissant") l.sort(function (a, b) { return a.prix - b.prix; });
      else if (etat.tri === "prix-decroissant") l.sort(function (a, b) { return b.prix - a.prix; });
      else if (etat.tri === "promotions") l.sort(function (a, b) { return CAT.remise(b) - CAT.remise(a); });
      return l;
    };

    var afficher = function () {
      $$(".puce", puces).forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.cat === etat.cat)); });
      var q = normaliser(etat.q.trim());
      var liste = CAT.produits.filter(function (p) {
        if (etat.cat !== "tout" && p.categorie !== etat.cat) return false;
        if (!q) return true;
        return normaliser([p.nom, p.resume, p.atout, (categorie(p.categorie) || {}).nom].join(" ")).indexOf(q) !== -1;
      });
      compteur.textContent = liste.length + " produit" + (liste.length > 1 ? "s" : "");

      if (!liste.length) {
        resultats.innerHTML = '<div class="boutique__vide"><p><strong>Aucun produit ne correspond à « ' + echapper(etat.q) + " ».</strong></p>" +
          '<p>Essayez un autre mot, ou demandez-nous conseil sur WhatsApp.</p>' +
          '<button type="button" class="btn btn--secondaire btn--petit" data-boutique-reinitialiser>Voir tous les produits</button></div>';
        return;
      }
      // « Tout » sans recherche : rayons par catégorie ; sinon une seule grille
      if (etat.cat === "tout" && !q && etat.tri === "populaires") {
        // Les petits rayons qui se suivent partagent une même ligne sur grand écran
        var blocs = [];
        CAT.categories.forEach(function (c) {
          var items = liste.filter(function (p) { return p.categorie === c.id; });
          if (!items.length) return;
          var dernier = blocs[blocs.length - 1];
          if (items.length <= 2 && dernier && dernier.petit && dernier.n + items.length <= 4) {
            dernier.rayons.push({ c: c, items: items });
            dernier.n += items.length;
          } else {
            blocs.push({ petit: items.length <= 2, n: items.length, rayons: [{ c: c, items: items }] });
          }
        });
        var rayon = function (r) {
          var c = r.c, items = r.items;
          return '<section class="rayon" style="--n:' + items.length + '" aria-labelledby="rayon-' + c.id + '">' +
            '<div class="rayon__entete"><h3 id="rayon-' + c.id + '">' + echapper(c.nom) + ' <span class="rayon__nombre">' + items.length + '<span class="sr-only"> produits</span></span></h3><p>' + echapper(c.accroche || "") + "</p></div>" +
            '<div class="grille-boutique">' + items.map(function (p) { return carte(p, "h4"); }).join("") + "</div></section>";
        };
        resultats.innerHTML = blocs.map(function (b) {
          if (b.rayons.length === 1) return rayon(b.rayons[0]);
          var colonnes = b.rayons.map(function (r) { return r.items.length + "fr"; }).join(" ");
          return '<div class="rayons-ligne" style="--colonnes:' + colonnes + '">' + b.rayons.map(rayon).join("") + "</div>";
        }).join("");
      } else {
        resultats.innerHTML = '<div class="grille-boutique">' + trier(liste).map(function (p) { return carte(p, "h3"); }).join("") + "</div>";
      }
    };

    puces.addEventListener("click", function (e) {
      var b = e.target.closest(".puce");
      if (!b) return;
      etat.cat = b.dataset.cat;
      if (window.history.replaceState) window.history.replaceState(null, "", etat.cat === "tout" ? window.location.pathname : "#" + etat.cat);
      afficher();
    });
    var minuterie = null;
    champRecherche.addEventListener("input", function () {
      clearTimeout(minuterie);
      minuterie = setTimeout(function () { etat.q = champRecherche.value; afficher(); }, 120);
    });
    champTri.addEventListener("change", function () { etat.tri = champTri.value; afficher(); });
    zone.addEventListener("click", function (e) {
      if (!e.target.closest("[data-boutique-reinitialiser]")) return;
      etat.q = ""; etat.cat = "tout"; champRecherche.value = "";
      afficher();
      champRecherche.focus();
    });
    window.addEventListener("hashchange", function () { depuisAncre(); afficher(); });

    depuisAncre();
    afficher();
  }

  /* ========================================================================
     9. FICHE PRODUIT — produit.html#identifiant
     ======================================================================== */
  function initFiche() {
    var zone = $("#fiche-produit");
    if (!zone) return;
    var id = decodeURIComponent(window.location.hash.replace("#", ""));
    var p = CAT.trouver(id);

    // Un autre produit choisi depuis cette page : on recharge proprement
    window.addEventListener("hashchange", function () { window.location.reload(); });

    if (!p) {
      zone.innerHTML = '<div class="conteneur fiche-introuvable"><h1>Produit introuvable</h1>' +
        "<p>Ce produit n'existe pas ou n'est plus disponible.</p>" +
        '<a class="btn btn--primaire" href="produits.html">Voir toute la boutique</a></div>';
      return;
    }

    var cat = categorie(p.categorie);
    var remise = CAT.remise(p);
    document.title = p.nom + " — " + prix(p.prix) + " | Osmart";
    var description = $('meta[name="description"]');
    if (description) description.setAttribute("content", p.resume);

    // Contenu d'un pack, avec la valeur des produits achetés séparément
    var contenuPack = "";
    if (p.contenu && p.contenu.length) {
      var valeur = p.contenu.reduce(function (s, c) { var x = CAT.trouver(c[0]); return s + (x ? x.prix * c[1] : 0); }, 0);
      contenuPack = '<section class="fiche__bloc" aria-labelledby="fiche-contenu"><h2 id="fiche-contenu">Dans ce pack</h2>' +
        '<ul class="contenu-pack">' + p.contenu.map(function (c) {
          var x = CAT.trouver(c[0]);
          if (!x) return "";
          return '<li><a class="contenu-pack__visuel" href="' + lienProduit(x) + '" tabindex="-1" aria-hidden="true">' + visuel(x, true) + "</a>" +
            '<span><a href="' + lienProduit(x) + '">' + (c[1] > 1 ? c[1] + " × " : "") + echapper(x.nom) + "</a><small>" + prix(x.prix * c[1]) + " séparément</small></span></li>";
        }).join("") + "</ul>" +
        (valeur > p.prix ? '<p class="contenu-pack__economie">Séparément : <s>' + prix(valeur) + "</s> · Avec le pack, vous économisez <strong>" + prix(valeur - p.prix) + "</strong></p>" : "") +
        "</section>";
    }

    var associes = (p.associes || []).map(CAT.trouver).filter(Boolean).slice(0, 4);

    zone.innerHTML =
      '<div class="conteneur">' +
      '<nav class="fil-ariane fil-ariane--fiche" aria-label="Fil d\'Ariane"><a href="index.html">Accueil</a><span aria-hidden="true">/</span>' +
      '<a href="produits.html#' + p.categorie + '">' + echapper(cat ? cat.court : "Boutique") + '</a><span aria-hidden="true">/</span><span aria-current="page">' + echapper(p.court || p.nom) + "</span></nav>" +
      '<div class="fiche">' +
      '<div class="fiche__visuel">' + visuel(p) +
      (p.badge ? '<span class="produit__badge">' + echapper(p.badge) + "</span>" : "") + "</div>" +
      '<div class="fiche__infos">' +
      '<p class="sur-titre"><svg class="ico" aria-hidden="true"><use href="#i-goutte"/></svg>' + echapper(cat ? cat.nom : "") + "</p>" +
      '<h1 class="fiche__nom">' + echapper(p.nom) + "</h1>" +
      '<p class="fiche__resume">' + echapper(p.resume) + "</p>" +
      '<div class="fiche__prix"><strong>' + nombre(p.prix) + ' <span>' + CAT.devise + "</span></strong>" +
      (p.prixBarre ? '<s><span class="sr-only">au lieu de </span>' + prix(p.prixBarre) + "</s>" : "") +
      (remise ? '<span class="produit__remise produit__remise--statique">−' + remise + "&nbsp;%</span>" : "") + "</div>" +
      (p.atout ? '<p class="fiche__atout"><svg class="ico" aria-hidden="true"><use href="#i-etincelle"/></svg>' + echapper(p.atout) + "</p>" : "") +
      '<ul class="liste-coches">' + (p.points || []).map(function (x) {
        return '<li><svg class="ico" aria-hidden="true"><use href="#i-coche"/></svg>' + echapper(x) + "</li>";
      }).join("") + "</ul>" +
      '<div class="fiche__achat">' +
      '<div class="quantite" role="group" aria-label="Quantité"><button type="button" data-fiche-quantite="-1" aria-label="Diminuer la quantité">−</button>' +
      '<input id="fiche-quantite" type="number" inputmode="numeric" min="1" max="' + QUANTITE_MAX + '" value="1" aria-label="Quantité">' +
      '<button type="button" data-fiche-quantite="1" aria-label="Augmenter la quantité">+</button></div>' +
      '<button type="button" class="ui-water-btn ui-water-btn--bloc" data-water data-ajouter="' + p.id + '" data-quantite-de="#fiche-quantite">Ajouter au panier</button>' +
      "</div>" +
      '<a class="btn btn--secondaire btn--bloc fiche__wa" href="https://wa.me/" data-wa="' + echapper("Bonjour Osmart, j'ai une question sur : " + p.nom) + '">' +
      '<svg class="ico ico--plein" style="color:var(--c-whatsapp-fonce)" aria-hidden="true"><use href="#i-whatsapp"/></svg>Une question sur ce produit ?</a>' +
      '<ul class="fiche__garanties">' +
      '<li><svg class="ico" aria-hidden="true"><use href="#i-camion"/></svg>Livraison gratuite partout au Maroc</li>' +
      '<li><svg class="ico" aria-hidden="true"><use href="#i-billets"/></svg>Paiement à la livraison</li>' +
      '<li><svg class="ico" aria-hidden="true"><use href="#i-whatsapp"/></svg>Conseils et suivi sur WhatsApp</li></ul>' +
      "</div></div>" +
      '<div class="fiche__details' + (contenuPack ? " fiche__details--pack" : "") + '">' +
      '<section class="fiche__bloc" aria-labelledby="fiche-description"><h2 id="fiche-description">Description</h2><p>' + echapper(p.description) + "</p></section>" +
      contenuPack +
      (p.specs && p.specs.length ? '<section class="fiche__bloc" aria-labelledby="fiche-specs"><h2 id="fiche-specs">Caractéristiques</h2><dl class="fiche-specs">' +
        p.specs.map(function (s) { return "<div><dt>" + echapper(s[0]) + "</dt><dd>" + echapper(s[1]) + "</dd></div>"; }).join("") +
        '</dl><p class="note-exemple note-exemple--bloc">Valeurs d\'exemple, à confirmer avec votre fournisseur.</p></section>' : "") +
      "</div>" +
      (associes.length ? '<section class="fiche__associes" aria-labelledby="fiche-associes"><h2 id="fiche-associes">Souvent achetés ensemble</h2>' +
        '<div class="grille-boutique">' + associes.map(function (x) { return carte(x, "h3"); }).join("") + "</div></section>" : "") +
      "</div>";

    // Boutons − / + de la quantité
    var champ = $("#fiche-quantite");
    zone.addEventListener("click", function (e) {
      var b = e.target.closest("[data-fiche-quantite]");
      if (!b) return;
      var q = (parseInt(champ.value, 10) || 1) + parseInt(b.getAttribute("data-fiche-quantite"), 10);
      champ.value = Math.max(1, Math.min(QUANTITE_MAX, q));
    });
    champ.addEventListener("change", function () {
      champ.value = Math.max(1, Math.min(QUANTITE_MAX, parseInt(champ.value, 10) || 1));
    });
  }

  /* ========================================================================
     10. QUIZ « TROUVEZ VOTRE FILTRE » — #quiz
         3 questions → un produit principal + un complément
     ======================================================================== */
  var BUDGETS = { "budget-1": 300, "budget-2": 800, "budget-3": Infinity };
  var LIBELLES = {
    "foyer-1": "1 à 2 personnes", "foyer-3": "3 à 4 personnes", "foyer-5": "5 personnes et plus",
    boire: "une eau agréable à boire", cuisine: "l'eau du robinet pour le thé et la cuisine", peau: "une douche plus douce pour la peau et les cheveux",
    pure: "la filtration la plus poussée", nomade: "boire filtré hors de la maison",
    "budget-1": "avec un budget de moins de 300 MAD", "budget-2": "avec un budget de 300 à 800 MAD", "budget-3": "sans limite de budget",
  };
  var NON_PRINCIPAUX = { cartouches: true, accessoires: true };

  var TAILLES = { "foyer-1": 1, "foyer-3": 2, "foyer-5": 3 };

  /* Note chaque produit : priorité (+3), taille du foyer (+2 exacte, +1 voisine ;
     un produit sans taille convient à tous), budget (+1). Hors budget : exclu. */
  function recommander(foyer, priorite, budget) {
    var max = BUDGETS[budget];
    var noter = function (tag) {
      return CAT.produits.filter(function (p) {
        return !NON_PRINCIPAUX[p.categorie] && p.pour.indexOf(tag) !== -1 && p.prix <= max;
      }).map(function (p) {
        var tailles = p.pour.filter(function (t) { return TAILLES[t]; });
        var ecart = tailles.length ? Math.min.apply(null, tailles.map(function (t) { return Math.abs(TAILLES[t] - TAILLES[foyer]); })) : 0;
        var score = 3 + (ecart === 0 ? 2 : ecart === 1 ? 1 : 0) + (p.pour.indexOf(budget) !== -1 ? 1 : 0);
        return { p: p, score: score };
      }).sort(function (a, b) {
        // À égalité : le moins cher, sauf « sans limite » où l'on propose le plus complet
        return b.score - a.score || (max === Infinity ? b.p.prix - a.p.prix : a.p.prix - b.p.prix);
      });
    };
    var classement = noter(priorite);
    var remarque = "";
    if (!classement.length) {
      remarque = "La filtration la plus poussée (osmose inverse) dépasse ce budget : voici la meilleure solution dans votre budget, avec un testeur pour mesurer la différence.";
      classement = noter("boire");
    }
    if (!classement.length) classement = [{ p: CAT.trouver("carafe") }];
    var principal = classement[0].p;
    var complement = null;
    var candidats = (remarque ? ["testeur"] : []).concat(principal.associes || []);
    for (var i = 0; i < candidats.length; i++) {
      var c = CAT.trouver(candidats[i]);
      if (c && c.id !== principal.id && c.prix <= 260) { complement = c; break; }
    }
    return { principal: principal, complement: complement, remarque: remarque };
  }

  function initQuiz() {
    var quiz = $("#quiz");
    if (!quiz) return;
    var form = $("form", quiz);
    var etapes = $$(".quiz__etape", quiz);
    var resultat = $(".quiz__resultat", quiz);
    var progression = $$(".quiz__point", quiz);
    var courant = 0;

    var montrer = function (i) {
      courant = i;
      etapes.forEach(function (e, k) { e.hidden = k !== i; });
      progression.forEach(function (pt, k) {
        pt.classList.toggle("est-actif", k <= i);
        if (k === i) pt.setAttribute("aria-current", "step"); else pt.removeAttribute("aria-current");
      });
      resultat.hidden = true;
      var titre = $("legend", etapes[i]);
      if (titre && i > 0) { titre.setAttribute("tabindex", "-1"); titre.focus(); }
    };

    var valeur = function (nom) {
      var c = $('input[name="' + nom + '"]:checked', form);
      return c ? c.value : null;
    };

    var afficherResultat = function () {
      var foyer = valeur("foyer"), priorite = valeur("priorite"), budget = valeur("budget");
      var r = recommander(foyer, priorite, budget);
      etapes.forEach(function (e) { e.hidden = true; });
      progression.forEach(function (pt) { pt.classList.add("est-actif"); pt.removeAttribute("aria-current"); });
      var duo = r.complement ? r.principal.id + "," + r.complement.id : r.principal.id;
      var total = r.principal.prix + (r.complement ? r.complement.prix : 0);
      resultat.innerHTML =
        '<h3 class="quiz__titre-resultat" tabindex="-1">Notre conseil pour vous</h3>' +
        '<p class="quiz__pourquoi">Pour un foyer de ' + LIBELLES[foyer] + " qui veut surtout " + LIBELLES[priorite] + ", " + LIBELLES[budget] + ".</p>" +
        (r.remarque ? '<p class="quiz__remarque">' + echapper(r.remarque) + "</p>" : "") +
        '<div class="quiz__produits"><div><p class="quiz__role">Notre choix</p>' + carte(r.principal, "h4") + "</div>" +
        (r.complement ? '<div><p class="quiz__role">En complément</p>' + carte(r.complement, "h4") + "</div>" : "") + "</div>" +
        '<div class="quiz__actions">' +
        '<button type="button" class="btn btn--primaire" data-ajouter="' + duo + '">' +
        (r.complement ? "Ajouter les deux au panier · " + prix(total) : "Ajouter au panier · " + prix(total)) + "</button>" +
        '<button type="button" class="btn btn--secondaire" data-quiz-recommencer>Recommencer le quiz</button></div>';
      resultat.hidden = false;
      $(".quiz__titre-resultat", resultat).focus();
    };

    form.addEventListener("change", function (e) {
      if (e.target.type !== "radio") return;
      // Passe à la question suivante juste après le choix
      setTimeout(function () {
        if (courant < etapes.length - 1) montrer(courant + 1);
        else afficherResultat();
      }, 220);
    });
    quiz.addEventListener("click", function (e) {
      if (e.target.closest("[data-quiz-precedent]")) { montrer(Math.max(0, courant - 1)); return; }
      if (e.target.closest("[data-quiz-recommencer]")) {
        form.reset();
        montrer(0);
        var premier = $("input", etapes[0]);
        if (premier) premier.focus();
      }
    });
    form.addEventListener("submit", function (e) { e.preventDefault(); });
    quiz.classList.add("est-pret");
    montrer(0);
  }

  /* ========================================================================
     11. VITRINE — <div data-vitrine="carafe,douche,…">
     ======================================================================== */
  function initVitrines() {
    $$("[data-vitrine]").forEach(function (zone) {
      var ids = zone.getAttribute("data-vitrine").split(",");
      zone.innerHTML = ids.map(function (id) { return CAT.trouver(id.trim()); }).filter(Boolean)
        .map(function (p) { return carte(p, zone.getAttribute("data-niveau") || "h3"); }).join("");
    });
  }

  /* ========================================================================
     12. DÉMARRAGE
     ======================================================================== */
  Panier.surChangement(function () { majCompteurs(); majLignes(); });

  function demarrer() {
    majCompteurs();
    majLignes();
    initBoutique();
    initFiche();
    initQuiz();
    initVitrines();
  }

  window.OsmartPanier = Panier;
  window.OsmartBoutique = { prix: prix, nombre: nombre, echapper: echapper, visuel: visuel, ouvrirTiroir: ouvrirTiroir, recommander: recommander };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", demarrer);
  else demarrer();
})();
