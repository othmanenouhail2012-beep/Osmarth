/* ==========================================================================
   OSMART LIVREUR — Application du livreur
   --------------------------------------------------------------------------
   1. Connexion (téléphone + code donné dans le tableau de bord)
   2. Commandes disponibles -> « Prendre la commande »
   3. En cours : itinéraire Google Maps / Waze, appel, WhatsApp, « Livrée »
   4. Alertes : notifications (même téléphone verrouillé), son et vibration
   Tout texte venant d'une commande est inséré avec textContent.
   ========================================================================== */
(function () {
  "use strict";

  var CONFIG = window.OSMART_CONFIG || {};
  var BOUTIQUE = String(CONFIG.boutique || "").replace(/\/+$/, "");
  var API = BOUTIQUE + "/api/livreur";
  var CLE = "osmart-livreur-v1";
  var ACTUALISATION = 20000;

  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };

  var etat = {
    session: lire(),
    vue: "disponibles",
    donnees: null,
    connues: null,       // références déjà vues (pour signaler les nouvelles)
    position: null,      // position du livreur (distances)
    cible: (window.location.hash || "").replace("#", "") || null,
  };

  function lire() {
    try { return JSON.parse(window.localStorage.getItem(CLE)) || null; } catch (e) { return null; }
  }
  function garder(v) {
    etat.session = v;
    try { if (v) window.localStorage.setItem(CLE, JSON.stringify(v)); else window.localStorage.removeItem(CLE); } catch (e) { /* rien */ }
  }

  function el(balise, attrs, enfants) {
    var n = document.createElement(balise);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === "className") n.className = v;
      else if (k === "text") n.textContent = v;
      else if (k.indexOf("on") === 0) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : v);
    });
    (enfants || []).forEach(function (e) { if (e != null) n.appendChild(typeof e === "string" ? document.createTextNode(e) : e); });
    return n;
  }
  function icone(nom) {
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("aria-hidden", "true");
    var u = document.createElementNS("http://www.w3.org/2000/svg", "use");
    u.setAttribute("href", "#" + nom);
    svg.appendChild(u);
    return svg;
  }

  var nombre = function (n) { return new Intl.NumberFormat("fr-MA").format(n).replace(/ /g, " "); };
  var prix = function (n) { return nombre(n) + " MAD"; };
  var prenom = function (nom) { return String(nom || "").trim().split(/\s+/)[0] || ""; };
  var chiffres = function (t) { return String(t || "").replace(/[^\d+]/g, ""); };
  var internationnal = function (t) { return chiffres(t).replace(/^\+/, "").replace(/^00/, "").replace(/^0/, "212"); };

  function depuis(iso) {
    var min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (min < 1) return "à l'instant";
    if (min < 60) return "il y a " + min + " min";
    var h = Math.floor(min / 60);
    if (h < 24) return "il y a " + h + " h" + (min % 60 ? " " + String(min % 60).padStart(2, "0") : "");
    return new Date(iso).toLocaleDateString("fr-MA", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  }

  /* Distance à vol d'oiseau (km) */
  function distance(a, b) {
    var r = Math.PI / 180;
    var d = Math.sin((b.lat - a.lat) * r / 2) * Math.sin((b.lat - a.lat) * r / 2) +
      Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lng - a.lng) * r / 2) * Math.sin((b.lng - a.lng) * r / 2);
    return 6371 * 2 * Math.atan2(Math.sqrt(d), Math.sqrt(1 - d));
  }

  var timerToast = null;
  function toast(texte) {
    var t = $("#toast");
    t.textContent = texte;
    t.hidden = false;
    clearTimeout(timerToast);
    timerToast = setTimeout(function () { t.hidden = true; }, 4000);
  }

  function appel(methode, chemin, corps) {
    var entetes = { "Content-Type": "application/json" };
    if (etat.session) entetes.Authorization = "Bearer " + etat.session.jeton;
    return window.fetch(API + chemin, {
      method: methode, headers: entetes, cache: "no-store",
      body: corps ? JSON.stringify(corps) : undefined,
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { d.http = r.status; return d; });
    }).catch(function () { return { ok: false, http: 0, erreur: "Pas de connexion internet." }; });
  }

  /* ========================================================================
     SON ET VIBRATION (nouvelle commande, application ouverte)
     ======================================================================== */
  var audio = null;
  function preparerSon() {
    if (audio || !(window.AudioContext || window.webkitAudioContext)) return;
    try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { audio = null; }
  }
  function sonner() {
    if (navigator.vibrate) navigator.vibrate([250, 120, 250]);
    if (!audio) return;
    try {
      if (audio.state === "suspended") audio.resume();
      [0, 0.22, 0.44].forEach(function (decalage, i) {
        var o = audio.createOscillator();
        var g = audio.createGain();
        o.type = "sine";
        o.frequency.value = i === 2 ? 1175 : 880;
        g.gain.setValueAtTime(0.0001, audio.currentTime + decalage);
        g.gain.exponentialRampToValueAtTime(0.35, audio.currentTime + decalage + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + decalage + 0.18);
        o.connect(g).connect(audio.destination);
        o.start(audio.currentTime + decalage);
        o.stop(audio.currentTime + decalage + 0.2);
      });
    } catch (e) { /* pas de son */ }
  }
  document.addEventListener("pointerdown", preparerSon, { once: true });

  /* ========================================================================
     CONNEXION
     ======================================================================== */
  function montrerConnexion(message) {
    $("#app").hidden = true;
    $("#connexion").hidden = false;
    $("#connexion-erreur").textContent = message || "";
    document.title = "Osmart Livreur";
  }
  function montrerApp() {
    $("#connexion").hidden = true;
    $("#app").hidden = false;
    $("#nom-livreur").textContent = etat.session.livreur.nom;
    majAlertes();
  }

  $("#voir-code").addEventListener("click", function () {
    var c = $("#code");
    var visible = c.type === "password";
    c.type = visible ? "text" : "password";
    this.setAttribute("aria-pressed", String(visible));
    this.setAttribute("aria-label", visible ? "Masquer le code" : "Afficher le code");
  });

  $("#form-connexion").addEventListener("submit", function (e) {
    e.preventDefault();
    preparerSon();
    var tel = $("#telephone").value.trim();
    var code = $("#code").value.replace(/\D/g, "");
    if (!tel || !code) { $("#connexion-erreur").textContent = "Entrez votre numéro et votre code."; return; }
    var b = $('#form-connexion [type="submit"]');
    b.disabled = true;
    appel("POST", "/connexion", { telephone: tel, code: code }).then(function (d) {
      b.disabled = false;
      if (!d.ok) { $("#connexion-erreur").textContent = d.erreur || "Connexion impossible."; return; }
      garder({ jeton: d.jeton, livreur: d.livreur });
      $("#code").value = "";
      montrerApp();
      charger();
    });
  });

  $("#bouton-sortie").addEventListener("click", function () {
    if (!window.confirm("Se déconnecter de l'application livreur ?")) return;
    desabonner();
    garder(null);
    etat.donnees = null;
    etat.connues = null;
    montrerConnexion("Vous êtes déconnecté.");
  });

  /* ========================================================================
     CHARGEMENT DES COMMANDES
     ======================================================================== */
  var chargementEnCours = false;
  function charger(silencieux) {
    if (!etat.session || chargementEnCours) return Promise.resolve();
    chargementEnCours = true;
    return appel("GET", "/commandes").then(function (d) {
      chargementEnCours = false;
      if (d.http === 401 || d.http === 403) { garder(null); montrerConnexion(d.erreur || "Session expirée : reconnectez-vous."); return; }
      if (!d.ok) { if (!silencieux) toast(d.erreur || "Impossible de charger les commandes."); return; }
      signalerNouvelles(d.disponibles);
      etat.donnees = d;
      etat.session.livreur.nom = d.livreur.nom;
      $("#maj").textContent = "Mis à jour à " + new Date().toLocaleTimeString("fr-MA", { hour: "2-digit", minute: "2-digit" });
      afficher();
    });
  }

  function signalerNouvelles(disponibles) {
    var refs = disponibles.map(function (c) { return c.ref; });
    if (etat.connues) {
      var nouvelles = disponibles.filter(function (c) { return etat.connues.indexOf(c.ref) === -1; });
      if (nouvelles.length) {
        sonner();
        toast(nouvelles.length > 1 ? nouvelles.length + " nouvelles commandes !" : "Nouvelle commande à " + nouvelles[0].client.ville + " !");
      }
    }
    etat.connues = refs;
    document.title = (refs.length ? "(" + refs.length + ") " : "") + "Osmart Livreur";
  }

  /* ========================================================================
     AFFICHAGE
     ======================================================================== */
  function lienItineraire(c, appli) {
    var p = c.position;
    var adresse = [c.client.adresse, c.client.ville, "Maroc"].filter(Boolean).join(", ");
    if (appli === "waze") {
      return p ? "https://waze.com/ul?ll=" + p.lat + "," + p.lng + "&navigate=yes"
        : "https://waze.com/ul?q=" + encodeURIComponent(adresse) + "&navigate=yes";
    }
    return "https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=" +
      (p ? p.lat + "," + p.lng : encodeURIComponent(adresse));
  }

  function carte(c, type) {
    var dist = etat.position && c.position ? distance(etat.position, c.position) : null;
    var article = el("article", { className: "commande commande--" + type, id: c.ref, tabindex: "-1" });

    article.appendChild(el("div", { className: "commande__haut" }, [
      el("div", null, [
        el("p", { className: "commande__ville", text: c.client.ville || "Ville non précisée" }),
        el("p", { className: "commande__ref", text: c.ref + " · " + depuis(type === "livrees" ? c.livreeLe : (c.priseLe || c.valideeLe)) }),
      ]),
      el("div", { className: "commande__montant" }, [
        el("span", { text: type === "livrees" ? "Encaissé" : "À encaisser" }),
        el("strong", { text: prix(c.total) }),
      ]),
    ]));

    var infos = el("div", { className: "commande__infos" });
    infos.appendChild(el("p", { className: "commande__client" }, [
      el("strong", { text: type === "disponibles" ? prenom(c.client.nom) : c.client.nom }),
      type !== "disponibles" && c.client.telephone ? " · " + c.client.telephone : null,
    ]));
    infos.appendChild(el("p", { className: "commande__adresse" }, [icone("l-position"), el("span", { text: c.client.adresse || "Adresse non précisée" })]));
    var badges = el("p", { className: "commande__badges" });
    badges.appendChild(el("span", { className: "badge" + (c.position ? " badge--ok" : ""), text: c.position ? "Position GPS ✓" : "Adresse seulement" }));
    if (dist != null) badges.appendChild(el("span", { className: "badge", text: (dist < 1 ? Math.round(dist * 1000) + " m" : dist.toFixed(1).replace(".", ",") + " km") + " de vous" }));
    if (c.statut === "confirmee" && type === "disponibles") badges.appendChild(el("span", { className: "badge badge--ok", text: "Confirmée par téléphone" }));
    infos.appendChild(badges);
    if (c.client.remarque) infos.appendChild(el("p", { className: "commande__remarque", text: "« " + c.client.remarque + " »" }));
    article.appendChild(infos);

    var produits = el("ul", { className: "commande__produits", "aria-label": "Produits" });
    c.lignes.forEach(function (l) { produits.appendChild(el("li", null, [icone("l-colis"), el("span", { text: l.q + " × " + l.nom })])); });
    article.appendChild(produits);

    var actions = el("div", { className: "commande__actions" });
    if (type === "disponibles") {
      actions.appendChild(el("button", { type: "button", className: "bouton bouton--principal bouton--large", text: "Prendre la commande", onclick: function () { agir(c, "prendre", this); } }));
    } else if (type === "enCours") {
      var grille = el("div", { className: "commande__grille" }, [
        el("a", { className: "action action--carte", href: lienItineraire(c, "maps"), target: "_blank", rel: "noopener" }, [icone("l-carte"), "Google Maps"]),
        el("a", { className: "action action--waze", href: lienItineraire(c, "waze"), target: "_blank", rel: "noopener" }, [icone("l-navigation"), "Waze"]),
        el("a", { className: "action", href: "tel:" + chiffres(c.client.telephone) }, [icone("l-tel"), "Appeler"]),
        el("a", {
          className: "action action--whatsapp", target: "_blank", rel: "noopener",
          href: "https://wa.me/" + internationnal(c.client.telephone) + "?text=" + encodeURIComponent(
            "Bonjour " + prenom(c.client.nom) + ", je suis " + prenom(etat.session.livreur.nom) + ", livreur Osmart. Je suis en route avec votre commande " + c.ref + " (" + prix(c.total) + " à régler à la livraison)."),
        }, [icone("l-whatsapp"), "WhatsApp"]),
      ]);
      actions.appendChild(grille);
      actions.appendChild(el("button", { type: "button", className: "bouton bouton--succes bouton--large", onclick: function () { confirmerLivraison(c, this); } }, [icone("l-coche"), "Livrée · " + prix(c.total) + " encaissés"]));
      actions.appendChild(el("button", { type: "button", className: "lien-discret", text: "Je ne peux pas la livrer : rendre la commande", onclick: function () {
        if (window.confirm("Rendre la commande " + c.ref + " ? Elle redeviendra disponible pour les autres livreurs.")) agir(c, "rendre", this);
      } }));
    }
    if (actions.childNodes.length) article.appendChild(actions);
    return article;
  }

  function vide(texte, sous) {
    return el("div", { className: "vide" }, [icone("l-colis"), el("p", { className: "vide__titre", text: texte }), sous ? el("p", { text: sous }) : null]);
  }

  function afficher() {
    var d = etat.donnees;
    if (!d) return;
    ["disponibles", "enCours", "livrees"].forEach(function (v) {
      $("#nb-" + v).textContent = d[v].length;
      $("#nb-" + v).classList.toggle("est-actif", v === "disponibles" ? d[v].length > 0 : false);
    });
    $$(".onglet").forEach(function (o) { o.setAttribute("aria-pressed", String(o.dataset.vue === etat.vue)); });

    var liste = $("#liste");
    liste.textContent = "";
    var items = d[etat.vue];

    if (etat.vue === "livrees" && items.length) {
      var auj = new Date().toDateString();
      var duJour = items.filter(function (c) { return c.livreeLe && new Date(c.livreeLe).toDateString() === auj; });
      var somme = duJour.reduce(function (s, c) { return s + c.total; }, 0);
      liste.appendChild(el("div", { className: "bilan" }, [
        el("p", null, ["Aujourd'hui : ", el("strong", { text: duJour.length + " livraison" + (duJour.length > 1 ? "s" : "") })]),
        el("p", null, ["Encaissé : ", el("strong", { text: prix(somme) })]),
      ]));
    }

    if (!items.length) {
      liste.appendChild(etat.vue === "disponibles" ? vide("Aucune commande à prendre pour le moment.", "Vous serez prévenu dès qu'un client commande.")
        : etat.vue === "enCours" ? vide("Aucune livraison en cours.", "Prenez une commande dans l'onglet « Disponibles ».")
        : vide("Aucune livraison terminée récemment."));
    }
    items.forEach(function (c) { liste.appendChild(carte(c, etat.vue)); });

    // Ouverte depuis une notification : on montre la commande
    if (etat.cible) {
      var n = document.getElementById(etat.cible);
      if (n) {
        n.classList.add("est-cible");
        n.scrollIntoView({ block: "center" });
        n.focus({ preventScroll: true });
        etat.cible = null;
        if (window.history.replaceState) window.history.replaceState(null, "", window.location.pathname);
      }
    }
  }

  $$(".onglet").forEach(function (o) {
    o.addEventListener("click", function () {
      etat.vue = o.dataset.vue;
      afficher();
      window.scrollTo(0, 0);
    });
  });
  $("#bouton-actualiser").addEventListener("click", function () {
    actualiserPosition();
    charger().then(function () { toast("Liste à jour"); });
  });

  /* ========================================================================
     ACTIONS
     ======================================================================== */
  function agir(c, action, bouton) {
    if (bouton) bouton.disabled = true;
    appel("POST", "/commandes/" + encodeURIComponent(c.ref) + "/" + action).then(function (r) {
      if (bouton) bouton.disabled = false;
      if (!r.ok) {
        toast(r.erreur || "Action impossible.");
        charger(true);
        return;
      }
      if (action === "prendre") {
        toast("Commande prise ✓ Bonne route !");
        etat.vue = "enCours";
        etat.cible = c.ref;
      } else if (action === "livree") {
        toast("Livraison enregistrée ✓ Merci !");
      } else {
        toast("Commande rendue.");
      }
      charger(true);
    });
  }

  var aConfirmer = null;
  function confirmerLivraison(c, bouton) {
    var dlg = $("#confirmer");
    $("#confirmer-texte").textContent = "Commande " + c.ref + " remise à " + c.client.nom + " et " + prix(c.total) + " encaissés ?";
    aConfirmer = { c: c, bouton: bouton };
    if (typeof dlg.showModal === "function") dlg.showModal();
    else if (window.confirm($("#confirmer-texte").textContent)) agir(c, "livree", bouton);
  }
  $("#confirmer").addEventListener("close", function () {
    if (this.returnValue === "oui" && aConfirmer) agir(aConfirmer.c, "livree", aConfirmer.bouton);
    aConfirmer = null;
    this.returnValue = "";
  });

  /* ========================================================================
     POSITION DU LIVREUR (distances)
     ======================================================================== */
  function actualiserPosition() {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(function (p) {
      etat.position = { lat: p.coords.latitude, lng: p.coords.longitude };
      afficher();
    }, function () { /* refusée : pas de distances */ }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 120000 });
  }

  /* ========================================================================
     ALERTES (notifications Web Push)
     ======================================================================== */
  var estIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  var installee = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  var pushPossible = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

  function cleVapid(b64) {
    var pad = "=".repeat((4 - (b64.length % 4)) % 4);
    var brut = window.atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
    var tab = new Uint8Array(brut.length);
    for (var i = 0; i < brut.length; i++) tab[i] = brut.charCodeAt(i);
    return tab;
  }

  function majAlertes() {
    var bloc = $("#alertes");
    var texte = $("#alertes-texte");
    var bouton = $("#bouton-alertes");
    bloc.hidden = false;
    bloc.className = "alertes";
    bouton.hidden = false;
    if (!pushPossible) {
      bouton.hidden = true;
      texte.textContent = estIOS && !installee
        ? "Pour recevoir les alertes sur iPhone : touchez Partager puis « Sur l'écran d'accueil », puis ouvrez l'appli Livreur depuis l'écran d'accueil."
        : "Ce navigateur ne reçoit pas les alertes. Gardez l'application ouverte : elle sonne à chaque nouvelle commande.";
      return;
    }
    if (Notification.permission === "denied") {
      bouton.hidden = true;
      texte.textContent = "Alertes bloquées. Autorisez les notifications pour ce site dans les réglages du téléphone.";
      return;
    }
    navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.getSubscription(); }).then(function (abo) {
      if (abo && Notification.permission === "granted") {
        bloc.className = "alertes alertes--ok";
        texte.textContent = "Alertes activées sur ce téléphone ✓";
        bouton.hidden = true;
        // L'abonnement est renvoyé au serveur (il a pu être effacé par un nouveau code)
        appel("POST", "/abonnement", { abonnement: abo.toJSON() });
      } else {
        texte.textContent = "Activez les alertes pour être prévenu de chaque nouvelle commande, même téléphone verrouillé.";
      }
    });
  }

  $("#bouton-alertes").addEventListener("click", function () {
    preparerSon();
    var bouton = this;
    bouton.disabled = true;
    Notification.requestPermission().then(function (permission) {
      if (permission !== "granted") throw new Error("refus");
      return Promise.all([navigator.serviceWorker.ready, appel("GET", "/config")]);
    }).then(function (r) {
      var reg = r[0];
      var cfg = r[1];
      if (!cfg.vapid) throw new Error("config");
      return reg.pushManager.getSubscription().then(function (ancien) {
        return ancien || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: cleVapid(cfg.vapid) });
      });
    }).then(function (abo) {
      return appel("POST", "/abonnement", { abonnement: abo.toJSON() });
    }).then(function (d) {
      bouton.disabled = false;
      if (!d.ok) throw new Error(d.erreur || "serveur");
      toast("Alertes activées ✓");
      majAlertes();
    }).catch(function (e) {
      bouton.disabled = false;
      toast(e && e.message === "refus" ? "Notifications refusées." : e && e.message === "config" ? "Alertes pas encore configurées côté Osmart." : "Activation impossible, réessayez.");
      majAlertes();
    });
  });

  function desabonner() {
    if (!pushPossible) return;
    navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.getSubscription(); }).then(function (abo) {
      if (!abo) return;
      appel("DELETE", "/abonnement", { endpoint: abo.endpoint });
      abo.unsubscribe();
    }).catch(function () { /* rien */ });
  }

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(function () { /* pas d'alertes */ });
    navigator.serviceWorker.addEventListener("message", function (e) {
      if (!e.data) return;
      if (e.data.type === "ouvrir" && e.data.ref) { etat.vue = "disponibles"; etat.cible = e.data.ref; }
      charger(true);
    });
  }

  /* ========================================================================
     DÉMARRAGE
     ======================================================================== */
  setInterval(function () { if (document.visibilityState === "visible") charger(true); }, ACTUALISATION);
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") charger(true); });

  if (etat.session) {
    montrerApp();
    charger();
    if (navigator.permissions && navigator.permissions.query) {
      navigator.permissions.query({ name: "geolocation" }).then(function (p) { if (p.state === "granted") actualiserPosition(); }).catch(function () {});
    }
  } else {
    montrerConnexion("");
  }
})();
