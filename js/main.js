/* ==========================================================================
   OSMART — Script principal
   --------------------------------------------------------------------------
   Sommaire
    1. CONFIGURATION (numéro WhatsApp, email…)  ← à modifier ici
       (les produits et les prix sont dans js/catalogue.js)
    2. Outils
    3. Remplissage automatique (prix, liens WhatsApp, email, année)
    4. En-tête et menu mobile
    5. Apparition des sections au défilement
    6. FAQ en accordéon
    7. Calculateur d'économies
    8. Compte à rebours de la promotion
    9. Galerie et visionneuse
   10. Formulaire de commande → enregistrement + WhatsApp
   11. Démarrage
   ========================================================================== */
(function () {
  "use strict";

  /* ========================================================================
     1. CONFIGURATION — tout ce qui change souvent est regroupé ici.
     Les prix affichés (éléments HTML portant data-prix="…", data-prix-barre="…")
     sont remplacés automatiquement par ceux de js/catalogue.js.
     ======================================================================== */
  var CONFIG = {
    // [À REMPLACER] Numéro WhatsApp au format international, sans « + » ni espaces
    whatsapp: "212612345678",
    // [À REMPLACER] Adresse email de contact
    email: "contact@osmart.ma",
    // Fin de la promotion. Exemple : "2027-01-31T23:59:59".
    // null = la promotion se termine chaque dimanche à minuit (compte à rebours hebdomadaire).
    finPromo: null,
    // Adresse de la fonction qui enregistre les commandes (voir netlify/functions).
    // null = pas d'enregistrement (la commande part seulement sur WhatsApp).
    api: "/api/commandes",
    // Délai avant d'enregistrer un panier en cours de saisie (millisecondes)
    delaiBrouillon: 2500,
    // [À REMPLACER] Hypothèses du calculateur d'économies
    calculateur: {
      litresParCartouche: 150,  // volume filtré par une cartouche
      cartouchesIncluses: 1,    // cartouches livrées avec la carafe
      cartouchesParLot: 3,
    },
  };

  // Catalogue (js/catalogue.js) et panier (js/boutique.js)
  var CAT = window.OsmartCatalogue;
  var PANIER = window.OsmartPanier;
  var COMPTE = window.OsmartCompte || null;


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
    return formaterNombre(n) + " " + (CAT ? CAT.devise : "MAD");
  }

  function produit(id) {
    return CAT ? CAT.trouver(id) : null;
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
      var p = produit(el.dataset.prix);
      if (p) el.textContent = formaterNombre(p.prix);
    });
    $$("[data-prix-barre]").forEach(function (el) {
      var p = produit(el.dataset.prixBarre);
      if (p && p.prixBarre) el.textContent = formaterPrix(p.prixBarre);
      else if (p) el.hidden = true;
    });
    $$("[data-remise]").forEach(function (el) {
      var p = produit(el.dataset.remise);
      if (p && p.prixBarre) el.textContent = "-" + Math.round((1 - p.prix / p.prixBarre) * 100) + " %";
      else if (p) el.hidden = true;
    });
    $$("[data-economie]").forEach(function (el) {
      var p = produit(el.dataset.economie);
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
    if (!produit("carafe") || !produit("cartouches")) return;
    var carafe = produit("carafe").prix;
    var prixUnitaireCartouche = produit("cartouches").prix / C.cartouchesParLot;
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
     10. FORMULAIRE DE COMMANDE → ENREGISTREMENT + WHATSAPP
     - Le panier (js/boutique.js) donne les produits.
     - Chaque commande reçoit un numéro (ex. OSM-7K2QXP).
     - Dès que le nom et le téléphone sont valides, le panier est enregistré
       en « brouillon » : s'il n'est jamais validé, il apparaît dans le
       tableau de bord comme panier abandonné, pour pouvoir relancer le client.
     - À la validation : statut « nouvelle », puis WhatsApp s'ouvre.
     ======================================================================== */
  var REGLES = {
    nom: function (v) { return v.trim().length >= 2 || "Indiquez votre nom complet."; },
    telephone: function (v) {
      var n = v.replace(/[\s.\-()]/g, "");
      return /^(?:\+212|00212|0)[5-8]\d{8}$/.test(n) || "Numéro marocain invalide (ex. 06 12 34 56 78).";
    },
    ville: function (v) { return v.trim().length >= 2 || "Indiquez votre ville."; },
    adresse: function (v) { return v.trim().length >= 6 || "Indiquez une adresse de livraison complète."; },
  };

  var CLE_COMMANDE = "osmart-commande-v1";
  var ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"; // sans 0/O ni 1/I/L : se dicte au téléphone

  function aleatoire(n) {
    var octets = new Uint8Array(n);
    if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(octets);
    else for (var i = 0; i < n; i++) octets[i] = Math.floor(Math.random() * 256);
    return octets;
  }

  /* Numéro de commande + jeton secret (empêche un tiers de modifier la commande) */
  function commandeEnCours() {
    try {
      var s = JSON.parse(window.localStorage.getItem(CLE_COMMANDE) || "null");
      if (s && /^OSM-[2-9A-HJ-NP-Z]{6}$/.test(s.ref) && /^[a-f0-9]{32}$/.test(s.jeton)) return s;
    } catch (e) { /* stockage indisponible */ }
    var ref = "OSM-";
    aleatoire(6).forEach(function (o) { ref += ALPHABET[o % ALPHABET.length]; });
    var jeton = "";
    aleatoire(16).forEach(function (o) { jeton += (o < 16 ? "0" : "") + o.toString(16); });
    var nouvelle = { ref: ref, jeton: jeton };
    try { window.localStorage.setItem(CLE_COMMANDE, JSON.stringify(nouvelle)); } catch (e) { /* tant pis */ }
    return nouvelle;
  }
  function oublierCommande() {
    try { window.localStorage.removeItem(CLE_COMMANDE); } catch (e) { /* rien */ }
  }

  /* Envoi au serveur. « balise » = envoi garanti quand la page se ferme. */
  var dernierEnvoi = "";
  function envoyer(donnees, balise) {
    if (!CONFIG.api || !/^https?:$/.test(window.location.protocol)) return Promise.resolve(null);
    var corps = JSON.stringify(donnees);
    if (balise && navigator.sendBeacon) {
      var ok = navigator.sendBeacon(CONFIG.api, new Blob([corps], { type: "text/plain;charset=UTF-8" }));
      return Promise.resolve(ok ? { ok: true } : null);
    }
    return window.fetch(CONFIG.api, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: corps,
      keepalive: true,
      credentials: "same-origin",
    }).then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; });
  }

  function initFormulaire() {
    var form = $("#commande");
    if (!form || !PANIER) return;
    var statut = $(".formulaire__statut", form);
    var erreurPanier = $("#panier-erreur");

    // Produit demandé dans l'adresse (ex. contact.html?produit=pack) : ajouté au panier
    var params = new URLSearchParams(window.location.search);
    var demande = params.get("produit");
    if (demande && produit(demande)) PANIER.assurer(demande);
    if (demande && window.history.replaceState) {
      window.history.replaceState(null, "", window.location.pathname + window.location.hash);
    }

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
    var verifierPanier = function () {
      var ok = PANIER.compte() > 0;
      erreurPanier.textContent = ok ? "" : "Votre panier est vide : ajoutez au moins un produit.";
      return ok;
    };

    var v = function (nom) { return form.elements[nom] ? form.elements[nom].value.trim() : ""; };
    var donnees = function (etat) {
      var c = commandeEnCours();
      return {
        ref: c.ref,
        jeton: c.jeton,
        statut: etat,
        client: { nom: v("nom"), telephone: v("telephone"), ville: v("ville"), adresse: v("adresse"), remarque: v("remarque") },
        lignes: PANIER.contenu(),
        site_web: v("site_web"),
        page: window.location.pathname,
        // Compte client (js/compte.js) : la commande rejoint le compte ; position GPS pour le livreur
        compte: COMPTE ? COMPTE.jeton() : null,
        position: COMPTE ? COMPTE.position() : null,
      };
    };

    /* Brouillon : enregistré quelques secondes après la dernière saisie */
    var minuterie = null;
    var brouillonPret = function () {
      return PANIER.compte() > 0 && REGLES.nom(v("nom")) === true && REGLES.telephone(v("telephone")) === true;
    };
    var enregistrerBrouillon = function (balise) {
      clearTimeout(minuterie);
      minuterie = null;
      if (form.dataset.envoye || !brouillonPret()) return;
      var d = donnees("brouillon");
      var empreinte = JSON.stringify([d.client, d.lignes, d.position]);
      if (empreinte === dernierEnvoi) return;
      dernierEnvoi = empreinte;
      envoyer(d, balise);
    };
    var programmerBrouillon = function () {
      clearTimeout(minuterie);
      minuterie = setTimeout(enregistrerBrouillon, CONFIG.delaiBrouillon);
    };
    form.addEventListener("input", programmerBrouillon);
    PANIER.surChangement(function () {
      if (PANIER.compte() > 0) erreurPanier.textContent = "";
      if (!form.dataset.envoye) programmerBrouillon();
    });
    // Le visiteur quitte la page ou change d'application : envoi immédiat
    var auDepart = function () { if (minuterie || brouillonPret()) enregistrerBrouillon(true); };
    window.addEventListener("pagehide", auDepart);
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "hidden") auDepart();
    });

    Array.prototype.forEach.call(form.elements, function (champ) {
      if (!REGLES[champ.name]) return;
      champ.addEventListener("blur", function () { if (champ.value) verifier(champ); });
      champ.addEventListener("input", function () {
        if (champ.closest(".champ").classList.contains("a-erreur")) verifier(champ);
      });
    });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var panierOk = verifierPanier();
      var champs = Object.keys(REGLES).map(function (nom) { return form.elements[nom]; });
      var invalides = champs.filter(function (c) { return !verifier(c); });
      if (!panierOk) {
        var cible = $(".panier-rapide button", form) || $(".formulaire__lien-boutique", form);
        if (cible) cible.focus();
        return;
      }
      if (invalides.length) {
        invalides[0].focus();
        statut.textContent = "";
        return;
      }
      clearTimeout(minuterie);
      minuterie = null;

      var d = donnees("nouvelle");
      var lignes = PANIER.lignes();
      var total = PANIER.total();
      var message = [
        "Bonjour Osmart 👋, je viens de passer la commande n° " + d.ref + " :",
        "",
      ];
      lignes.forEach(function (l) {
        message.push("🛒 " + l.q + " × " + l.produit.nom + " — " + formaterPrix(l.sousTotal));
      });
      message.push(
        "💰 Total : " + formaterPrix(total) + " (livraison gratuite)",
        "",
        "👤 Nom : " + d.client.nom,
        "📞 Téléphone : " + d.client.telephone,
        "🏙️ Ville : " + d.client.ville,
        "📍 Adresse : " + d.client.adresse
      );
      if (d.client.remarque) message.push("📝 Remarque : " + d.client.remarque);
      message.push("", "Paiement à la livraison. Merci !");
      var url = lienWhatsApp(message.join("\n"));

      // WhatsApp s'ouvre tout de suite (les navigateurs exigent que ce soit pendant le clic)
      // (pas d'option « noopener » ici : elle ferait toujours renvoyer null à window.open)
      var fenetre = null;
      try { fenetre = window.open(url, "_blank"); } catch (err) { fenetre = null; }
      if (fenetre) fenetre.opener = null;

      form.dataset.envoye = "1";
      var confirmation = afficherConfirmation(d, lignes, total, url, !fenetre);
      var etat = $(".confirmation__etat", confirmation);
      var essai = function (n) {
        envoyer(d).then(function (reponse) {
          if (reponse && reponse.ok) {
            etat.className = "confirmation__etat est-ok";
            etat.textContent = "Commande enregistrée. Nous vous appelons pour confirmer la livraison.";
          } else if (n < 2) {
            setTimeout(function () { essai(n + 1); }, 2500);
          } else {
            etat.className = "confirmation__etat";
            etat.textContent = "Envoyez-nous le message WhatsApp ci-dessous : c'est lui qui confirme votre commande.";
          }
        });
      };
      if (CONFIG.api && /^https?:$/.test(window.location.protocol)) essai(1);
      else etat.textContent = "Envoyez-nous le message WhatsApp ci-dessous : c'est lui qui confirme votre commande.";

      PANIER.vider();
      oublierCommande();
    });

    /* Écran de confirmation, à la place du formulaire */
    function afficherConfirmation(d, lignes, total, url, bloque) {
      var bloc = document.createElement("div");
      bloc.className = "formulaire confirmation";
      bloc.setAttribute("tabindex", "-1");
      bloc.setAttribute("aria-labelledby", "confirmation-titre");
      var prenom = d.client.nom.split(/\s+/)[0];
      var B = window.OsmartBoutique;
      bloc.innerHTML =
        '<span class="confirmation__icone" aria-hidden="true"><svg class="ico"><use href="#i-coche"/></svg></span>' +
        '<h2 id="confirmation-titre">Merci ' + B.echapper(prenom) + "&nbsp;!</h2>" +
        '<p class="confirmation__ref">Commande n° <strong>' + d.ref + "</strong></p>" +
        '<p class="confirmation__etat" role="status">Enregistrement de votre commande…</p>' +
        '<ul class="confirmation__lignes">' + lignes.map(function (l) {
          return "<li><span>" + l.q + " × " + B.echapper(l.produit.nom) + "</span><strong>" + formaterPrix(l.sousTotal) + "</strong></li>";
        }).join("") + '<li class="confirmation__total"><span>Total à payer à la livraison</span><strong>' + formaterPrix(total) + "</strong></li></ul>" +
        '<p class="confirmation__livraison">Livraison à ' + B.echapper(d.client.ville) + " · " + B.echapper(d.client.telephone) + "</p>" +
        '<a class="btn btn--whatsapp btn--bloc" href="' + url + '" target="_blank" rel="noopener">' +
        '<svg class="ico ico--plein" aria-hidden="true"><use href="#i-whatsapp"/></svg>' +
        (bloque ? "Envoyer la commande sur WhatsApp" : "WhatsApp ne s'est pas ouvert ? Cliquez ici") + "</a>" +
        '<a class="btn btn--secondaire btn--bloc" href="produits.html">Continuer mes achats</a>';
      form.hidden = true;
      form.parentNode.insertBefore(bloc, form);
      // Suivre la commande, ou créer son compte en un mot de passe
      if (COMPTE) COMPTE.apresCommande(bloc, d);
      bloc.focus();
      bloc.scrollIntoView({ block: "start", behavior: reduitAnimations ? "auto" : "smooth" });
      return bloc;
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
