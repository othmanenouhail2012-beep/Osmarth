/* ==========================================================================
   OSMART — Compte client
   --------------------------------------------------------------------------
   - Connexion / création de compte (téléphone + mot de passe)
   - Icône du compte dans l'en-tête (initiale du prénom une fois connecté)
   - Page « Mon compte » : suivi des commandes en direct, livreur, infos
   - Page « Commander » : infos préremplies, position GPS pour le livreur,
     création du compte juste après la commande
   Expose window.OsmartCompte (utilisé par js/main.js).
   ========================================================================== */
(function () {
  "use strict";

  var CLE = "osmart-compte-v1";
  var API = "/api/compte";
  var ACTUALISATION = 30000;
  var enLigne = /^https?:$/.test(window.location.protocol);
  var ecouteurs = [];
  var position = null;

  var $ = function (sel, ctx) { return (ctx || document).querySelector(sel); };
  var $$ = function (sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); };

  /* Construit un élément ; le texte passe toujours par textContent */
  function el(balise, attrs, enfants) {
    var n = document.createElement(balise);
    Object.keys(attrs || {}).forEach(function (k) {
      if (attrs[k] == null || attrs[k] === false) return;
      if (k === "className") n.className = attrs[k];
      else if (k === "text") n.textContent = attrs[k];
      else n.setAttribute(k, attrs[k] === true ? "" : attrs[k]);
    });
    (enfants || []).forEach(function (e) { if (e != null) n.appendChild(typeof e === "string" ? document.createTextNode(e) : e); });
    return n;
  }
  function icone(nom) {
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "ico");
    svg.setAttribute("aria-hidden", "true");
    var use = document.createElementNS("http://www.w3.org/2000/svg", "use");
    use.setAttribute("href", "#" + nom);
    svg.appendChild(use);
    return svg;
  }

  /* ========================================================================
     1. SESSION
     ======================================================================== */
  function lire() {
    try { return JSON.parse(window.localStorage.getItem(CLE)) || null; } catch (e) { return null; }
  }
  var session = lire();

  function ecrire(valeur) {
    session = valeur;
    try {
      if (valeur) window.localStorage.setItem(CLE, JSON.stringify(valeur));
      else window.localStorage.removeItem(CLE);
    } catch (e) { /* navigation privée */ }
    signaler();
  }
  function signaler() {
    majEntete();
    ecouteurs.forEach(function (f) { f(session); });
  }
  window.addEventListener("storage", function (e) {
    if (e.key === CLE) { session = lire(); signaler(); }
  });

  var prenom = function (nom) { return String(nom || "").trim().split(/\s+/)[0] || ""; };

  function api(methode, chemin, corps) {
    if (!enLigne) return Promise.resolve({ ok: false, http: 0, erreur: "L'espace client fonctionne une fois le site en ligne." });
    var entetes = { "Content-Type": "application/json" };
    if (session && session.jeton) entetes.Authorization = "Bearer " + session.jeton;
    return window.fetch(API + (chemin || ""), {
      method: methode,
      headers: entetes,
      body: corps ? JSON.stringify(corps) : undefined,
      cache: "no-store",
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { d.http = r.status; return d; });
    }).catch(function () {
      return { ok: false, http: 0, erreur: "Connexion impossible. Vérifiez votre réseau et réessayez." };
    });
  }

  window.OsmartCompte = {
    jeton: function () { return session ? session.jeton : null; },
    client: function () { return session ? session.client : null; },
    connecte: function () { return Boolean(session && session.jeton); },
    deconnecter: function () { ecrire(null); },
    surChangement: function (f) { ecouteurs.push(f); },
    position: function () { return position; },
    apresCommande: apresCommande,
  };

  /* ========================================================================
     2. EN-TÊTE : icône du compte
     ======================================================================== */
  function majEntete() {
    $$("[data-compte-lien]").forEach(function (lien) {
      var initiale = $("[data-compte-initiale]", lien);
      var c = session && session.client;
      lien.classList.toggle("est-connecte", Boolean(c));
      lien.setAttribute("aria-label", c ? "Mon compte (" + prenom(c.nom) + ")" : "Mon compte : se connecter");
      if (initiale) {
        initiale.textContent = c ? prenom(c.nom).charAt(0).toUpperCase() : "";
        initiale.hidden = !c;
      }
    });
  }

  /* Bouton « œil » des champs mot de passe */
  function initVoirMdp(ctx) {
    $$("[data-voir-mdp]", ctx).forEach(function (b) {
      b.addEventListener("click", function () {
        var champ = b.parentNode.querySelector("input");
        var visible = champ.type === "password";
        champ.type = visible ? "text" : "password";
        b.setAttribute("aria-pressed", String(visible));
        b.setAttribute("aria-label", visible ? "Masquer le mot de passe" : "Afficher le mot de passe");
      });
    });
  }

  var valeurs = function (form) {
    var d = {};
    Array.prototype.forEach.call(form.elements, function (c) {
      if (c.name) d[c.name] = c.type === "password" ? c.value.replace(/^\s+|\s+$/g, "") : c.value.trim();
    });
    return d;
  };

  function afficherErreur(form, d) {
    var zone = $("[data-erreur]", form);
    if (zone) zone.textContent = d.erreur || (d.http === 0 ? "Connexion impossible." : "Une erreur est survenue, réessayez.");
    $$("[aria-invalid]", form).forEach(function (c) { c.removeAttribute("aria-invalid"); });
    if (d.champ && form.elements[d.champ]) {
      form.elements[d.champ].setAttribute("aria-invalid", "true");
      form.elements[d.champ].focus();
    }
  }

  function occupe(form, oui) {
    var b = $('[type="submit"]', form);
    if (b) { b.disabled = oui; b.setAttribute("aria-busy", String(oui)); }
  }

  /* ========================================================================
     3. PAGE « MON COMPTE »
     ======================================================================== */
  var fmtDate = new Intl.DateTimeFormat("fr-MA", { day: "numeric", month: "long", year: "numeric" });
  var fmtHeure = new Intl.DateTimeFormat("fr-MA", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  var prix = function (n) {
    var B = window.OsmartBoutique;
    return B && B.prix ? B.prix(n) : n + " MAD";
  };

  var ETAPES = [
    { statut: "nouvelle", libelle: "Reçue" },
    { statut: "confirmee", libelle: "Confirmée" },
    { statut: "expediee", libelle: "En livraison" },
    { statut: "livree", libelle: "Livrée" },
  ];

  function carteCommande(c) {
    var annulee = c.statut === "annulee";
    var rang = ETAPES.findIndex(function (e) { return e.statut === c.statut; });
    var quand = {};
    (c.historique || []).forEach(function (h) { quand[h.statut] = h.le; });
    var date = new Date(c.valideeLe || c.creeLe);

    var carte = el("article", { className: "suivi" + (annulee ? " suivi--annulee" : "") + (c.statut === "livree" ? " suivi--livree" : ""), "aria-labelledby": "suivi-" + c.ref });
    carte.appendChild(el("div", { className: "suivi__entete" }, [
      el("div", null, [
        el("h3", { id: "suivi-" + c.ref, text: "Commande " + c.ref }),
        el("p", { text: fmtDate.format(date) + " · " + c.articles + " article" + (c.articles > 1 ? "s" : "") }),
      ]),
      el("p", { className: "suivi__total", text: prix(c.total) }),
    ]));

    if (annulee) {
      carte.appendChild(el("p", { className: "suivi__annulee", text: "Commande annulée. Une question ? Écrivez-nous sur WhatsApp." }));
    } else {
      var liste = el("ol", { className: "suivi__etapes", "aria-label": "Avancement de la commande" });
      ETAPES.forEach(function (e, i) {
        // « Confirmée » est sautée quand le livreur prend directement la commande
        var fait = i <= rang || Boolean(quand[e.statut]);
        var li = el("li", { className: (fait ? "est-fait" : "") + (i === rang ? " est-actuel" : ""), "aria-current": i === rang ? "step" : null }, [
          el("span", { className: "suivi__puce", "aria-hidden": "true" }),
          el("span", { className: "suivi__libelle", text: e.libelle }),
          quand[e.statut] ? el("span", { className: "suivi__quand", text: fmtHeure.format(new Date(quand[e.statut])) }) : null,
        ]);
        liste.appendChild(li);
      });
      carte.appendChild(liste);
    }

    if (c.livreur) {
      carte.appendChild(el("div", { className: "suivi__livreur" }, [
        icone("i-camion"),
        el("p", null, [el("strong", { text: c.livreur.prenom }), " est en route avec votre commande. Préparez " + prix(c.total) + " en espèces."]),
        c.livreur.telephone ? el("a", { className: "btn btn--secondaire btn--petit", href: "tel:" + c.livreur.telephone.replace(/[^\d+]/g, "") }, [icone("i-telephone"), "Appeler " + c.livreur.prenom]) : null,
      ]));
    } else if (c.statut === "nouvelle" || c.statut === "confirmee") {
      carte.appendChild(el("p", { className: "suivi__info", text: c.statut === "nouvelle" ? "Nous préparons votre commande : un livreur va la prendre en charge." : "Commande confirmée : un livreur va bientôt la prendre en charge." }));
    }

    var detail = el("details", { className: "suivi__detail" }, [el("summary", { text: "Voir le détail" })]);
    var ul = el("ul");
    (c.lignes || []).forEach(function (l) {
      ul.appendChild(el("li", null, [el("span", { text: l.q + " × " + l.nom }), el("span", { text: prix(l.sousTotal) })]));
    });
    detail.appendChild(ul);
    if (c.adresse) detail.appendChild(el("p", { className: "suivi__adresse" }, [icone("i-position"), c.adresse]));
    carte.appendChild(detail);
    return carte;
  }

  function initPageCompte() {
    var racine = $("[data-compte-vue='client']");
    if (!racine) return;
    var vueChargement = $("[data-compte-vue='chargement']");
    var vueInvite = $("[data-compte-vue='invite']");
    var vueClient = racine;
    var titre = $("[data-compte-titre]");
    var sousTitre = $("[data-compte-sous-titre]");
    var minuterie = null;

    initVoirMdp(document);

    function montrer(vue) {
      vueChargement.hidden = vue !== "chargement";
      vueInvite.hidden = vue !== "invite";
      vueClient.hidden = vue !== "client";
    }

    function remplirInfos() {
      var c = session && session.client;
      if (!c) return;
      var f = $("#form-infos");
      f.elements.nom.value = c.nom || "";
      f.elements.telephone.value = c.telephone || "";
      f.elements.ville.value = c.ville || "";
      f.elements.adresse.value = c.adresse || "";
      titre.textContent = "Bonjour " + prenom(c.nom);
      sousTitre.textContent = "Vos commandes et votre livreur en direct.";
    }

    function charger(silencieux) {
      return api("GET").then(function (d) {
        if (d.http === 401) { ecrire(null); afficher(); return; }
        var zone = $("[data-compte-commandes]");
        if (!d.ok) {
          if (!silencieux) zone.textContent = d.erreur || "Impossible de charger vos commandes.";
          return;
        }
        session.client = d.client;
        ecrire(session);
        remplirInfos();
        zone.textContent = "";
        if (!d.commandes.length) {
          zone.appendChild(el("div", { className: "compte-vide" }, [
            el("p", { text: "Pas encore de commande sur ce compte." }),
            el("a", { className: "btn btn--primaire", href: "produits.html", text: "Découvrir la boutique" }),
          ]));
        } else {
          d.commandes.forEach(function (c) { zone.appendChild(carteCommande(c)); });
        }
        $("[data-compte-maj]").textContent = "Mis à jour à " + new Date().toLocaleTimeString("fr-MA", { hour: "2-digit", minute: "2-digit" });
      });
    }

    function afficher() {
      clearInterval(minuterie);
      if (!enLigne) {
        vueChargement.textContent = "L'espace client fonctionne une fois le site en ligne. Vous pouvez commander dès maintenant depuis la page Commander.";
        montrer("chargement");
        return;
      }
      if (session && session.jeton) {
        montrer("client");
        remplirInfos();
        charger();
        minuterie = setInterval(function () { if (document.visibilityState === "visible") charger(true); }, ACTUALISATION);
      } else {
        titre.innerHTML = "Mon <span class=\"texte-degrade\">compte</span>";
        sousTitre.textContent = "Suivez vos commandes et votre livreur en direct, et commandez sans retaper vos informations.";
        montrer("invite");
      }
    }

    /* Onglets connexion / inscription */
    var onglets = $$("[data-onglet]");
    function choisir(nom, focus) {
      onglets.forEach(function (o) {
        var actif = o.dataset.onglet === nom;
        o.setAttribute("aria-selected", String(actif));
        o.tabIndex = actif ? 0 : -1;
        $("#" + o.getAttribute("aria-controls")).hidden = !actif;
        if (actif && focus) o.focus();
      });
    }
    onglets.forEach(function (o, i) {
      o.addEventListener("click", function () { choisir(o.dataset.onglet); });
      o.addEventListener("keydown", function (e) {
        if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
        var suivant = onglets[(i + (e.key === "ArrowRight" ? 1 : -1) + onglets.length) % onglets.length];
        choisir(suivant.dataset.onglet, true);
      });
    });
    if (window.location.hash === "#inscription") choisir("inscription");

    $("#form-connexion").addEventListener("submit", function (e) {
      e.preventDefault();
      var f = e.target;
      occupe(f, true);
      api("POST", "/connexion", valeurs(f)).then(function (d) {
        occupe(f, false);
        if (!d.ok) return afficherErreur(f, d);
        ecrire({ jeton: d.jeton, client: d.client });
        f.reset();
        afficher();
      });
    });

    $("#form-inscription").addEventListener("submit", function (e) {
      e.preventDefault();
      var f = e.target;
      occupe(f, true);
      api("POST", "/inscription", valeurs(f)).then(function (d) {
        occupe(f, false);
        if (!d.ok) return afficherErreur(f, d);
        ecrire({ jeton: d.jeton, client: d.client });
        f.reset();
        afficher();
      });
    });

    $("#form-infos").addEventListener("submit", function (e) {
      e.preventDefault();
      var f = e.target;
      var d = valeurs(f);
      delete d.telephone;
      occupe(f, true);
      api("PATCH", "", d).then(function (r) {
        occupe(f, false);
        if (!r.ok) return afficherErreur(f, r);
        $("[data-erreur]", f).textContent = "";
        session.client = r.client;
        ecrire(session);
        remplirInfos();
        var b = $('[type="submit"]', f);
        b.textContent = "Enregistré ✓";
        setTimeout(function () { b.textContent = "Enregistrer"; }, 2000);
      });
    });

    $("[data-deconnexion]").addEventListener("click", function () {
      ecrire(null);
      afficher();
      window.scrollTo(0, 0);
    });

    afficher();
  }

  /* ========================================================================
     4. PAGE « COMMANDER » : infos préremplies + position GPS
     ======================================================================== */
  function initCommande() {
    var form = $("#commande");
    if (!form) return;
    var bandeau = $("[data-compte-bandeau]", form);

    function majBandeau() {
      if (!bandeau || !enLigne) return;
      bandeau.textContent = "";
      var c = session && session.client;
      if (c) {
        var sortie = el("button", { type: "button", className: "compte-bandeau__lien", text: "Ce n'est pas vous ?" });
        sortie.addEventListener("click", function () { ecrire(null); });
        bandeau.appendChild(icone("i-compte"));
        bandeau.appendChild(el("p", null, [
          "Connecté : ", el("strong", { text: prenom(c.nom) }),
          ". Vos informations sont remplies et vous suivrez la livraison dans ",
          el("a", { href: "compte.html#commandes", text: "Mon compte" }), ". ",
          sortie,
        ]));
        ["nom", "telephone", "ville", "adresse"].forEach(function (k) {
          var champ = form.elements[k];
          if (champ && !champ.value && c[k]) champ.value = c[k];
        });
      } else {
        bandeau.appendChild(icone("i-compte"));
        bandeau.appendChild(el("p", null, [
          "Déjà client ? ", el("a", { href: "compte.html", text: "Connectez-vous" }),
          " pour retrouver vos informations et suivre votre livreur.",
        ]));
      }
      bandeau.hidden = false;
    }
    majBandeau();
    ecouteurs.push(majBandeau);

    /* Position GPS */
    var bouton = $("[data-position-bouton]", form);
    var libelle = $("[data-position-libelle]", form);
    var etat = $("[data-position-etat]", form);
    if (!bouton) return;
    if (!navigator.geolocation) {
      bouton.hidden = true;
      return;
    }
    bouton.addEventListener("click", function () {
      bouton.disabled = true;
      libelle.textContent = "Localisation en cours…";
      etat.className = "position-gps__etat";
      navigator.geolocation.getCurrentPosition(function (p) {
        position = {
          lat: Math.round(p.coords.latitude * 1e6) / 1e6,
          lng: Math.round(p.coords.longitude * 1e6) / 1e6,
          precision: Math.round(p.coords.accuracy || 0),
        };
        bouton.disabled = false;
        bouton.classList.add("est-ok");
        libelle.textContent = "Position enregistrée ✓";
        etat.className = "position-gps__etat est-ok";
        etat.textContent = "";
        etat.appendChild(document.createTextNode("Le livreur sera guidé jusqu'à vous (précision ≈ " + position.precision + " m). "));
        etat.appendChild(el("a", {
          href: "https://www.google.com/maps/search/?api=1&query=" + position.lat + "," + position.lng,
          target: "_blank", rel: "noopener", text: "Vérifier sur la carte",
        }));
        // Le brouillon est réenregistré avec la position
        form.dispatchEvent(new Event("input", { bubbles: true }));
      }, function (err) {
        bouton.disabled = false;
        libelle.textContent = "Réessayer";
        etat.className = "position-gps__etat est-erreur";
        etat.textContent = err && err.code === 1
          ? "Localisation refusée. Autorisez-la dans les réglages du navigateur, ou indiquez simplement l'adresse."
          : "Position introuvable pour le moment. L'adresse suffit, le livreur vous appellera.";
      }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
    });
  }

  /* ========================================================================
     5. APRÈS LA COMMANDE : suivre ou créer son compte
     ======================================================================== */
  function apresCommande(bloc, d) {
    if (!enLigne || !bloc) return;
    var zone = el("div", { className: "confirmation__compte" });
    bloc.appendChild(zone);

    function suivre(texte) {
      zone.textContent = "";
      if (texte) zone.appendChild(el("p", { className: "confirmation__compte-ok", text: texte }));
      zone.appendChild(el("a", { className: "btn btn--primaire", href: "compte.html#commandes" }, [icone("i-camion"), "Suivre ma commande"]));
    }
    if (session && session.jeton) return suivre("");

    var mode = "inscription";
    var form = el("form", { className: "confirmation__form", novalidate: true });
    var titre = el("p", { className: "confirmation__compte-titre" }, [el("strong", { text: "Suivez votre livreur en direct" })]);
    var texte = el("p", { text: "Créez votre compte avec le numéro " + d.client.telephone + " : choisissez simplement un mot de passe." });
    var champ = el("div", { className: "champ-mdp" }, [
      el("input", { id: "conf-mdp", name: "motDePasse", type: "password", autocomplete: "new-password", autocapitalize: "none", autocorrect: "off", spellcheck: "false", minlength: "6", "aria-label": "Mot de passe (6 caractères minimum)", placeholder: "Mot de passe (6 caractères min.)" }),
      el("button", { type: "button", className: "champ-mdp__voir", "data-voir-mdp": true, "aria-pressed": "false", "aria-label": "Afficher le mot de passe" }, [icone("i-oeil")]),
    ]);
    var erreur = el("p", { className: "compte__erreur", role: "alert" });
    var envoi = el("button", { type: "submit", className: "btn btn--primaire", text: "Créer mon compte" });
    [titre, texte, champ, erreur, envoi].forEach(function (n) { form.appendChild(n); });
    zone.appendChild(form);
    initVoirMdp(form);

    var corps = function () {
      return {
        nom: d.client.nom, telephone: d.client.telephone, ville: d.client.ville, adresse: d.client.adresse,
        motDePasse: form.elements.motDePasse.value.replace(/^\s+|\s+$/g, ""),
        commandes: [{ ref: d.ref, jeton: d.jeton }],
      };
    };
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      envoi.disabled = true;
      // La commande vient d'être envoyée : on laisse une seconde au serveur
      setTimeout(function () {
        api("POST", "/" + mode, corps()).then(function (r) {
          envoi.disabled = false;
          if (r.ok) {
            ecrire({ jeton: r.jeton, client: r.client });
            return suivre(mode === "inscription" ? "Compte créé ✓ Votre commande y est déjà." : "Connecté ✓ Votre commande a été ajoutée à votre compte.");
          }
          if (r.http === 409 && mode === "inscription") {
            mode = "connexion";
            texte.textContent = "Ce numéro a déjà un compte : entrez votre mot de passe pour y ajouter cette commande.";
            envoi.textContent = "Me connecter";
            form.elements.motDePasse.setAttribute("autocomplete", "current-password");
            erreur.textContent = "";
            form.elements.motDePasse.focus();
            return;
          }
          erreur.textContent = r.erreur || "Une erreur est survenue, réessayez.";
        });
      }, 900);
    });
  }

  /* ========================================================================
     DÉMARRAGE
     ======================================================================== */
  document.addEventListener("DOMContentLoaded", function () {
    majEntete();
    initPageCompte();
    initCommande();
  });
})();
