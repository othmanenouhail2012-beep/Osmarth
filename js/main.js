/* ==========================================================================
   OSMART — Script principal
   --------------------------------------------------------------------------
   Sommaire
    1. CONFIGURATION (numéro WhatsApp, email, prix…)  ← à modifier ici
    2. Outils
    3. Remplissage automatique (prix, liens WhatsApp, email, année)
    4. En-tête et menu mobile
    5. Apparition des sections au défilement
    6. FAQ en accordéon
    7. Calculateur d'économies
    8. Compte à rebours de la promotion
    9. Galerie et visionneuse
   10. Formulaire de commande → WhatsApp
   11. Démarrage
   ========================================================================== */
(function () {
  "use strict";

  /* ========================================================================
     1. CONFIGURATION — tout ce qui change souvent est regroupé ici.
     Les prix affichés sur le site sont remplacés automatiquement par ceux-ci
     (éléments HTML portant data-prix="..." et data-prix-barre="...").
     ======================================================================== */
  var CONFIG = {
    // [À REMPLACER] Numéro WhatsApp au format international, sans « + » ni espaces
    whatsapp: "212612345678",
    // [À REMPLACER] Adresse email de contact
    email: "contact@osmart.ma",
    devise: "MAD",
    // Fin de la promotion. Exemple : "2027-01-31T23:59:59".
    // null = la promotion se termine chaque dimanche à minuit (compte à rebours hebdomadaire).
    finPromo: null,
    // [À REMPLACER] Catalogue et prix (en MAD)
    // nom = nom complet (récapitulatif, message WhatsApp) · court = libellé de la liste déroulante
    produits: {
      carafe: { nom: "Carafe filtrante Osmart", court: "Carafe filtrante", prix: 299, prixBarre: 399 },
      cartouches: { nom: "Lot de 3 cartouches Osmart", court: "Lot de 3 cartouches", prix: 149, prixBarre: null },
      pack: { nom: "Pack Installation Complet Osmart", court: "Pack Installation", prix: 499, prixBarre: 597 },
    },
    // [À REMPLACER] Hypothèses du calculateur d'économies
    calculateur: {
      litresParCartouche: 150,  // volume filtré par une cartouche
      cartouchesIncluses: 1,    // cartouches livrées avec la carafe
      cartouchesParLot: 3,
    },
  };

  /* ========================================================================
     2. OUTILS
     ======================================================================== */
  var $ = function (sel, ctx) { return (ctx || document).querySelector(sel); };
  var $$ = function (sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); };
  var reduitAnimations = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* 1299 → « 1 299 » (séparateur de milliers français) */
  function formaterNombre(n) {
    return Math.round(n).toLocaleString("fr-FR").replace(/ /g, " ");
  }

  function formaterPrix(n) {
    return formaterNombre(n) + " " + CONFIG.devise;
  }

  /* Lien WhatsApp avec message pré-rempli */
  function lienWhatsApp(message) {
    return "https://wa.me/" + CONFIG.whatsapp + (message ? "?text=" + encodeURIComponent(message) : "");
  }

  /* 212612345678 → « +212 6 12 34 56 78 » */
  function telephoneLisible() {
    var n = CONFIG.whatsapp;
    if (n.indexOf("212") === 0 && n.length === 12) {
      return "+212 " + n.slice(3, 4) + " " + n.slice(4).replace(/(\d{2})(?=\d)/g, "$1 ");
    }
    return "+" + n;
  }

  /* Anime un nombre de sa valeur actuelle vers la cible */
  function animerNombre(el, cible, suffixe) {
    var depart = parseFloat(el.dataset.valeur || "0");
    el.dataset.valeur = String(cible);
    if (reduitAnimations || depart === cible) {
      el.textContent = formaterNombre(cible) + (suffixe || "");
      return;
    }
    var debut = performance.now();
    var duree = 450;
    (function etape(t) {
      var p = Math.min(1, (t - debut) / duree);
      var e = 1 - Math.pow(1 - p, 3);
      el.textContent = formaterNombre(depart + (cible - depart) * e) + (suffixe || "");
      if (p < 1) requestAnimationFrame(etape);
    })(debut);
  }

  /* ========================================================================
     3. REMPLISSAGE AUTOMATIQUE
     ======================================================================== */
  function remplirDonnees() {
    $$("[data-prix]").forEach(function (el) {
      var p = CONFIG.produits[el.dataset.prix];
      if (p) el.textContent = formaterNombre(p.prix);
    });
    $$("[data-prix-barre]").forEach(function (el) {
      var p = CONFIG.produits[el.dataset.prixBarre];
      if (p && p.prixBarre) el.textContent = formaterPrix(p.prixBarre);
      else if (p) el.hidden = true;
    });
    $$("[data-remise]").forEach(function (el) {
      var p = CONFIG.produits[el.dataset.remise];
      if (p && p.prixBarre) el.textContent = "-" + Math.round((1 - p.prix / p.prixBarre) * 100) + " %";
      else if (p) el.hidden = true;
    });
    $$("[data-economie]").forEach(function (el) {
      var p = CONFIG.produits[el.dataset.economie];
      if (p && p.prixBarre) el.textContent = formaterPrix(p.prixBarre - p.prix);
    });
    $$("[data-wa]").forEach(function (el) {
      el.href = lienWhatsApp(el.dataset.wa || "Bonjour Osmart, j'aimerais avoir des informations sur la carafe filtrante.");
      el.target = "_blank";
      el.rel = "noopener";
    });
    $$("[data-email]").forEach(function (el) {
      el.href = "mailto:" + CONFIG.email;
      if (el.hasAttribute("data-email-texte")) el.textContent = CONFIG.email;
    });
    $$("[data-tel-affiche]").forEach(function (el) {
      el.textContent = telephoneLisible();
    });
    $$("[data-annee]").forEach(function (el) {
      el.textContent = new Date().getFullYear();
    });
  }

  /* ========================================================================
     4. EN-TÊTE ET MENU MOBILE
     ======================================================================== */
  function initEntete() {
    var entete = $(".entete");
    if (!entete) return;
    var burger = $(".burger", entete);
    var nav = $(".nav", entete);

    // Ombre sous l'en-tête dès qu'on fait défiler la page
    var majOmbre = function () {
      entete.classList.toggle("est-defile", window.scrollY > 8);
    };
    majOmbre();
    window.addEventListener("scroll", majOmbre, { passive: true });

    if (!burger || !nav) return;
    var bureau = window.matchMedia("(min-width: 1100px)");

    var basculer = function (ouvrir) {
      entete.classList.toggle("menu-ouvert", ouvrir);
      burger.setAttribute("aria-expanded", String(ouvrir));
      burger.setAttribute("aria-label", ouvrir ? "Fermer le menu" : "Ouvrir le menu");
      document.body.classList.toggle("defilement-bloque", ouvrir && !bureau.matches);
      if (ouvrir) {
        var premier = $("a", nav);
        if (premier) premier.focus({ preventScroll: true });
      }
    };

    burger.addEventListener("click", function () {
      basculer(!entete.classList.contains("menu-ouvert"));
    });
    // Un clic sur un lien ferme le menu
    $$("a", nav).forEach(function (a) {
      a.addEventListener("click", function () { basculer(false); });
    });
    // Échap ferme le menu et rend le focus au bouton
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && entete.classList.contains("menu-ouvert")) {
        basculer(false);
        burger.focus();
      }
    });
    // Clic en dehors du menu
    document.addEventListener("click", function (e) {
      if (entete.classList.contains("menu-ouvert") && !entete.contains(e.target)) basculer(false);
    });
    // Passage en affichage ordinateur : on referme le menu mobile
    var surChangement = function () { if (bureau.matches) basculer(false); };
    if (bureau.addEventListener) bureau.addEventListener("change", surChangement);
  }

  /* ========================================================================
     5. APPARITION DES SECTIONS AU DÉFILEMENT
     ======================================================================== */
  function initApparitions() {
    // Décalage progressif des enfants d'une grille (effet « cascade »)
    $$("[data-cascade]").forEach(function (parent) {
      Array.prototype.forEach.call(parent.children, function (enfant, i) {
        enfant.classList.add("reveal");
        enfant.style.setProperty("--delai-reveal", i * 90 + "ms");
      });
    });
    var elements = $$(".reveal");
    if (!("IntersectionObserver" in window) || reduitAnimations) {
      elements.forEach(function (el) { el.classList.add("est-visible"); });
      return;
    }
    var obs = new IntersectionObserver(
      function (entrees) {
        entrees.forEach(function (entree) {
          if (entree.isIntersecting) {
            entree.target.classList.add("est-visible");
            obs.unobserve(entree.target);
          }
        });
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.12 }
    );
    elements.forEach(function (el) { obs.observe(el); });
  }

  /* ========================================================================
     6. FAQ EN ACCORDÉON
     ======================================================================== */
  function initFaq() {
    $$(".faq__item").forEach(function (item) {
      var bouton = $(".faq__question", item);
      var reponse = $(".faq__reponse", item);
      if (!bouton || !reponse) return;
      var appliquer = function (ouvert) {
        item.classList.toggle("est-ouvert", ouvert);
        bouton.setAttribute("aria-expanded", String(ouvert));
        // Contenu fermé : retiré de la navigation clavier et des lecteurs d'écran
        if (ouvert) reponse.removeAttribute("inert");
        else reponse.setAttribute("inert", "");
      };
      appliquer(item.classList.contains("est-ouvert"));
      bouton.addEventListener("click", function () {
        appliquer(!item.classList.contains("est-ouvert"));
      });
    });
  }

  /* ========================================================================
     7. CALCULATEUR D'ÉCONOMIES
     ======================================================================== */
  function initCalculateur() {
    var curseur = $("#calc-bouteilles");
    if (!curseur) return;
    var format = $("#calc-format");
    var prixBouteille = $("#calc-prix");
    var affichage = $("#calc-bouteilles-valeur");
    var sorties = {
      depense: $("#calc-depense"),
      osmart: $("#calc-osmart"),
      economie: $("#calc-economie"),
      bouteilles: $("#calc-plastique"),
    };
    var C = CONFIG.calculateur;
    var carafe = CONFIG.produits.carafe.prix;
    var prixUnitaireCartouche = CONFIG.produits.cartouches.prix / C.cartouchesParLot;
    var annonce = $("#calc-annonce");
    var minuterieAnnonce = null;
    var pret = false; // pas d'annonce au chargement de la page

    var calculer = function () {
      var n = Math.max(0, parseInt(curseur.value, 10) || 0);
      var option = format.options[format.selectedIndex];
      var litresBouteille = parseFloat(option.dataset.litres) || 1.5;
      var prix = Math.max(0, parseFloat(String(prixBouteille.value).replace(",", ".")) || 0);

      var bouteillesAn = n * 52;
      var litresAn = bouteillesAn * litresBouteille;
      var depenseAn = bouteillesAn * prix;
      var cartouchesAn = Math.ceil(litresAn / C.litresParCartouche);
      var coutOsmart = n > 0 ? carafe + Math.max(0, cartouchesAn - C.cartouchesIncluses) * prixUnitaireCartouche : 0;
      var economie = Math.max(0, depenseAn - coutOsmart);

      affichage.textContent = n;
      curseur.style.setProperty("--progression", ((n - curseur.min) / (curseur.max - curseur.min)) * 100 + "%");
      curseur.setAttribute("aria-valuetext", n + " bouteilles par semaine");
      animerNombre(sorties.depense, depenseAn, " MAD");
      animerNombre(sorties.osmart, coutOsmart, " MAD");
      animerNombre(sorties.economie, economie, " MAD");
      animerNombre(sorties.bouteilles, bouteillesAn, "");

      // Annonce vocale (lecteurs d'écran), regroupée pour ne pas parler à chaque cran
      if (annonce && pret) {
        clearTimeout(minuterieAnnonce);
        minuterieAnnonce = setTimeout(function () {
          annonce.textContent = "Économie estimée : " + formaterPrix(economie) + " par an.";
        }, 700);
      }
    };

    // Changer de format propose le prix moyen correspondant
    format.addEventListener("change", function () {
      var option = format.options[format.selectedIndex];
      prixBouteille.value = option.dataset.prix;
      calculer();
    });
    curseur.addEventListener("input", calculer);
    prixBouteille.addEventListener("input", calculer);
    calculer();
    pret = true;
  }

  /* ========================================================================
     8. COMPTE À REBOURS DE LA PROMOTION
     ======================================================================== */
  function finDePromo() {
    if (CONFIG.finPromo) {
      var fixe = new Date(CONFIG.finPromo);
      if (!isNaN(fixe) && fixe > new Date()) return fixe;
    }
    // Par défaut : dimanche prochain à 23:59:59 (heure locale)
    var d = new Date();
    var jusquaDimanche = (7 - d.getDay()) % 7;
    d.setDate(d.getDate() + jusquaDimanche);
    d.setHours(23, 59, 59, 999);
    return d;
  }

  function initCompteARebours() {
    var blocs = $$("[data-compte-a-rebours]");
    if (!blocs.length) return;
    var cible = finDePromo();
    var deuxChiffres = function (n) { return (n < 10 ? "0" : "") + n; };
    var maj = function () {
      var reste = Math.max(0, cible - new Date());
      if (reste === 0) cible = finDePromo();
      var s = Math.floor(reste / 1000);
      var valeurs = {
        jours: Math.floor(s / 86400),
        heures: Math.floor((s % 86400) / 3600),
        minutes: Math.floor((s % 3600) / 60),
        secondes: s % 60,
      };
      blocs.forEach(function (bloc) {
        Object.keys(valeurs).forEach(function (unite) {
          var el = $('[data-unite="' + unite + '"]', bloc);
          if (el) el.textContent = deuxChiffres(valeurs[unite]);
        });
      });
    };
    maj();
    setInterval(maj, 1000);
  }

  /* ========================================================================
     9. GALERIE ET VISIONNEUSE
     ======================================================================== */
  function initGalerie() {
    var liens = $$(".galerie__item");
    var dialog = $("#visionneuse");
    if (!liens.length || !dialog || typeof dialog.showModal !== "function") return;
    var img = $(".visionneuse__img", dialog);
    var legende = $(".visionneuse__legende", dialog);
    var index = 0;

    var afficher = function (i) {
      index = (i + liens.length) % liens.length;
      var lien = liens[index];
      var vignette = $("img", lien);
      img.src = lien.getAttribute("href");
      img.alt = vignette ? vignette.alt : "";
      legende.textContent = lien.dataset.legende || "";
    };

    liens.forEach(function (lien, i) {
      lien.addEventListener("click", function (e) {
        e.preventDefault();
        afficher(i);
        dialog.showModal();
        document.body.classList.add("defilement-bloque");
      });
    });
    $(".visionneuse__prec", dialog).addEventListener("click", function () { afficher(index - 1); });
    $(".visionneuse__suiv", dialog).addEventListener("click", function () { afficher(index + 1); });
    $(".visionneuse__fermer", dialog).addEventListener("click", function () { dialog.close(); });
    dialog.addEventListener("close", function () {
      document.body.classList.remove("defilement-bloque");
      var lien = liens[index];
      if (lien) lien.focus({ preventScroll: true });
    });
    // Flèches du clavier
    dialog.addEventListener("keydown", function (e) {
      if (e.key === "ArrowLeft") afficher(index - 1);
      if (e.key === "ArrowRight") afficher(index + 1);
    });
    // Clic sur le fond sombre = fermeture
    dialog.addEventListener("click", function (e) {
      if (e.target === dialog) dialog.close();
    });
    // Glissement du doigt sur mobile
    var departX = null;
    dialog.addEventListener("touchstart", function (e) { departX = e.touches[0].clientX; }, { passive: true });
    dialog.addEventListener("touchend", function (e) {
      if (departX === null) return;
      var dx = e.changedTouches[0].clientX - departX;
      if (Math.abs(dx) > 50) afficher(index + (dx < 0 ? 1 : -1));
      departX = null;
    });
  }

  /* ========================================================================
     10. FORMULAIRE DE COMMANDE → WHATSAPP
     ======================================================================== */
  var REGLES = {
    nom: function (v) { return v.trim().length >= 2 || "Indiquez votre nom complet."; },
    telephone: function (v) {
      var n = v.replace(/[\s.\-()]/g, "");
      return /^(?:\+212|00212|0)[5-8]\d{8}$/.test(n) || "Numéro marocain invalide (ex. 06 12 34 56 78).";
    },
    ville: function (v) { return v.trim().length >= 2 || "Indiquez votre ville."; },
    adresse: function (v) { return v.trim().length >= 6 || "Indiquez une adresse de livraison complète."; },
    produit: function (v) { return !!CONFIG.produits[v] || "Choisissez un produit."; },
    quantite: function (v) {
      var q = parseInt(v, 10);
      return (q >= 1 && q <= 20) || "Quantité entre 1 et 20.";
    },
  };

  function initFormulaire() {
    var form = $("#commande");
    if (!form) return;
    var champProduit = form.elements.produit;
    var champQuantite = form.elements.quantite;
    var statut = $(".formulaire__statut", form);

    // Produit pré-sélectionné depuis l'URL (ex. contact.html?produit=pack)
    var demande = new URLSearchParams(window.location.search).get("produit");
    if (demande && CONFIG.produits[demande]) champProduit.value = demande;

    // Noms et prix des options du menu déroulant depuis la configuration
    Array.prototype.forEach.call(champProduit.options, function (opt) {
      var p = CONFIG.produits[opt.value];
      if (p) opt.textContent = (p.court || p.nom) + " — " + formaterPrix(p.prix);
    });

    // Boutons − / +
    $$("[data-quantite]", form).forEach(function (btn) {
      btn.addEventListener("click", function () {
        var q = (parseInt(champQuantite.value, 10) || 1) + parseInt(btn.dataset.quantite, 10);
        champQuantite.value = Math.min(20, Math.max(1, q));
        majRecap();
      });
    });

    // Récapitulatif en direct
    var majRecap = function () {
      var p = CONFIG.produits[champProduit.value];
      var q = Math.min(20, Math.max(1, parseInt(champQuantite.value, 10) || 1));
      $("#recap-produit").textContent = p ? p.nom : "—";
      $("#recap-quantite").textContent = p ? q + " × " + formaterPrix(p.prix) : "—";
      $("#recap-total").textContent = p ? formaterPrix(p.prix * q) : "—";
    };
    champProduit.addEventListener("change", majRecap);
    champQuantite.addEventListener("input", majRecap);
    majRecap();

    // Affiche ou retire l'erreur d'un champ
    var verifier = function (champ) {
      var regle = REGLES[champ.name];
      if (!regle) return true;
      var resultat = regle(champ.value);
      var conteneur = champ.closest(".champ");
      var message = conteneur ? $(".champ__erreur", conteneur) : null;
      var ok = resultat === true;
      if (conteneur) conteneur.classList.toggle("a-erreur", !ok);
      champ.setAttribute("aria-invalid", String(!ok));
      if (message) message.textContent = ok ? "" : resultat;
      return ok;
    };

    Array.prototype.forEach.call(form.elements, function (champ) {
      if (!REGLES[champ.name]) return;
      champ.addEventListener("blur", function () { if (champ.value) verifier(champ); });
      champ.addEventListener("input", function () {
        if (champ.closest(".champ").classList.contains("a-erreur")) verifier(champ);
      });
    });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var champs = Object.keys(REGLES).map(function (nom) { return form.elements[nom]; });
      var invalides = champs.filter(function (c) { return !verifier(c); });
      if (invalides.length) {
        invalides[0].focus();
        statut.textContent = "";
        return;
      }
      var p = CONFIG.produits[champProduit.value];
      var q = parseInt(champQuantite.value, 10);
      var v = function (nom) { return form.elements[nom].value.trim(); };
      var lignes = [
        "Bonjour Osmart 👋, je souhaite passer une commande :",
        "",
        "🛒 Produit : " + p.nom,
        "🔢 Quantité : " + q,
        "💰 Total : " + formaterPrix(p.prix * q) + " (livraison gratuite)",
        "",
        "👤 Nom : " + v("nom"),
        "📞 Téléphone : " + v("telephone"),
        "🏙️ Ville : " + v("ville"),
        "📍 Adresse : " + v("adresse"),
      ];
      if (v("remarque")) lignes.push("📝 Remarque : " + v("remarque"));
      lignes.push("", "Paiement à la livraison. Merci !");

      var url = lienWhatsApp(lignes.join("\n"));
      // (pas d'option « noopener » ici : elle ferait toujours renvoyer null à window.open)
      var fenetre = null;
      try { fenetre = window.open(url, "_blank"); } catch (err) { fenetre = null; }
      if (fenetre) fenetre.opener = null;
      afficherLienSecours(fenetre ? "Ouverture de WhatsApp… Il ne vous reste plus qu'à appuyer sur « Envoyer ». " : "Votre commande est prête. ", url, !fenetre);
    });

    /* Message de confirmation + lien vers WhatsApp, toujours cliquable :
       utile si le navigateur bloque l'ouverture automatique d'un nouvel onglet */
    function afficherLienSecours(texte, url, bloque) {
      statut.textContent = "";
      statut.appendChild(document.createTextNode(texte));
      var lien = document.createElement("a");
      lien.href = url;
      lien.target = "_blank";
      lien.rel = "noopener";
      lien.textContent = bloque ? "Ouvrir WhatsApp pour l'envoyer" : "WhatsApp ne s'est pas ouvert ? Cliquez ici";
      statut.appendChild(lien);
      if (bloque) lien.focus();
    }
  }

  /* ========================================================================
     11. DÉMARRAGE
     ======================================================================== */
  function demarrer() {
    remplirDonnees();
    initEntete();
    initApparitions();
    initFaq();
    initCalculateur();
    initCompteARebours();
    initGalerie();
    initFormulaire();
    // Effets d'eau WebGL (fichiers js/water-ripple-button.js et js/caustics.js)
    if (window.OsmartBoutonsEau) window.OsmartBoutonsEau.init();
    if (window.OsmartCaustiques) window.OsmartCaustiques.init();
  }

  // Exposé pour d'éventuels tests ou réglages depuis la console
  window.OsmartConfig = CONFIG;

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", demarrer);
  else demarrer();
})();
