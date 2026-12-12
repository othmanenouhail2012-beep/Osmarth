/* ==========================================================================
   OSMART — Tableau de bord des commandes
   --------------------------------------------------------------------------
   Lit les commandes enregistrées par netlify/functions/commandes.mjs.
   Les textes saisis par les clients sont toujours insérés avec textContent
   (jamais en HTML) : un nom ou une adresse ne peut pas injecter de code.

   1. Réglages et outils
   2. Connexion et chargement
   3. Période et calculs
   4. Indicateurs (KPI)
   5. Graphique « commandes par jour »
   6. Classements produits et villes
   7. Liste des commandes
   8. Fiche d'une commande (statut, livreur, note, WhatsApp)
   9. Export CSV
   10. Livreurs (ajout, code d'accès, alertes)
   11. Mode démonstration
   12. Démarrage
   ========================================================================== */
(function () {
  "use strict";

  /* ========================================================================
     1. RÉGLAGES ET OUTILS
     ======================================================================== */
  // Le tableau de bord est un site séparé : il lit les commandes de la boutique
  // dont l'adresse est réglée dans config.js (vide = même site).
  var CONFIG = window.OSMART_CONFIG || {};
  var BOUTIQUE = String(CONFIG.boutique || "").replace(/\/+$/, "");
  var API = BOUTIQUE + "/api/commandes";
  var API_LIVREURS = BOUTIQUE + "/api/livreurs";
  // Application des livreurs (site séparé) : son adresse est envoyée avec le code
  var APPLI_LIVREUR = String(CONFIG.livreur || "https://osmart-livreur.netlify.app").replace(/\/+$/, "");
  var CLE_MDP = "osmart-admin-mdp";
  var DELAI_ABANDON = 30 * 60 * 1000;   // un brouillon de plus de 30 min = panier abandonné
  var RAFRAICHISSEMENT = 60 * 1000;     // actualisation automatique toutes les minutes
  var JOUR = 86400000;

  var LIBELLES = {
    "en-cours": "En cours de saisie",
    abandonne: "Panier abandonné",
    nouvelle: "À traiter",
    confirmee: "Confirmée",
    expediee: "En livraison",
    livree: "Livrée",
    annulee: "Annulée",
  };
  var STATUTS_ADMIN = ["nouvelle", "confirmee", "expediee", "livree", "annulee"];
  var VALIDES = { nouvelle: 1, confirmee: 1, expediee: 1, livree: 1 };
  var ONGLETS = [
    { id: "a-traiter", nom: "À traiter", test: function (s) { return s === "nouvelle"; } },
    { id: "abandons", nom: "Paniers abandonnés", test: function (s) { return s === "abandonne" || s === "en-cours"; } },
    { id: "confirmee", nom: "Confirmées", test: function (s) { return s === "confirmee"; } },
    { id: "expediee", nom: "En livraison", test: function (s) { return s === "expediee"; } },
    { id: "livree", nom: "Livrées", test: function (s) { return s === "livree"; } },
    { id: "annulee", nom: "Annulées", test: function (s) { return s === "annulee"; } },
    { id: "toutes", nom: "Toutes", test: function () { return true; } },
  ];

  var etat = {
    mdp: null,
    demo: false,
    commandes: [],
    periode: "30",
    onglet: "a-traiter",
    recherche: "",
    connues: null,
    minuterie: null,
    ouverte: null,
    livreurs: null,        // liste des livreurs (chargée à la demande)
    livreursEnCours: null, // chargement en cours (promesse)
    erreurLivreurs: "",
    codeAffiche: null,     // { livreur, code } montré une seule fois
  };

  var $ = function (sel, ctx) { return (ctx || document).querySelector(sel); };
  var $$ = function (sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); };

  /* Crée un élément : el("p", { className: "x" }, ["texte", autreElement]) */
  function el(tag, props, enfants) {
    var n = document.createElement(tag);
    if (props) Object.keys(props).forEach(function (k) {
      if (k === "className") n.className = props[k];
      else if (k === "text") n.textContent = props[k];
      else if (k.indexOf("on") === 0) n.addEventListener(k.slice(2), props[k]);
      else if (props[k] !== null && props[k] !== undefined && props[k] !== false) n.setAttribute(k, props[k]);
    });
    (enfants || []).forEach(function (e) {
      if (e === null || e === undefined || e === false) return;
      n.appendChild(typeof e === "string" || typeof e === "number" ? document.createTextNode(String(e)) : e);
    });
    return n;
  }
  var SVG = "http://www.w3.org/2000/svg";
  function svgEl(tag, attrs) {
    var n = document.createElementNS(SVG, tag);
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    return n;
  }
  function icone(id) {
    var s = svgEl("svg", { "aria-hidden": "true", class: "ico" });
    var u = svgEl("use", { href: "#" + id });
    s.appendChild(u);
    return s;
  }

  function nombre(n) {
    return Math.round(n).toLocaleString("fr-FR").replace(/[   ]/g, " ");
  }
  function prix(n) { return nombre(n) + " MAD"; }
  function compact(n) {
    if (n >= 1e6) return (n / 1e6).toLocaleString("fr-FR", { maximumFractionDigits: 1 }) + " M";
    if (n >= 1e4) return Math.round(n / 1e3) + " k";
    return nombre(n);
  }
  var fmtDate = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" });
  var fmtDateHeure = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  var fmtHeure = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });
  var fmtJour = new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "short" });
  function ilYa(t) {
    var s = Math.round((Date.now() - t) / 1000);
    if (s < 60) return "à l'instant";
    if (s < 3600) return "il y a " + Math.floor(s / 60) + " min";
    if (s < 86400) return "il y a " + Math.floor(s / 3600) + " h";
    var j = Math.floor(s / 86400);
    return "il y a " + j + " jour" + (j > 1 ? "s" : "");
  }
  function t(iso) { return iso ? new Date(iso).getTime() : 0; }

  /* Statut affiché : un brouillon devient « panier abandonné » après 30 min */
  function statut(c) {
    if (c.statut !== "brouillon") return c.statut;
    return Date.now() - t(c.majLe) > DELAI_ABANDON ? "abandonne" : "en-cours";
  }
  /* Date retenue pour la période : validation, sinon dernière activité */
  function dateRef(c) { return t(c.valideeLe || c.majLe || c.creeLe); }

  /* 06 12 34 56 78 → 212612345678 (pour wa.me) */
  function telInternational(tel) {
    var n = String(tel || "").replace(/[^\d+]/g, "");
    if (n.indexOf("+") === 0) n = n.slice(1);
    if (n.indexOf("00") === 0) n = n.slice(2);
    if (n.indexOf("0") === 0) n = "212" + n.slice(1);
    return n;
  }
  function prenom(c) { return String((c.client && c.client.nom) || "").split(/\s+/)[0]; }
  function resumeLignes(c) {
    return (c.lignes || []).map(function (l) { return l.q + " × " + l.nom; }).join(", ");
  }

  function toast(texte) {
    var z = $("#toast");
    z.textContent = texte;
    z.hidden = false;
    clearTimeout(toast.m);
    toast.m = setTimeout(function () { z.hidden = true; }, 4200);
  }

  /* ========================================================================
     2. CONNEXION ET CHARGEMENT
     ======================================================================== */
  function lireMdp() {
    try { return window.sessionStorage.getItem(CLE_MDP) || window.localStorage.getItem(CLE_MDP); } catch (e) { return null; }
  }
  function garderMdp(mdp, souvenir) {
    try {
      window.sessionStorage.setItem(CLE_MDP, mdp);
      if (souvenir) window.localStorage.setItem(CLE_MDP, mdp);
    } catch (e) { /* navigation privée */ }
  }
  function oublierMdp() {
    try { window.sessionStorage.removeItem(CLE_MDP); window.localStorage.removeItem(CLE_MDP); } catch (e) { /* rien */ }
  }

  function montrerConnexion(message) {
    clearInterval(etat.minuterie);
    $("#app").hidden = true;
    $("#connexion").hidden = false;
    $("#connexion-erreur").textContent = message || "";
    $("#mdp").focus();
  }
  function montrerApp() {
    $("#connexion").hidden = true;
    $("#app").hidden = false;
    $("#bandeau-demo").hidden = !etat.demo;
  }

  function appel(methode, chemin, corps, base) {
    return window.fetch((base || API) + (chemin || ""), {
      method: methode,
      headers: { Authorization: "Bearer " + etat.mdp, "Content-Type": "application/json" },
      body: corps ? JSON.stringify(corps) : undefined,
      cache: "no-store",
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { d.http = r.status; return d; });
    });
  }

  function charger(silencieux) {
    if (etat.demo) { afficher(); return Promise.resolve(true); }
    $("#contenu").classList.add("est-en-chargement");
    return appel("GET").then(function (d) {
      $("#contenu").classList.remove("est-en-chargement");
      if (d.http === 401) { oublierMdp(); montrerConnexion("Mot de passe incorrect. Touchez l’œil pour voir ce que vous avez tapé."); return false; }
      if (d.http === 503) { montrerConnexion(d.erreur || "Mot de passe non configuré sur Netlify."); return false; }
      if (!d.ok) throw new Error(d.erreur || "Erreur " + d.http);
      signalerNouvelles(d.commandes);
      etat.commandes = d.commandes;
      $("#maj").textContent = "Mis à jour à " + fmtHeure.format(new Date());
      montrerApp();
      afficher();
      return true;
    }).catch(function () {
      $("#contenu").classList.remove("est-en-chargement");
      if ($("#app").hidden) {
        montrerConnexion("Le serveur des commandes ne répond pas. Le tableau de bord fonctionne une fois le site publié sur Netlify ; en attendant, essayez la démonstration.");
      } else if (!silencieux) {
        toast("Connexion impossible. Nouvel essai dans une minute.");
      }
      return false;
    });
  }

  /* Nouvelle commande depuis le dernier chargement : message + titre de l'onglet */
  function signalerNouvelles(liste) {
    var nouvelles = liste.filter(function (c) { return c.statut === "nouvelle"; });
    if (etat.connues) {
      var arrivees = nouvelles.filter(function (c) { return !etat.connues[c.ref]; });
      if (arrivees.length) toast(arrivees.length === 1 ? "Nouvelle commande : " + arrivees[0].ref : arrivees.length + " nouvelles commandes");
    }
    etat.connues = {};
    liste.forEach(function (c) { etat.connues[c.ref] = true; });
    document.title = (nouvelles.length ? "(" + nouvelles.length + ") " : "") + "Tableau de bord | Osmart";
  }

  function demarrerRafraichissement() {
    clearInterval(etat.minuterie);
    etat.minuterie = setInterval(function () {
      if (document.visibilityState === "visible" && !$("#detail").open && !$("#livreurs").open) charger(true);
    }, RAFRAICHISSEMENT);
  }

  /* ========================================================================
     3. PÉRIODE ET CALCULS
     ======================================================================== */
  function bornes(periode, decalage) {
    var fin = Date.now();
    if (periode === "tout") return { debut: 0, fin: fin };
    var debut;
    if (periode === "1") {
      var d = new Date(); d.setHours(0, 0, 0, 0); debut = d.getTime();
    } else {
      var d2 = new Date(); d2.setHours(0, 0, 0, 0);
      debut = d2.getTime() - (parseInt(periode, 10) - 1) * JOUR;
    }
    var duree = fin - debut;
    if (decalage) { fin = debut; debut = debut - duree; }
    return { debut: debut, fin: fin };
  }
  function dansPeriode(liste, b) {
    return liste.filter(function (c) { var x = dateRef(c); return x >= b.debut && x <= b.fin; });
  }
  function mesures(liste) {
    var validees = liste.filter(function (c) { return VALIDES[c.statut]; });
    var abandons = liste.filter(function (c) { return statut(c) === "abandonne"; });
    var ca = validees.reduce(function (s, c) { return s + c.total; }, 0);
    return {
      validees: validees,
      abandons: abandons,
      ca: ca,
      commandes: validees.length,
      panierMoyen: validees.length ? ca / validees.length : 0,
      aRecuperer: abandons.reduce(function (s, c) { return s + c.total; }, 0),
      tauxAbandon: validees.length + abandons.length ? abandons.length / (validees.length + abandons.length) : 0,
      aTraiter: liste.filter(function (c) { return c.statut === "nouvelle"; }).length,
    };
  }

  /* ========================================================================
     4. INDICATEURS (KPI)
     ======================================================================== */
  function delta(actuel, avant, hausseBonne) {
    if (etat.periode === "tout" || !avant) return null;
    var v = (actuel - avant) / avant;
    var p = Math.round(v * 100);
    if (p === 0) return el("span", { className: "kpi__delta" }, ["= vs période précédente"]);
    var bon = (p > 0) === hausseBonne;
    return el("span", { className: "kpi__delta " + (bon ? "est-bon" : "est-mauvais") },
      [(p > 0 ? "▲ +" : "▼ ") + p + " % vs période précédente"]);
  }

  function afficherKpis(m, avant) {
    var z = $("#kpis");
    z.textContent = "";
    var tuile = function (classe, libelle, valeur, details) {
      return el("div", { className: "kpi " + (classe || "") }, [
        el("p", { className: "kpi__libelle", text: libelle }),
        el("p", { className: "kpi__valeur", text: valeur }),
      ].concat(details || []));
    };
    z.appendChild(tuile("kpi--hero", "Chiffre d'affaires", prix(m.ca), [delta(m.ca, avant.ca, true)]));
    z.appendChild(tuile("", "Commandes validées", nombre(m.commandes), [delta(m.commandes, avant.commandes, true)]));
    z.appendChild(tuile("", "Panier moyen", prix(m.panierMoyen), [delta(m.panierMoyen, avant.panierMoyen, true)]));
    z.appendChild(tuile("kpi--abandons", "Paniers abandonnés", nombre(m.abandons.length), [
      el("span", { className: "kpi__detail" }, [Math.round(m.tauxAbandon * 100) + " % des paniers · " + prix(m.aRecuperer) + " à relancer"]),
    ]));
    var bouton = el("button", {
      type: "button", className: "kpi kpi--action" + (m.aTraiter ? " est-actif" : ""),
      onclick: function () { choisirOnglet("a-traiter"); $("#liste").scrollIntoView({ behavior: "smooth", block: "start" }); },
    }, [
      el("span", { className: "kpi__libelle", text: "À traiter" }),
      el("span", { className: "kpi__valeur", text: nombre(m.aTraiter) }),
      el("span", { className: "kpi__detail", text: m.aTraiter ? "Commandes à confirmer par téléphone" : "Tout est traité" }),
    ]);
    z.appendChild(bouton);
  }

  /* ========================================================================
     5. GRAPHIQUE « COMMANDES PAR JOUR » (colonnes empilées, 2 séries)
     ======================================================================== */
  function seriesTemps(liste, b) {
    var parHeure = etat.periode === "1";
    var debut = b.debut;
    if (etat.periode === "tout") {
      var premiere = liste.reduce(function (min, c) { return Math.min(min, dateRef(c)); }, Date.now());
      var d = new Date(premiere); d.setHours(0, 0, 0, 0); debut = d.getTime();
    }
    var pas = parHeure ? 3600000 : JOUR;
    var n = Math.max(1, Math.ceil((b.fin - debut) / pas));
    var parSemaine = !parHeure && n > 92;
    if (parSemaine) { pas = 7 * JOUR; n = Math.ceil((b.fin - debut) / pas); }
    var cases = [];
    for (var i = 0; i < n; i++) cases.push({ debut: debut + i * pas, validees: 0, abandons: 0, ca: 0 });
    liste.forEach(function (c) {
      var k = Math.floor((dateRef(c) - debut) / pas);
      if (k < 0 || k >= n) return;
      var s = statut(c);
      if (VALIDES[c.statut]) { cases[k].validees++; cases[k].ca += c.total; }
      else if (s === "abandonne") cases[k].abandons++;
    });
    return { cases: cases, pas: pas, parHeure: parHeure, parSemaine: parSemaine };
  }

  function libelleCase(serie, c) {
    if (serie.parHeure) return fmtHeure.format(new Date(c.debut));
    if (serie.parSemaine) return "Semaine du " + fmtDate.format(new Date(c.debut));
    return fmtJour.format(new Date(c.debut));
  }

  function grilleY(max) {
    if (max <= 4) return { max: Math.max(1, max) <= 2 ? 2 : 4, pas: 1 };
    var brut = max / 4;
    var p = Math.pow(10, Math.floor(Math.log10(brut)));
    var pas = [1, 2, 5, 10].map(function (k) { return k * p; }).filter(function (v) { return v >= brut; })[0];
    return { max: pas * Math.ceil(max / pas), pas: pas };
  }

  function afficherGrapheJours(liste, b) {
    var z = $("#graphe-jours");
    z.textContent = "";
    var serie = seriesTemps(liste, b);
    var cases = serie.cases;
    var largeur = Math.max(320, z.clientWidth || 640);
    var hauteur = 240;
    var marge = { haut: 12, droite: 8, bas: 28, gauche: 34 };
    var lp = largeur - marge.gauche - marge.droite;
    var hp = hauteur - marge.haut - marge.bas;
    var max = cases.reduce(function (m, c) { return Math.max(m, c.validees + c.abandons); }, 0);
    var g = grilleY(max);
    var y = function (v) { return marge.haut + hp - (v / g.max) * hp; };
    var bande = lp / cases.length;
    var lb = Math.max(2, Math.min(24, bande * 0.62));

    var svg = svgEl("svg", {
      viewBox: "0 0 " + largeur + " " + hauteur, width: largeur, height: hauteur,
      class: "graphe__svg", role: "img", tabindex: "0",
      "aria-label": "Commandes validées et paniers abandonnés par " + (serie.parHeure ? "heure" : serie.parSemaine ? "semaine" : "jour") +
        ". Utilisez les flèches gauche et droite pour lire chaque valeur.",
    });
    // Grille et graduations
    for (var v = 0; v <= g.max; v += g.pas) {
      svg.appendChild(svgEl("line", { x1: marge.gauche, x2: largeur - marge.droite, y1: y(v), y2: y(v), class: v === 0 ? "graphe__base" : "graphe__grille" }));
      var tx = svgEl("text", { x: marge.gauche - 8, y: y(v) + 4, class: "graphe__graduation", "text-anchor": "end" });
      tx.textContent = compact(v);
      svg.appendChild(tx);
    }
    // Étiquettes de l'axe horizontal (une sur k pour éviter les chevauchements)
    var k = Math.ceil(cases.length / Math.max(1, Math.floor(lp / 64)));
    cases.forEach(function (c, i) {
      if (i % k !== 0 && i !== cases.length - 1) return;
      if (i === cases.length - 1 && i % k !== 0 && (i % k) < k / 2) return;
      var lx = svgEl("text", { x: marge.gauche + bande * i + bande / 2, y: hauteur - 8, class: "graphe__graduation", "text-anchor": "middle" });
      lx.textContent = serie.parHeure ? fmtHeure.format(new Date(c.debut)).replace(":00", "h") : fmtDate.format(new Date(c.debut));
      svg.appendChild(lx);
    });

    // Colonnes : validées en bas, abandons au-dessus, 2 px d'écart, extrémité arrondie de 4 px
    var colonne = function (x, y0, y1, arrondi, classe) {
      var h = y0 - y1;
      if (h <= 0) return null;
      var r = arrondi ? Math.min(4, lb / 2, h) : 0;
      var d = "M" + x + "," + y0 + "V" + (y1 + r) +
        (r ? "Q" + x + "," + y1 + " " + (x + r) + "," + y1 + "H" + (x + lb - r) + "Q" + (x + lb) + "," + y1 + " " + (x + lb) + "," + (y1 + r) : "H" + (x + lb)) +
        "V" + y0 + "Z";
      return svgEl("path", { d: d, class: classe });
    };
    var groupes = [];
    cases.forEach(function (c, i) {
      var x = marge.gauche + bande * i + (bande - lb) / 2;
      var gr = svgEl("g", { class: "graphe__colonne" });
      var base = y(0);
      var hautV = y(c.validees);
      var hautA = y(c.validees + c.abandons);
      var pv = colonne(x, base, hautV, c.abandons === 0, "graphe__validees");
      if (pv) gr.appendChild(pv);
      if (c.abandons) {
        var bas = c.validees ? hautV - 2 : base; // écart de 2 px couleur de fond
        var pa = colonne(x, bas, Math.min(hautA, bas - 1), true, "graphe__abandons");
        if (pa) gr.appendChild(pa);
      }
      // Zone de survol plus large que la colonne
      gr.appendChild(svgEl("rect", { x: marge.gauche + bande * i, y: marge.haut, width: bande, height: hp, class: "graphe__zone" }));
      gr.dataset.i = i;
      svg.appendChild(gr);
      groupes.push(gr);
    });
    z.appendChild(svg);

    // Info-bulle (survol, toucher et clavier)
    var bulle = el("div", { className: "bulle", hidden: "hidden", "aria-live": "polite" });
    z.appendChild(bulle);
    var actif = -1;
    var montrer = function (i) {
      actif = i;
      groupes.forEach(function (g2, j) { g2.classList.toggle("est-actif", j === i); });
      var c = cases[i];
      bulle.textContent = "";
      bulle.appendChild(el("p", { className: "bulle__titre", text: libelleCase(serie, c) }));
      [["validees", c.validees, "Commandes validées"], ["abandons", c.abandons, "Paniers abandonnés"]].forEach(function (l) {
        bulle.appendChild(el("p", { className: "bulle__ligne" }, [
          el("span", { className: "bulle__cle bulle__cle--" + l[0], "aria-hidden": "true" }),
          el("strong", { text: nombre(l[1]) }), " " + l[2],
        ]));
      });
      if (c.ca) bulle.appendChild(el("p", { className: "bulle__ligne bulle__ligne--ca" }, [el("strong", { text: prix(c.ca) }), " de chiffre d'affaires"]));
      bulle.hidden = false;
      var rapport = z.clientWidth / largeur;
      var cx = (marge.gauche + bande * i + bande / 2) * rapport;
      var gauche = Math.min(Math.max(8, cx - bulle.offsetWidth / 2), z.clientWidth - bulle.offsetWidth - 8);
      bulle.style.left = gauche + "px";
      bulle.style.top = "4px";
    };
    var cacher = function () {
      actif = -1;
      bulle.hidden = true;
      groupes.forEach(function (g2) { g2.classList.remove("est-actif"); });
    };
    svg.addEventListener("pointermove", function (e) {
      var r = svg.getBoundingClientRect();
      var x = (e.clientX - r.left) * (largeur / r.width);
      var i = Math.floor((x - marge.gauche) / bande);
      if (i >= 0 && i < cases.length && i !== actif) montrer(i);
    });
    svg.addEventListener("pointerleave", function () { if (document.activeElement !== svg) cacher(); });
    svg.addEventListener("focus", function () { montrer(actif >= 0 ? actif : cases.length - 1); });
    svg.addEventListener("blur", cacher);
    svg.addEventListener("keydown", function (e) {
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        montrer(Math.min(cases.length - 1, Math.max(0, actif + (e.key === "ArrowRight" ? 1 : -1))));
      } else if (e.key === "Escape") cacher();
    });

    // Vue en tableau (mêmes données)
    var tz = $("#tableau-jours");
    tz.textContent = "";
    var tbody = el("tbody", null, cases.slice().reverse().filter(function (c) { return c.validees || c.abandons; }).map(function (c) {
      return el("tr", null, [el("th", { scope: "row", text: libelleCase(serie, c) }), el("td", { text: nombre(c.validees) }), el("td", { text: nombre(c.abandons) }), el("td", { text: prix(c.ca) })]);
    }));
    tz.appendChild(el("table", { className: "tableau-donnees" }, [
      el("thead", null, [el("tr", null, [el("th", { scope: "col", text: serie.parHeure ? "Heure" : "Date" }), el("th", { scope: "col", text: "Validées" }), el("th", { scope: "col", text: "Abandonnés" }), el("th", { scope: "col", text: "Chiffre d'affaires" })])]),
      tbody,
    ]));
    if (!tbody.children.length) tz.appendChild(el("p", { className: "vide", text: "Aucune commande sur la période." }));
  }

  /* ========================================================================
     6. CLASSEMENTS PRODUITS ET VILLES (barres horizontales, une couleur)
     ======================================================================== */
  function barres(cible, lignes, formater, vide) {
    var z = $(cible);
    z.textContent = "";
    if (!lignes.length) { z.appendChild(el("p", { className: "vide", text: vide })); return; }
    var max = lignes[0].valeur;
    z.appendChild(el("ol", { className: "barres" }, lignes.map(function (l) {
      return el("li", { className: "barres__ligne", title: l.nom + " : " + formater(l.valeur) + (l.detail ? " (" + l.detail + ")" : "") }, [
        el("span", { className: "barres__nom", text: l.nom }),
        el("span", { className: "barres__piste", "aria-hidden": "true" }, [
          el("span", { className: "barres__barre", style: "width:" + Math.max(1.5, (l.valeur / max) * 100) + "%" }),
        ]),
        el("span", { className: "barres__valeur", text: formater(l.valeur) }),
      ]);
    })));
  }

  function afficherClassements(m) {
    var parProduit = {};
    var parVille = {};
    m.validees.forEach(function (c) {
      (c.lignes || []).forEach(function (l) {
        var p = parProduit[l.id] || (parProduit[l.id] = { nom: l.nom, valeur: 0, q: 0 });
        p.valeur += l.sousTotal; p.q += l.q;
      });
      var v = String((c.client && c.client.ville) || "—").trim();
      var cle = v.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
      var pv = parVille[cle] || (parVille[cle] = { nom: v.charAt(0).toUpperCase() + v.slice(1), valeur: 0 });
      pv.valeur++;
    });
    var trier = function (o) { return Object.keys(o).map(function (k) { return o[k]; }).sort(function (a, b) { return b.valeur - a.valeur; }); };
    var produits = trier(parProduit).slice(0, 6).map(function (p) { p.detail = p.q + " vendu" + (p.q > 1 ? "s" : ""); return p; });
    barres("#top-produits", produits, prix, "Aucune vente sur la période.");
    var villes = trier(parVille);
    if (villes.length > 6) {
      var autres = villes.slice(5).reduce(function (s, v) { return s + v.valeur; }, 0);
      villes = villes.slice(0, 5).concat([{ nom: "Autres villes", valeur: autres }]);
    }
    barres("#top-villes", villes, function (n) { return nombre(n); }, "Aucune commande sur la période.");
  }

  /* ========================================================================
     7. LISTE DES COMMANDES
     ======================================================================== */
  function badge(c) {
    var s = statut(c);
    return el("span", { className: "badge badge--" + s }, [
      s === "abandonne" ? icone("a-alerte") : s === "livree" ? icone("a-coche") : el("span", { className: "badge__point", "aria-hidden": "true" }),
      LIBELLES[s],
    ]);
  }

  function choisirOnglet(id) {
    etat.onglet = id;
    afficherListe(etat.dernierePeriode || []);
  }

  function correspond(c, q) {
    if (!q) return true;
    var cl = c.client || {};
    var texte = [c.ref, cl.nom, cl.telephone, cl.ville, cl.adresse, resumeLignes(c), c.livreur ? c.livreur.nom : ""].join(" ").toLowerCase()
      .normalize("NFD").replace(/[̀-ͯ]/g, "");
    var tel = String(cl.telephone || "").replace(/\D/g, "");
    var qTel = q.replace(/\D/g, "");
    return texte.indexOf(q) !== -1 || (qTel.length >= 4 && tel.indexOf(qTel) !== -1);
  }

  function listeFiltree(liste) {
    var onglet = ONGLETS.filter(function (o) { return o.id === etat.onglet; })[0] || ONGLETS[0];
    var q = etat.recherche.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
    return liste.filter(function (c) { return onglet.test(statut(c)) && correspond(c, q); })
      .sort(function (a, b) { return dateRef(b) - dateRef(a); });
  }

  function afficherListe(liste) {
    // Onglets avec le nombre de commandes
    var zo = $("#onglets");
    zo.textContent = "";
    ONGLETS.forEach(function (o) {
      var n = liste.filter(function (c) { return o.test(statut(c)); }).length;
      zo.appendChild(el("button", {
        type: "button", className: "onglet" + (o.id === "a-traiter" && n ? " onglet--alerte" : ""),
        "aria-pressed": String(o.id === etat.onglet),
        onclick: function () { choisirOnglet(o.id); },
      }, [o.nom, el("span", { className: "onglet__nombre", text: n })]));
    });

    var lignes = listeFiltree(liste);
    var z = $("#liste");
    z.textContent = "";
    if (!lignes.length) {
      z.appendChild(el("p", { className: "vide vide--liste", text: etat.recherche ? "Aucune commande ne correspond à cette recherche." : "Aucune commande dans cette catégorie sur la période." }));
      return;
    }
    var table = el("table", { className: "commandes" }, [
      el("thead", null, [el("tr", null, ["N°", "Date", "Client", "Produits", "Total", "Statut"].map(function (h) {
        return el("th", { scope: "col", text: h });
      }))]),
      el("tbody", null, lignes.map(function (c) {
        var cl = c.client || {};
        var ouvrir = function () { ouvrirDetail(c.ref); };
        return el("tr", { className: "commande" }, [
          el("td", { className: "commande__ref" }, [el("button", { type: "button", onclick: ouvrir, "aria-label": "Ouvrir la commande " + c.ref + " de " + (cl.nom || "client"), text: c.ref })]),
          el("td", { className: "commande__date" }, [el("span", { text: fmtDateHeure.format(new Date(dateRef(c))) }), el("small", { text: ilYa(dateRef(c)) })]),
          el("td", { className: "commande__client" }, [el("strong", { text: cl.nom || "—" }), el("small", { text: [cl.ville, cl.telephone].filter(Boolean).join(" · ") })]),
          el("td", { className: "commande__produits", text: resumeLignes(c) }),
          el("td", { className: "commande__total", text: prix(c.total) }),
          el("td", { className: "commande__statut" }, [badge(c), c.livreur ? el("small", { className: "commande__livreur" }, [icone("a-camion"), c.livreur.nom]) : null]),
        ]);
      })),
    ]);
    // Toute la ligne est cliquable (le bouton n° reste l'accès au clavier)
    table.addEventListener("click", function (e) {
      var tr = e.target.closest("tr.commande");
      if (!tr || e.target.closest("button")) return;
      $("button", tr).click();
    });
    z.appendChild(table);
  }

  /* ========================================================================
     8. FICHE D'UNE COMMANDE
     ======================================================================== */
  function messageWhatsApp(c) {
    var s = statut(c);
    var p = prenom(c);
    var total = prix(c.total);
    if (s === "abandonne" || s === "en-cours") {
      return "Bonjour " + p + ", c'est Osmart 👋 Vous avez commencé une commande sur notre site (" + resumeLignes(c) + ", " + total +
        ") sans la finaliser. Voulez-vous que nous la confirmions pour vous ? Livraison gratuite et paiement à la livraison.";
    }
    if (s === "expediee") {
      var lv = c.livreur ? "Votre livreur " + String(c.livreur.nom || "").split(/\s+/)[0] + " (" + c.livreur.telephone + ")" : "Le livreur";
      return "Bonjour " + p + ", c'est Osmart 👋 Votre commande n° " + c.ref + " est en route ! " + lv + " vous appellera avant de passer. Total à payer à la livraison : " + total + ".";
    }
    if (s === "livree") return "Bonjour " + p + ", c'est Osmart 👋 Merci pour votre commande n° " + c.ref + " ! Tout se passe bien avec votre produit ? N'hésitez pas si vous avez une question.";
    var cl = c.client || {};
    return "Bonjour " + p + ", c'est Osmart 👋 Nous avons bien reçu votre commande n° " + c.ref + " : " + resumeLignes(c) + ". Total : " + total +
      ", à payer à la livraison. Pouvez-vous nous confirmer l'adresse de livraison : " + [cl.adresse, cl.ville].filter(Boolean).join(", ") + " ?";
  }
  function libelleWhatsApp(c) {
    var s = statut(c);
    if (s === "abandonne" || s === "en-cours") return "Relancer sur WhatsApp";
    if (s === "nouvelle") return "Confirmer sur WhatsApp";
    if (s === "expediee") return "Prévenir de l'envoi";
    return "Écrire sur WhatsApp";
  }

  function lienCarte(p) {
    return "https://www.google.com/maps/search/?api=1&query=" + p.lat + "," + p.lng;
  }

  /* Bloc « Livraison » de la fiche : qui livre, sinon prévenir un livreur */
  function blocLivraison(c) {
    if (c.statut === "brouillon" || c.statut === "annulee") return null;
    var corps = [];
    if (c.livreur) {
      var lv = c.livreur;
      var etapes = [];
      if (c.priseLe) etapes.push("Prise en charge " + ilYa(t(c.priseLe)));
      if (c.livreeLe) etapes.push("livrée le " + fmtDateHeure.format(new Date(c.livreeLe)));
      corps.push(el("p", { className: "livraison__nom" }, [icone("a-camion"), el("strong", { text: lv.nom }), el("span", { text: lv.telephone })]));
      if (etapes.length) corps.push(el("p", { className: "detail__aide", text: etapes.join(", ") }));
      corps.push(el("div", { className: "livraison__actions" }, [
        el("a", { className: "bouton bouton--contour bouton--petit", href: "tel:" + String(lv.telephone || "").replace(/[^\d+]/g, "") }, [icone("a-tel"), "Appeler le livreur"]),
        el("a", {
          className: "bouton bouton--contour bouton--petit", target: "_blank", rel: "noopener",
          href: "https://wa.me/" + telInternational(lv.telephone) + "?text=" + encodeURIComponent("Bonjour " + prenomDe(lv.nom) + ", c'est Osmart. À propos de la commande " + c.ref + " (" + prenom(c) + ", " + ((c.client && c.client.ville) || "") + ") : "),
        }, [icone("a-whatsapp"), "WhatsApp"]),
      ]));
    } else if (c.statut === "nouvelle" || c.statut === "confirmee") {
      if (etat.demo && etat.livreurs === null) etat.livreurs = livreursDemo();
      corps.push(el("p", { className: "detail__aide detail__aide--bloc", text: "Aucun livreur n'a encore pris cette commande. Vos livreurs actifs ont reçu une alerte sur leur téléphone." }));
      var actifs = (etat.livreurs || []).filter(function (l) { return l.actif; });
      if (etat.livreurs === null && !etat.erreurLivreurs) {
        corps.push(el("p", { className: "detail__aide", text: "Chargement des livreurs…" }));
        chargerLivreurs().then(function () { if (etat.ouverte === c.ref && $("#detail").open) ouvrirDetail(c.ref); });
      } else if (!actifs.length) {
        corps.push(el("button", { type: "button", className: "bouton bouton--contour bouton--petit", "data-cle": "gerer-livreurs", onclick: ouvrirLivreurs }, [icone("a-camion"), etat.livreurs && etat.livreurs.length ? "Gérer les livreurs" : "Ajouter un livreur"]));
      } else {
        var choix = el("select", { id: "detail-livreur", "data-cle": "prevenir-choix" }, actifs.map(function (l) {
          return el("option", { value: l.id, text: l.nom + (l.notifications ? "" : " (alertes non activées)") });
        }));
        var envoyer = el("a", { className: "bouton bouton--whatsapp bouton--petit", target: "_blank", rel: "noopener", "data-cle": "prevenir-envoyer" }, [icone("a-whatsapp"), "Envoyer"]);
        var majLien = function () {
          var l = actifs.filter(function (x) { return x.id === choix.value; })[0] || actifs[0];
          envoyer.href = "https://wa.me/" + telInternational(l.telephone) + "?text=" + encodeURIComponent(messageCommandeLivreur(c, l));
        };
        choix.addEventListener("change", majLien);
        majLien();
        corps.push(el("div", { className: "prevenir" }, [
          el("label", { for: "detail-livreur", text: "Prévenir un livreur sur WhatsApp" }),
          el("div", { className: "prevenir__ligne" }, [choix, envoyer]),
          el("button", { type: "button", className: "lien-discret", "data-cle": "gerer-livreurs", onclick: ouvrirLivreurs }, ["Gérer les livreurs"]),
        ]));
      }
    } else {
      corps.push(el("p", { className: "detail__aide detail__aide--bloc", text: c.statut === "livree"
        ? "Marquée livrée depuis le tableau de bord, sans livreur de l'application."
        : "Passée « En livraison » depuis le tableau de bord, sans livreur de l'application." }));
    }
    return el("section", { className: "detail__bloc", "aria-labelledby": "detail-livraison" }, [el("h3", { id: "detail-livraison", text: "Livraison" })].concat(corps));
  }

  /* Message WhatsApp pour confier une commande à un livreur */
  function messageCommandeLivreur(c, l) {
    var cl = c.client || {};
    return "Bonjour " + prenomDe(l.nom) + " 👋 Nouvelle commande Osmart " + c.ref + "\n" +
      "📍 " + [cl.adresse, cl.ville].filter(Boolean).join(", ") + "\n" +
      "👤 " + (prenom(c) || "Client") + "\n" +
      "📦 " + resumeLignes(c) + "\n" +
      "💰 À encaisser : " + prix(c.total) + "\n\n" +
      "Prenez-la dans l'application pour avoir l'itinéraire et le numéro du client : " + APPLI_LIVREUR + "/#" + c.ref;
  }

  function ouvrirDetail(ref) {
    var c = etat.commandes.filter(function (x) { return x.ref === ref; })[0];
    var d = $("#detail");
    if (!c) { if (d.open) d.close(); return; }
    etat.ouverte = ref;
    var cl = c.client || {};
    var s = statut(c);
    // Après une mise à jour, le focus revient sur le même bouton
    var focus = d.open && document.activeElement && d.contains(document.activeElement) ? document.activeElement.getAttribute("data-cle") : null;
    d.textContent = "";

    var fermer = el("button", { type: "button", className: "bouton-ico", "aria-label": "Fermer", "data-cle": "fermer", onclick: function () { d.close(); } }, [icone("a-croix")]);
    var entete = el("div", { className: "detail__entete" }, [
      el("div", null, [
        el("h2", { id: "detail-titre", text: "Commande " + c.ref }),
        el("p", { className: "detail__date", text: (c.valideeLe ? "Validée le " + fmtDateHeure.format(new Date(c.valideeLe)) : "Dernière activité " + ilYa(t(c.majLe))) }),
      ]),
      fermer,
    ]);

    var wa = el("a", { className: "bouton bouton--whatsapp", href: "https://wa.me/" + telInternational(cl.telephone) + "?text=" + encodeURIComponent(messageWhatsApp(c)), target: "_blank", rel: "noopener" }, [icone("a-whatsapp"), libelleWhatsApp(c)]);
    var appeler = el("a", { className: "bouton bouton--contour", href: "tel:" + String(cl.telephone || "").replace(/[^\d+]/g, "") }, [icone("a-tel"), "Appeler"]);

    var client = el("section", { className: "detail__bloc", "aria-label": "Client" }, [
      el("div", { className: "detail__statut" }, [badge(c), s === "abandonne" ? el("span", { className: "detail__aide", text: "Le client a saisi ses coordonnées mais n'a pas validé." }) : null]),
      el("p", { className: "detail__nom", text: cl.nom || "—" }),
      el("dl", { className: "detail__infos" }, [
        el("div", null, [el("dt", { text: "Téléphone" }), el("dd", { text: cl.telephone || "—" })]),
        el("div", null, [el("dt", { text: "Ville" }), el("dd", { text: cl.ville || "Non renseignée" })]),
        el("div", null, [el("dt", { text: "Adresse" }), el("dd", { text: cl.adresse || "Non renseignée" })]),
        cl.remarque ? el("div", null, [el("dt", { text: "Remarque" }), el("dd", { text: cl.remarque })]) : null,
        c.position ? el("div", null, [el("dt", { text: "Position" }), el("dd", null, [
          el("a", { className: "lien-carte", href: lienCarte(c.position), target: "_blank", rel: "noopener" }, [icone("a-position"), "Voir sur Google Maps"]),
          c.position.precision ? el("small", { className: "detail__precision", text: " précision ≈ " + nombre(c.position.precision) + " m" }) : null,
        ])]) : null,
      ]),
      el("div", { className: "detail__actions" }, [wa, appeler]),
    ]);

    var livraison = blocLivraison(c);

    var produits = el("section", { className: "detail__bloc", "aria-labelledby": "detail-produits" }, [
      el("h3", { id: "detail-produits", text: "Produits" }),
      el("ul", { className: "detail__lignes" }, (c.lignes || []).map(function (l) {
        return el("li", null, [el("span", { text: l.q + " × " + l.nom }), el("strong", { text: prix(l.sousTotal) })]);
      }).concat([el("li", { className: "detail__total" }, [el("span", { text: "Total à encaisser" }), el("strong", { text: prix(c.total) })])])),
    ]);

    var statuts = el("section", { className: "detail__bloc", "aria-labelledby": "detail-statut" }, [
      el("h3", { id: "detail-statut", text: c.statut === "brouillon" ? "Transformer en commande" : "Changer le statut" }),
      el("div", { className: "detail__statuts", role: "group", "aria-label": "Statut de la commande" }, STATUTS_ADMIN.map(function (st) {
        return el("button", {
          type: "button", className: "puce-statut puce-statut--" + st, "aria-pressed": String(c.statut === st), "data-cle": "statut-" + st,
          onclick: function () { if (c.statut !== st) modifier(c.ref, { statut: st }, "Statut : " + LIBELLES[st]); },
        }, [LIBELLES[st]]);
      })),
    ]);

    var zoneNote = el("textarea", { id: "detail-note", rows: "3", maxlength: "1000", placeholder: "Ex. client rappelé, livraison jeudi après-midi" });
    zoneNote.value = c.note || "";
    var note = el("section", { className: "detail__bloc", "aria-labelledby": "detail-note-titre" }, [
      el("h3", null, [el("label", { id: "detail-note-titre", for: "detail-note", text: "Note interne" })]),
      zoneNote,
      el("button", { type: "button", className: "bouton bouton--contour bouton--petit", "data-cle": "note", onclick: function () { modifier(c.ref, { note: zoneNote.value }, "Note enregistrée"); } }, ["Enregistrer la note"]),
    ]);

    var historique = el("section", { className: "detail__bloc", "aria-labelledby": "detail-historique" }, [
      el("h3", { id: "detail-historique", text: "Historique" }),
      el("ol", { className: "detail__historique" }, (c.historique || []).slice().reverse().map(function (h) {
        var lib = h.statut === "brouillon" ? "Panier commencé" : h.statut === "nouvelle" && !h.par ? "Commande validée par le client" : LIBELLES[h.statut] || h.statut;
        if (h.par && h.par !== "admin") lib += " (" + h.par + ")";
        return el("li", null, [el("strong", { text: lib }), el("span", { text: fmtDateHeure.format(new Date(h.le)) })]);
      })),
    ]);

    var supprimer = el("button", {
      type: "button", className: "bouton bouton--danger bouton--petit",
      onclick: function () {
        if (!window.confirm("Supprimer définitivement la commande " + c.ref + " ?")) return;
        supprimerCommande(c.ref);
      },
    }, ["Supprimer cette commande"]);

    d.appendChild(entete);
    d.appendChild(el("div", { className: "detail__corps" }, [client, livraison, produits, statuts, note, historique, el("div", { className: "detail__pied" }, [supprimer])]));
    if (!d.open) {
      d.showModal();
      fermer.focus();
    } else if (focus) {
      var cible = d.querySelector('[data-cle="' + focus + '"]');
      if (cible) cible.focus();
    }
  }

  function modifier(ref, changements, message) {
    var appliquer = function (nouvelle) {
      etat.commandes = etat.commandes.map(function (c) { return c.ref === ref ? nouvelle : c; });
      afficher();
      ouvrirDetail(ref);
      toast(message);
    };
    if (etat.demo) {
      var c = JSON.parse(JSON.stringify(etat.commandes.filter(function (x) { return x.ref === ref; })[0]));
      var maintenant = new Date().toISOString();
      if (changements.statut && changements.statut !== c.statut) {
        c.historique.push({ statut: changements.statut, le: maintenant, par: "admin" });
        if (!c.valideeLe) c.valideeLe = maintenant;
        if (["nouvelle", "confirmee", "annulee"].indexOf(changements.statut) !== -1) c.livreur = null;
        c.statut = changements.statut;
      }
      if (changements.note !== undefined) c.note = changements.note;
      c.majLe = maintenant;
      appliquer(c);
      return;
    }
    appel("PATCH", "/" + encodeURIComponent(ref), changements).then(function (d) {
      if (d.ok) appliquer(d.commande);
      else toast(d.erreur || "Modification impossible.");
    }).catch(function () { toast("Connexion impossible, réessayez."); });
  }

  function supprimerCommande(ref) {
    var retirer = function () {
      etat.commandes = etat.commandes.filter(function (c) { return c.ref !== ref; });
      $("#detail").close();
      afficher();
      toast("Commande " + ref + " supprimée");
    };
    if (etat.demo) { retirer(); return; }
    appel("DELETE", "/" + encodeURIComponent(ref)).then(function (d) {
      if (d.ok) retirer(); else toast(d.erreur || "Suppression impossible.");
    }).catch(function () { toast("Connexion impossible, réessayez."); });
  }

  /* ========================================================================
     9. EXPORT CSV (s'ouvre dans Excel, Numbers ou Google Sheets)
     ======================================================================== */
  function exporterCsv() {
    var lignes = listeFiltree(etat.dernierePeriode || []);
    var cellule = function (v) {
      var s = String(v == null ? "" : v);
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // empêche l'exécution de formules
      return '"' + s.replace(/"/g, '""') + '"';
    };
    var entete = ["Référence", "Statut", "Créée le", "Validée le", "Nom", "Téléphone", "Ville", "Adresse", "Remarque", "Produits", "Articles", "Total (MAD)", "Livreur", "Note"];
    var corps = lignes.map(function (c) {
      var cl = c.client || {};
      return [c.ref, LIBELLES[statut(c)], c.creeLe, c.valideeLe || "", cl.nom, cl.telephone, cl.ville, cl.adresse, cl.remarque, resumeLignes(c), c.articles, c.total, c.livreur ? c.livreur.nom : "", c.note].map(cellule).join(";");
    });
    var csv = "﻿" + [entete.map(cellule).join(";")].concat(corps).join("\r\n");
    var url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    var a = el("a", { href: url, download: "commandes-osmart-" + new Date().toISOString().slice(0, 10) + ".csv" });
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1000);
    toast(lignes.length + " commande" + (lignes.length > 1 ? "s" : "") + " exportée" + (lignes.length > 1 ? "s" : ""));
  }

  /* ========================================================================
     10. LIVREURS — ajout, code d'accès envoyé par WhatsApp, alertes
     ------------------------------------------------------------------------
     Chaque livreur a un code à 6 chiffres, montré une seule fois ici puis
     stocké chiffré par la boutique. Il se connecte à l'application livreur
     (site séparé) avec son numéro et ce code.
     ======================================================================== */
  function prenomDe(nom) { return String(nom || "").split(/\s+/)[0]; }
  function groupeCode(code) { return String(code).replace(/^(\d{3})(\d{3})$/, "$1 $2"); }

  function livreursDemo() {
    return LIVREURS_DEMO.map(function (l, i) {
      return {
        id: l.id, nom: l.nom, telephone: l.telephone, actif: true, creeLe: null,
        notifications: i === 0 ? 1 : 0,
        livrees: etat.commandes.filter(function (c) { return c.statut === "livree" && c.livreur && c.livreur.id === l.id; }).length,
        derniereLivraison: null,
      };
    });
  }

  function chargerLivreurs() {
    if (etat.demo) { etat.livreurs = livreursDemo(); return Promise.resolve(true); }
    if (etat.livreursEnCours) return etat.livreursEnCours;
    etat.livreursEnCours = appel("GET", "", null, API_LIVREURS).then(function (d) {
      etat.livreursEnCours = null;
      if (d.ok) { etat.livreurs = d.livreurs; etat.erreurLivreurs = ""; return true; }
      etat.erreurLivreurs = d.http === 401 ? "Session expirée : reconnectez-vous." : d.erreur || "Les livreurs ne sont pas disponibles (erreur " + d.http + ").";
      return false;
    }).catch(function () {
      etat.livreursEnCours = null;
      etat.erreurLivreurs = "Connexion impossible. Vérifiez internet et réessayez.";
      return false;
    });
    return etat.livreursEnCours;
  }

  function ouvrirLivreurs() {
    var d = $("#livreurs");
    if ($("#detail").open) $("#detail").close();
    afficherLivreurs();
    if (!d.open) d.showModal();
    $('[data-cle="fermer"]', d).focus();
    chargerLivreurs().then(function () { if (d.open) afficherLivreurs(); });
  }

  function afficherLivreurs() {
    var d = $("#livreurs");
    var actif = document.activeElement && d.contains(document.activeElement) ? document.activeElement.getAttribute("data-cle") : null;
    var champNom = $("#nouveau-nom", d);
    var champTel = $("#nouveau-tel", d);
    var saisie = { nom: champNom ? champNom.value : "", tel: champTel ? champTel.value : "" };
    var defilement = $(".detail__corps", d) ? $(".detail__corps", d).scrollTop : 0;
    d.textContent = "";

    d.appendChild(el("div", { className: "detail__entete" }, [
      el("div", null, [
        el("h2", { id: "livreurs-titre", text: "Livreurs" }),
        el("p", { className: "detail__date", text: "Ils reçoivent une alerte sur leur téléphone à chaque nouvelle commande." }),
      ]),
      el("button", { type: "button", className: "bouton-ico", "aria-label": "Fermer", "data-cle": "fermer", onclick: function () { d.close(); } }, [icone("a-croix")]),
    ]));

    var blocs = [];
    if (etat.demo) blocs.push(el("p", { className: "livreurs__demo" }, [icone("a-alerte"), el("span", { text: "Démonstration : livreurs fictifs. Connectez-vous avec le mot de passe pour ajouter les vôtres." })]));
    if (etat.codeAffiche) blocs.push(blocCode(etat.codeAffiche));
    if (!etat.demo) blocs.push(formulaireLivreur(saisie));
    blocs.push(listeLivreurs());
    blocs.push(blocMarche());
    var corps = el("div", { className: "detail__corps" }, blocs);
    d.appendChild(corps);
    corps.scrollTop = defilement;
    var cible = actif && d.querySelector('[data-cle="' + actif + '"]');
    if (cible) cible.focus();
  }

  function messageCodeLivreur(l, code) {
    return "Bonjour " + prenomDe(l.nom) + " 👋\n" +
      "Voici votre accès à l'application Osmart Livreur :\n" + APPLI_LIVREUR + "\n\n" +
      "Numéro : " + l.telephone + "\n" +
      "Code : " + code + "\n\n" +
      "1. Ouvrez le lien sur votre téléphone.\n" +
      "2. Sur iPhone : touchez Partager puis « Sur l'écran d'accueil », et ouvrez l'application depuis l'écran d'accueil.\n" +
      "3. Connectez-vous puis touchez « Activer les alertes » : vous serez prévenu à chaque nouvelle commande.\n\n" +
      "Ne donnez ce code à personne.";
  }

  function blocCode(x) {
    var message = messageCodeLivreur(x.livreur, x.code);
    return el("section", { className: "detail__bloc code-livreur", "aria-labelledby": "code-titre" }, [
      el("h3", { id: "code-titre", text: "Code de " + x.livreur.nom }),
      el("p", { className: "code-livreur__code", text: groupeCode(x.code) }),
      el("p", { className: "detail__aide", text: "Ce code n'est montré qu'une fois. Envoyez-le maintenant, avec le lien de l'application." }),
      el("div", { className: "code-livreur__actions" }, [
        el("a", {
          className: "bouton bouton--whatsapp", target: "_blank", rel: "noopener", "data-cle": "code-wa",
          href: "https://wa.me/" + telInternational(x.livreur.telephone) + "?text=" + encodeURIComponent(message),
        }, [icone("a-whatsapp"), "Envoyer par WhatsApp"]),
        el("button", { type: "button", className: "bouton bouton--contour", "data-cle": "code-copier", onclick: function () { copier(message, this); } }, [icone("a-copie"), "Copier le message"]),
      ]),
      el("button", { type: "button", className: "bouton bouton--discret bouton--petit", "data-cle": "code-fini", onclick: function () { etat.codeAffiche = null; afficherLivreurs(); $('#livreurs [data-cle="fermer"]').focus(); } }, ["C'est envoyé : masquer le code"]),
    ]);
  }

  function copier(texte, bouton) {
    var fini = function (ok) { toast(ok ? "Message copié : collez-le dans WhatsApp" : "Copie impossible sur cet appareil"); if (bouton) bouton.focus(); };
    var ancien = function () {
      var z = el("textarea", { readonly: "", "aria-hidden": "true" });
      z.value = texte;
      z.style.position = "fixed";
      z.style.opacity = "0";
      $("#livreurs").appendChild(z);
      z.select();
      var ok = false;
      try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
      z.remove();
      return ok;
    };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(texte).then(function () { fini(true); }, function () { fini(ancien()); });
    else fini(ancien());
  }

  function formulaireLivreur(saisie) {
    var erreur = el("p", { className: "livreurs__erreur", id: "nouveau-erreur", role: "alert" });
    var nom = el("input", { id: "nouveau-nom", name: "nom", type: "text", autocomplete: "off", maxlength: "60", required: "", "data-cle": "nouveau-nom", placeholder: "Ex. Karim Benali", "aria-describedby": "nouveau-erreur" });
    var tel = el("input", { id: "nouveau-tel", name: "telephone", type: "tel", inputmode: "tel", autocomplete: "off", maxlength: "20", required: "", "data-cle": "nouveau-tel", placeholder: "06 12 34 56 78", "aria-describedby": "nouveau-erreur" });
    nom.value = saisie.nom;
    tel.value = saisie.tel;
    var bouton = el("button", { type: "submit", className: "bouton bouton--primaire", "data-cle": "nouveau-ok" }, [icone("a-cle"), "Ajouter et créer son code"]);
    var form = el("form", { className: "detail__bloc livreurs__form", novalidate: "", "aria-labelledby": "nouveau-titre" }, [
      el("h3", { id: "nouveau-titre", text: "Ajouter un livreur" }),
      el("div", { className: "champ" }, [el("label", { for: "nouveau-nom", text: "Nom" }), nom]),
      el("div", { className: "champ" }, [el("label", { for: "nouveau-tel", text: "Téléphone (celui de son WhatsApp)" }), tel]),
      erreur,
      bouton,
    ]);
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (nom.value.trim().length < 2) { erreur.textContent = "Indiquez le nom du livreur."; nom.focus(); return; }
      if (tel.value.replace(/\D/g, "").length < 9) { erreur.textContent = "Indiquez son numéro (ex. 06 12 34 56 78)."; tel.focus(); return; }
      bouton.disabled = true;
      erreur.textContent = "";
      appel("POST", "", { nom: nom.value.trim(), telephone: tel.value.trim() }, API_LIVREURS).then(function (d) {
        bouton.disabled = false;
        if (!d.ok) { erreur.textContent = d.erreur || "Ajout impossible (erreur " + d.http + ")."; return; }
        nom.value = "";
        tel.value = "";
        etat.livreurs = (etat.livreurs || []).concat([d.livreur]);
        etat.codeAffiche = { livreur: d.livreur, code: d.code };
        afficherLivreurs();
        $("#livreurs .detail__corps").scrollTop = 0;
        $('#livreurs [data-cle="code-wa"]').focus();
        toast("Livreur ajouté : " + d.livreur.nom);
      }).catch(function () {
        bouton.disabled = false;
        erreur.textContent = "Connexion impossible, réessayez.";
      });
    });
    return form;
  }

  function listeLivreurs() {
    var n = etat.livreurs ? etat.livreurs.length : 0;
    var contenu;
    if (etat.livreurs === null) {
      contenu = etat.erreurLivreurs
        ? el("div", { className: "livreurs__vide" }, [
          el("p", { className: "livreurs__erreur", text: etat.erreurLivreurs }),
          el("button", {
            type: "button", className: "bouton bouton--contour bouton--petit", "data-cle": "reessayer",
            onclick: function () { etat.erreurLivreurs = ""; afficherLivreurs(); chargerLivreurs().then(afficherLivreurs); },
          }, ["Réessayer"]),
        ])
        : el("p", { className: "detail__aide", text: "Chargement…" });
    } else if (!n) {
      contenu = el("p", { className: "detail__aide", text: "Aucun livreur pour l'instant. Ajoutez le premier ci-dessus : un code à 6 chiffres sera créé pour lui." });
    } else {
      contenu = el("ul", { className: "livreurs__liste" }, etat.livreurs.slice().sort(function (a, b) {
        return (b.actif ? 1 : 0) - (a.actif ? 1 : 0) || String(a.nom).localeCompare(String(b.nom), "fr");
      }).map(carteLivreur));
    }
    return el("section", { className: "detail__bloc", "aria-labelledby": "liste-livreurs-titre" }, [
      el("h3", { id: "liste-livreurs-titre", text: "Vos livreurs" + (n ? " (" + n + ")" : "") }),
      contenu,
    ]);
  }

  function carteLivreur(l) {
    var enCours = etat.commandes.filter(function (c) { return c.statut === "expediee" && c.livreur && c.livreur.id === l.id; }).length;
    var stats = l.livrees
      ? l.livrees + " livraison" + (l.livrees > 1 ? "s" : "") + (l.derniereLivraison ? " · dernière " + ilYa(t(l.derniereLivraison)) : "")
      : "Aucune livraison pour l'instant";
    if (enCours) stats = enCours + " en cours · " + stats;
    return el("li", { className: "livreur" + (l.actif ? "" : " livreur--eteint") }, [
      el("div", { className: "livreur__tete" }, [
        el("p", { className: "livreur__nom", text: l.nom }),
        el("a", { className: "livreur__tel", href: "tel:" + String(l.telephone || "").replace(/[^\d+]/g, ""), text: l.telephone }),
      ]),
      el("div", { className: "livreur__pastilles" }, [
        el("span", { className: "pastille " + (l.actif ? "pastille--bon" : "pastille--eteinte"), text: l.actif ? "Actif" : "Désactivé" }),
        el("span", { className: "pastille " + (l.notifications ? "pastille--bon" : "pastille--alerte"), text: l.notifications ? "Alertes activées" : "Alertes pas encore activées" }),
      ]),
      el("p", { className: "livreur__stats", text: stats }),
      etat.demo ? null : el("div", { className: "livreur__actions" }, [
        el("button", { type: "button", className: "bouton bouton--contour bouton--petit", "data-cle": "code-" + l.id, onclick: function () { nouveauCodeLivreur(l); } }, [icone("a-cle"), "Nouveau code"]),
        el("button", {
          type: "button", className: "bouton bouton--contour bouton--petit", "data-cle": "actif-" + l.id,
          onclick: function () { modifierLivreur(l, { actif: !l.actif }, (l.actif ? "Accès désactivé : " : "Accès réactivé : ") + l.nom); },
        }, [l.actif ? "Désactiver" : "Réactiver"]),
        el("button", { type: "button", className: "bouton bouton--danger bouton--petit", "data-cle": "suppr-" + l.id, onclick: function () { supprimerLivreur(l); } }, ["Supprimer"]),
      ]),
    ]);
  }

  function nouveauCodeLivreur(l) {
    if (!window.confirm("Créer un nouveau code pour " + l.nom + " ? L'ancien code ne marchera plus et son téléphone sera déconnecté.")) return;
    modifierLivreur(l, { nouveauCode: true }, "Nouveau code créé");
  }

  function modifierLivreur(l, changements, message) {
    appel("PATCH", "/" + encodeURIComponent(l.id), changements, API_LIVREURS).then(function (d) {
      if (!d.ok) { toast(d.erreur || "Modification impossible."); return; }
      etat.livreurs = (etat.livreurs || []).map(function (x) { return x.id === l.id ? d.livreur : x; });
      if (d.code) etat.codeAffiche = { livreur: d.livreur, code: d.code };
      afficherLivreurs();
      if (d.code) {
        $("#livreurs .detail__corps").scrollTop = 0;
        $('#livreurs [data-cle="code-wa"]').focus();
      }
      toast(message);
    }).catch(function () { toast("Connexion impossible, réessayez."); });
  }

  function supprimerLivreur(l) {
    if (!window.confirm("Supprimer " + l.nom + " ? Ce livreur ne pourra plus se connecter à l'application.")) return;
    appel("DELETE", "/" + encodeURIComponent(l.id), null, API_LIVREURS).then(function (d) {
      if (!d.ok) { toast(d.erreur || "Suppression impossible."); return; }
      etat.livreurs = (etat.livreurs || []).filter(function (x) { return x.id !== l.id; });
      if (etat.codeAffiche && etat.codeAffiche.livreur.id === l.id) etat.codeAffiche = null;
      afficherLivreurs();
      $('#livreurs [data-cle="fermer"]').focus();
      toast("Livreur supprimé : " + l.nom);
    }).catch(function () { toast("Connexion impossible, réessayez."); });
  }

  function blocMarche() {
    return el("section", { className: "detail__bloc", "aria-labelledby": "marche-titre" }, [
      el("h3", { id: "marche-titre", text: "Comment ça marche" }),
      el("ol", { className: "etapes" }, [
        el("li", { text: "Ajoutez le livreur ici : un code à 6 chiffres est créé." }),
        el("li", { text: "Envoyez-lui le code par WhatsApp avec le bouton vert. Le lien de l'application est dans le message." }),
        el("li", { text: "Sur son téléphone, le livreur ouvre le lien, se connecte et touche « Activer les alertes ». Sur iPhone, il faut d'abord ajouter l'application à l'écran d'accueil (Partager › Sur l'écran d'accueil)." }),
        el("li", { text: "À chaque commande, les livreurs actifs reçoivent une alerte. Le premier qui la prend la fait passer « En livraison » ici, et le client voit son prénom et son numéro." }),
      ]),
      el("a", { className: "bouton bouton--contour bouton--petit", href: APPLI_LIVREUR + "/", target: "_blank", rel: "noopener" }, [icone("a-lien"), "Ouvrir l'application livreur"]),
    ]);
  }

  /* ========================================================================
     11. MODE DÉMONSTRATION — commandes et livreurs FICTIFS, générés dans le navigateur
     ======================================================================== */
  var LIVREURS_DEMO = [
    { id: "demo-1", nom: "Karim B. (fictif)", telephone: "06 00 00 00 01" },
    { id: "demo-2", nom: "Hamza E. (fictif)", telephone: "06 00 00 00 02" },
  ];

  function genererDemo() {
    var CAT = window.OsmartCatalogue;
    if (!CAT) return [];
    var graine = 7;
    var hasard = function () { graine = (graine * 16807) % 2147483647; return (graine - 1) / 2147483646; };
    var choisir = function (l) { return l[Math.floor(hasard() * l.length)]; };
    var prenoms = ["Salma", "Youssef", "Khadija", "Mehdi", "Imane", "Omar", "Nadia", "Karim", "Fatima Zahra", "Hamza", "Sara", "Rachid", "Meryem", "Anas", "Houda", "Amine"];
    var initiales = "ABCDEFHKLMNORSTZ";
    var villes = ["Casablanca", "Casablanca", "Casablanca", "Rabat", "Rabat", "Marrakech", "Tanger", "Fès", "Agadir", "Meknès", "Kénitra", "Oujda", "Tétouan", "El Jadida"];
    var populaires = ["carafe", "carafe", "carafe", "pack", "pack", "cartouches", "cartouches", "douche", "douche", "filtre-robinet", "fontaine", "carafe-mini", "pack-maison", "gourde", "cartouches-6", "osmoseur", "testeur", "verres", "pack-famille"];
    var alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
    var liste = [];
    var maintenant = Date.now();
    for (var i = 0; i < 96; i++) {
      var age = Math.pow(hasard(), 1.35) * 75 * JOUR; // plus de commandes récentes
      var quand = maintenant - age;
      var ref = "OSM-";
      for (var k = 0; k < 6; k++) ref += choisir(alphabet.split(""));
      var nb = hasard() < 0.72 ? 1 : 2;
      var lignes = [];
      for (var j = 0; j < nb; j++) {
        var p = CAT.trouver(choisir(populaires));
        if (lignes.some(function (l) { return l.id === p.id; })) continue;
        var q = hasard() < 0.85 ? 1 : 2;
        lignes.push({ id: p.id, nom: p.nom, prix: p.prix, q: q, sousTotal: p.prix * q });
      }
      var tirage = hasard();
      var statutDemo = tirage < 0.24 ? "brouillon" : age < 1.5 * JOUR ? (tirage < 0.6 ? "nouvelle" : "confirmee") :
        age < 4 * JOUR ? (tirage < 0.4 ? "nouvelle" : tirage < 0.7 ? "confirmee" : "expediee") :
        tirage < 0.9 ? "livree" : "annulee";
      if (i < 2) { statutDemo = "brouillon"; quand = maintenant - (i + 1) * 3 * 3600000; }
      if (i === 2) { statutDemo = "nouvelle"; quand = maintenant - 40 * 60000; }
      var iso = new Date(quand).toISOString();
      var historique = [{ statut: "brouillon", le: new Date(quand - 4 * 60000).toISOString() }];
      if (statutDemo !== "brouillon") historique.push({ statut: "nouvelle", le: iso });
      ["confirmee", "expediee", "livree"].forEach(function (st, n) {
        if (STATUTS_ADMIN.indexOf(statutDemo) > n) historique.push({ statut: st, le: new Date(quand + (n + 1) * 7 * 3600000).toISOString(), par: "admin" });
      });
      if (statutDemo === "annulee") historique.push({ statut: "annulee", le: new Date(quand + 5 * 3600000).toISOString(), par: "admin" });
      var tel = "06" + String(Math.floor(hasard() * 1e8)).padStart(8, "0");
      liste.push({
        ref: ref,
        statut: statutDemo,
        client: {
          nom: choisir(prenoms) + " " + choisir(initiales.split("")) + ". (fictif)",
          telephone: tel.replace(/(\d{2})(?=\d)/g, "$1 "),
          ville: statutDemo === "brouillon" && hasard() < 0.5 ? "" : choisir(villes),
          adresse: statutDemo === "brouillon" ? "" : "Adresse fictive n° " + (i + 1),
          remarque: hasard() < 0.12 ? "Livraison de préférence l'après-midi" : "",
        },
        lignes: lignes,
        total: lignes.reduce(function (s, l) { return s + l.sousTotal; }, 0),
        articles: lignes.reduce(function (s, l) { return s + l.q; }, 0),
        creeLe: historique[0].le,
        majLe: historique[historique.length - 1].le,
        valideeLe: statutDemo === "brouillon" ? null : iso,
        note: statutDemo === "confirmee" && hasard() < 0.4 ? "Client rappelé, d'accord pour la livraison." : "",
        livreur: statutDemo === "expediee" || statutDemo === "livree" ? choisir(LIVREURS_DEMO) : null,
        historique: historique,
      });
    }
    return liste;
  }

  /* ========================================================================
     12. AFFICHAGE GLOBAL ET DÉMARRAGE
     ======================================================================== */
  function afficher() {
    var b = bornes(etat.periode);
    var liste = dansPeriode(etat.commandes, b);
    etat.dernierePeriode = liste;
    var m = mesures(liste);
    var avant = mesures(dansPeriode(etat.commandes, bornes(etat.periode, true)));
    $$(".filtre").forEach(function (f) { f.setAttribute("aria-pressed", String(f.dataset.periode === etat.periode)); });
    afficherKpis(m, avant);
    afficherGrapheJours(liste, b);
    afficherClassements(m);
    afficherListe(liste);
    if ($("#detail").open && etat.ouverte) ouvrirDetail(etat.ouverte);
  }

  // Un mot de passe copié-collé sur iPad ou téléphone arrive souvent avec des
  // espaces, des guillemets ou des accents graves autour : on les retire.
  function nettoyerMdp(v) {
    return String(v || "")
      .replace(/[\u2010-\u2015\u2212]/g, "-")
      .replace(/^[\s`'"«»“”‘’]+|[\s`'"«»“”‘’]+$/g, "");
  }

  function oublierLivreurs() {
    etat.livreurs = null;
    etat.erreurLivreurs = "";
    etat.codeAffiche = null;
    if ($("#livreurs").open) $("#livreurs").close();
  }

  function demarrer() {
    $("#voir-mdp").addEventListener("click", function () {
      var champ = $("#mdp");
      var visible = champ.type === "password";
      champ.type = visible ? "text" : "password";
      this.setAttribute("aria-pressed", String(visible));
      this.setAttribute("aria-label", visible ? "Masquer le mot de passe" : "Afficher le mot de passe");
    });
    $("#form-connexion").addEventListener("submit", function (e) {
      e.preventDefault();
      var mdp = nettoyerMdp($("#mdp").value);
      $("#mdp").value = mdp;
      if (!mdp) { $("#connexion-erreur").textContent = "Saisissez le mot de passe."; return; }
      etat.mdp = mdp;
      etat.demo = false;
      var bouton = $('#form-connexion [type="submit"]');
      bouton.disabled = true;
      charger().then(function (ok) {
        bouton.disabled = false;
        if (!ok) return;
        garderMdp(mdp, $("#se-souvenir").checked);
        $("#mdp").value = "";
        $("#mdp").type = "password";
        $("#voir-mdp").setAttribute("aria-pressed", "false");
        demarrerRafraichissement();
      });
    });
    $("#bouton-livreurs").addEventListener("click", ouvrirLivreurs);
    $("#livreurs").addEventListener("click", function (e) { if (e.target === $("#livreurs")) $("#livreurs").close(); });
    $("#bouton-demo").addEventListener("click", function () {
      etat.demo = true;
      oublierLivreurs();
      etat.commandes = genererDemo();
      montrerApp();
      afficher();
      $("#maj").textContent = "Démonstration";
    });
    $("#quitter-demo").addEventListener("click", function () {
      etat.demo = false;
      etat.commandes = [];
      oublierLivreurs();
      montrerConnexion("");
    });
    $("#bouton-sortie").addEventListener("click", function () {
      oublierMdp();
      etat.mdp = null;
      etat.demo = false;
      etat.commandes = [];
      etat.connues = null;
      oublierLivreurs();
      montrerConnexion("Vous êtes déconnecté.");
    });
    $("#bouton-actualiser").addEventListener("click", function () {
      if (etat.demo) { afficher(); toast("Démonstration : rien à actualiser"); return; }
      charger().then(function (ok) { if (ok) toast("Liste à jour"); });
    });
    $("#bouton-csv").addEventListener("click", exporterCsv);
    $$(".filtre").forEach(function (f) {
      f.addEventListener("click", function () { etat.periode = f.dataset.periode; afficher(); });
    });
    var minuterie = null;
    $("#recherche").addEventListener("input", function (e) {
      clearTimeout(minuterie);
      minuterie = setTimeout(function () { etat.recherche = e.target.value; afficherListe(etat.dernierePeriode || []); }, 150);
    });
    $("#detail").addEventListener("click", function (e) { if (e.target === $("#detail")) $("#detail").close(); });
    $("#detail").addEventListener("close", function () { etat.ouverte = null; });
    // Le graphique se redessine à la bonne largeur (rotation de l'iPad…)
    var largeur = window.innerWidth;
    window.addEventListener("resize", function () {
      if (Math.abs(window.innerWidth - largeur) < 40 || $("#app").hidden) return;
      largeur = window.innerWidth;
      afficher();
    });
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible" && etat.mdp && !etat.demo) charger(true);
    });

    if (BOUTIQUE) $("#lien-boutique").href = BOUTIQUE + "/";

    // Démonstration demandée par l'adresse (…/#demo)
    if (window.location.hash === "#demo") { $("#bouton-demo").click(); return; }
    var mdp = lireMdp();
    if (mdp) {
      etat.mdp = mdp;
      charger().then(function (ok) { if (ok) demarrerRafraichissement(); });
    } else {
      montrerConnexion("");
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", demarrer);
  else demarrer();
})();
