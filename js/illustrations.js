/* ==========================================================================
   OSMART — Illustrations des produits (SVG dessinés en code)
   --------------------------------------------------------------------------
   Les nouveaux produits n'ont pas encore de photo : chacun reçoit une
   illustration dans le style de la marque (bleus Osmart, eau turquoise,
   petit anneau « O » du logo). Dès que vous avez une vraie photo, ajoutez
   visuel: { photo: "images/….webp", alt: "…" } au produit dans
   js/catalogue.js : la photo remplace alors automatiquement le dessin.

   Utilisation : OsmartDessins.svg("douche", { quantite: 2, titre: "…" })
   renvoie une chaîne <svg>… prête à insérer.
   ========================================================================== */
(function () {
  "use strict";

  var C = {
    contour: "#9bbccb",
    clair: "#eef6f9",
    blanc: "#ffffff",
    bleu: "#136b92",
    nuit: "#0a3052",
    turquoise: "#4ab0c0",
    bois: "#c69c6d",
    gris: "#cfdde4",
  };
  var compteur = 0;

  /* Petit anneau « O » du logo, de rayon r, centré en (cx, cy) */
  function anneau(cx, cy, r, couleur) {
    var s = r / 22;
    var epaisseur = Math.max(1.6, r / 3.2) / s; // épaisseur exprimée avant la mise à l'échelle
    return '<path d="M51.05 21A22 22 0 1 1 37.69 10.75" fill="none" stroke="' + (couleur || C.bleu) +
      '" stroke-width="' + epaisseur.toFixed(2) + '" stroke-linecap="round" transform="translate(' +
      (cx - 32 * s).toFixed(2) + " " + (cy - 32 * s).toFixed(2) + ") scale(" + s.toFixed(3) + ')"/>';
  }

  /* Ombre portée au sol */
  function ombre(cx, cy, rx) {
    return '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + rx + '" ry="' + (rx / 7).toFixed(1) + '" fill="' + C.nuit + '" opacity=".09"/>';
  }

  /* Dégradés partagés par un dessin (identifiants uniques par dessin) */
  function definitions(p) {
    return "<defs>" +
      '<linearGradient id="' + p + '-eau" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c9eef3"/><stop offset="1" stop-color="#5bbdd0"/></linearGradient>' +
      '<linearGradient id="' + p + '-cyl" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#dfeaef"/><stop offset=".45" stop-color="#ffffff"/><stop offset="1" stop-color="#c9dbe3"/></linearGradient>' +
      '<linearGradient id="' + p + '-metal" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#b9c9d1"/><stop offset=".4" stop-color="#f4f8fa"/><stop offset="1" stop-color="#9fb3bd"/></linearGradient>' +
      '<radialGradient id="' + p + '-fond" cx=".5" cy=".42" r=".6"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></radialGradient>' +
      "</defs>";
  }

  /* ---------------------------------------------------------------------
     Dessins élémentaires (chacun dans une boîte de 200 × 200)
     --------------------------------------------------------------------- */
  var D = {};

  /* Carafe (o.verre : version verre à poignée bois) */
  D.carafe = function (p, o) {
    var verre = o && o.verre;
    var corps = verre ? "rgba(255,255,255,.35)" : "rgba(255,255,255,.82)";
    var poignee = verre ? C.bois : "#dbe7ec";
    return ombre(100, 172, 52) +
      '<path d="M134 78h10a18 18 0 0 1 18 18v34a18 18 0 0 1-18 18h-12" fill="none" stroke="' + poignee + '" stroke-width="11" stroke-linecap="round"/>' +
      '<path d="M64 62h72l-5 98a10 10 0 0 1-10 9.5H79a10 10 0 0 1-10-9.5z" fill="' + corps + '" stroke="' + C.contour + '" stroke-width="2"/>' +
      '<path d="M66.6 112q33.4-8 67 0l-2.6 48a10 10 0 0 1-10 9.5H79a10 10 0 0 1-10-9.5z" fill="url(#' + p + '-eau)" opacity="' + (verre ? ".95" : ".85") + '"/>' +
      '<path d="M70 66h60l-5 34H75z" fill="' + C.clair + '" stroke="#b8d2dd" stroke-width="1.5" opacity=".95"/>' +
      '<rect x="91" y="84" width="18" height="38" rx="7" fill="#fff" stroke="' + C.contour + '" stroke-width="1.5"/>' +
      '<path d="M93 92h14M93 98h14" stroke="#cfe0e7" stroke-width="2"/>' +
      '<path d="M58 52h84a6 6 0 0 1 6 6v6H64l-14-4 2-3a8 8 0 0 1 6-5z" fill="#fff" stroke="' + C.contour + '" stroke-width="2"/>' +
      '<path d="M76 74l-3 84" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".9"/>' +
      anneau(112, 142, 9);
  };
  D["carafe-mini"] = function (p) {
    return '<g transform="translate(100 172) scale(.8 .84) translate(-100 -172)">' + D.carafe(p) + "</g>";
  };
  D["carafe-verre"] = function (p) {
    return D.carafe(p, { verre: true });
  };

  /* Fontaine 8 L avec robinet */
  D.fontaine = function (p) {
    return ombre(100, 174, 62) +
      '<rect x="44" y="58" width="112" height="104" rx="16" fill="rgba(255,255,255,.82)" stroke="' + C.contour + '" stroke-width="2"/>' +
      '<path d="M46 112q54-9 108 0v34a16 16 0 0 1-16 16H62a16 16 0 0 1-16-16z" fill="url(#' + p + '-eau)" opacity=".85"/>' +
      '<rect x="52" y="64" width="96" height="36" rx="10" fill="' + C.clair + '" stroke="#b8d2dd" stroke-width="1.5"/>' +
      '<rect x="74" y="72" width="16" height="40" rx="6" fill="#fff" stroke="' + C.contour + '" stroke-width="1.5"/>' +
      '<rect x="110" y="72" width="16" height="40" rx="6" fill="#fff" stroke="' + C.contour + '" stroke-width="1.5"/>' +
      '<rect x="38" y="48" width="124" height="14" rx="7" fill="#fff" stroke="' + C.contour + '" stroke-width="2"/>' +
      '<rect x="86" y="140" width="28" height="16" rx="5" fill="' + C.bleu + '"/>' +
      '<rect x="95" y="155" width="10" height="9" rx="3" fill="' + C.nuit + '"/>' +
      '<rect x="92" y="134" width="16" height="7" rx="3.5" fill="' + C.turquoise + '"/>' +
      '<path d="M56 70l-2 80" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".85"/>' +
      anneau(134, 128, 8);
  };

  /* Une cartouche cylindrique (x = centre, y = haut, h = hauteur) */
  function cylindre(p, x, y, l, h, bande) {
    var g = x - l / 2;
    return '<rect x="' + (g + l * 0.18) + '" y="' + y + '" width="' + l * 0.64 + '" height="' + h * 0.16 + '" rx="' + l * 0.12 + '" fill="#fff" stroke="' + C.contour + '" stroke-width="1.5"/>' +
      '<path d="M' + (g + l * 0.26) + " " + (y + h * 0.05) + "h" + l * 0.48 + "M" + (g + l * 0.26) + " " + (y + h * 0.1) + "h" + l * 0.48 + '" stroke="#d6e4ea" stroke-width="1.4"/>' +
      '<rect x="' + g + '" y="' + (y + h * 0.15) + '" width="' + l + '" height="' + h * 0.85 + '" rx="' + l * 0.32 + '" fill="url(#' + p + '-cyl)" stroke="' + C.contour + '" stroke-width="1.6"/>' +
      (bande ? '<rect x="' + g + '" y="' + (y + h * 0.72) + '" width="' + l + '" height="' + h * 0.1 + '" fill="' + bande + '" opacity=".75"/>' : "") +
      anneau(x, y + h * 0.5, l * 0.2);
  }

  D.cartouches = function (p, o) {
    var six = o && o.quantite === 6;
    var s = ombre(100, 170, 70);
    if (six) {
      s += '<g opacity=".55">' + cylindre(p, 70, 44, 34, 104) + cylindre(p, 130, 44, 34, 104) + "</g>";
    }
    s += cylindre(p, 56, 62, 36, 104) + cylindre(p, 100, 52, 40, 116) + cylindre(p, 144, 62, 36, 104);
    if (six) {
      s += '<g transform="translate(150 40)"><circle r="20" fill="' + C.bleu + '"/><text y="6.5" text-anchor="middle" font-family="Outfit, sans-serif" font-weight="700" font-size="17" fill="#fff">×6</text></g>';
    }
    return s;
  };
  D["cartouches-fontaine"] = function (p) {
    return ombre(100, 170, 64) + cylindre(p, 72, 50, 50, 116, C.turquoise) + cylindre(p, 130, 58, 50, 108, C.turquoise);
  };
  D.prefiltres = function (p, o) {
    var q = (o && o.quantite) || 3;
    if (q === 2) return ombre(100, 170, 52) + cylindre(p, 78, 60, 38, 106, "#9fd4dd") + cylindre(p, 124, 66, 38, 100, "#9fd4dd");
    return ombre(100, 170, 72) + cylindre(p, 54, 58, 38, 110, "#e9eef1") + cylindre(p, 100, 52, 40, 116, "#4b5d67") + cylindre(p, 146, 58, 38, 110, "#7a8b94");
  };
  D["filtres-gourde"] = function (p) {
    return ombre(100, 168, 52) + cylindre(p, 70, 74, 24, 90, "#9fd4dd") + cylindre(p, 100, 66, 24, 98, "#9fd4dd") + cylindre(p, 130, 74, 24, 90, "#9fd4dd");
  };

  /* Filtre sur robinet */
  D.robinet = function (p) {
    return ombre(70, 174, 34) +
      '<rect x="48" y="160" width="44" height="12" rx="5" fill="url(#' + p + '-metal)" stroke="#9fb3bd" stroke-width="1.2"/>' +
      '<path d="M70 162V78a34 34 0 0 1 34-34h6a30 30 0 0 1 30 30v6" fill="none" stroke="url(#' + p + '-metal)" stroke-width="16" stroke-linecap="round"/>' +
      '<path d="M70 162V78a34 34 0 0 1 34-34h6a30 30 0 0 1 30 30v6" fill="none" stroke="#9fb3bd" stroke-width="1" opacity=".6"/>' +
      '<rect x="56" y="104" width="28" height="8" rx="4" fill="#9fb3bd"/>' +
      '<rect x="44" y="96" width="22" height="10" rx="5" fill="url(#' + p + '-metal)" stroke="#9fb3bd"/>' +
      '<rect x="124" y="82" width="34" height="50" rx="12" fill="url(#' + p + '-cyl)" stroke="' + C.contour + '" stroke-width="1.6"/>' +
      '<rect x="124" y="116" width="34" height="7" fill="' + C.turquoise + '" opacity=".8"/>' +
      anneau(141, 100, 7) +
      '<path d="M141 134v40" stroke="url(#' + p + '-eau)" stroke-width="8" stroke-linecap="round" opacity=".9"/>' +
      '<path d="M138 140v28" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".8"/>';
  };

  /* Osmoseur sous évier */
  D.osmoseur = function (p) {
    function boitier(x, couleur) {
      return '<rect x="' + (x - 14) + '" y="56" width="28" height="92" rx="9" fill="url(#' + p + '-cyl)" stroke="' + C.contour + '" stroke-width="1.6"/>' +
        '<rect x="' + (x - 16) + '" y="50" width="32" height="12" rx="4" fill="' + couleur + '"/>' +
        '<rect x="' + (x - 14) + '" y="118" width="28" height="8" fill="' + couleur + '" opacity=".55"/>';
    }
    return ombre(100, 172, 80) +
      '<rect x="26" y="40" width="112" height="10" rx="4" fill="#dbe7ec" stroke="' + C.contour + '" stroke-width="1.2"/>' +
      '<path d="M48 150c0 14 22 14 22 0M70 150c0 14 22 14 22 0M114 150c0 16 26 16 30 4" fill="none" stroke="' + C.turquoise + '" stroke-width="3" stroke-linecap="round"/>' +
      boitier(48, C.bleu) + boitier(82, C.bleu) + boitier(116, C.nuit) +
      '<rect x="146" y="84" width="34" height="80" rx="17" fill="#e6eef2" stroke="' + C.contour + '" stroke-width="1.6"/>' +
      '<rect x="146" y="118" width="34" height="46" rx="17" fill="url(#' + p + '-eau)" opacity=".7"/>' +
      anneau(163, 104, 7) +
      '<path d="M163 84V54a10 10 0 0 1 10-10h6" fill="none" stroke="url(#' + p + '-metal)" stroke-width="6" stroke-linecap="round"/>';
  };

  /* Pommeau de douche filtrant */
  D.douche = function (p) {
    var trous = "";
    for (var r = 0; r < 3; r++) {
      for (var a = 0; a < 6 + r * 6; a++) {
        var ang = (a / (6 + r * 6)) * Math.PI * 2;
        var rr = 8 + r * 9;
        trous += '<circle cx="' + (112 + Math.cos(ang) * rr).toFixed(1) + '" cy="' + (66 + Math.sin(ang) * rr * 0.92).toFixed(1) + '" r="1.8" fill="' + C.contour + '"/>';
      }
    }
    var billes = "";
    var teintes = ["#f2c48d", "#ffffff", "#9fd4dd", "#e9a3a8", "#cfdde4", "#f2c48d", "#9fd4dd"];
    for (var i = 0; i < 7; i++) {
      billes += '<circle cx="' + (80 - i * 4.2 + (i % 2) * 6) + '" cy="' + (112 + i * 9) + '" r="4.6" fill="' + teintes[i] + '" stroke="#c9b18f" stroke-width=".6"/>';
    }
    var gouttes = "";
    [[150, 108], [162, 126], [140, 132], [156, 150], [170, 104]].forEach(function (g) {
      gouttes += '<path d="M' + g[0] + " " + g[1] + 'c-3 5-5 7-5 10a5 5 0 0 0 10 0c0-3-2-5-5-10z" fill="url(#' + p + '-eau)"/>';
    });
    return ombre(70, 178, 30) +
      '<path d="M90 98L60 172" stroke="#e3edf1" stroke-width="26" stroke-linecap="round"/>' +
      '<path d="M90 98L60 172" stroke="' + C.contour + '" stroke-width="27" stroke-linecap="round" opacity=".35"/>' +
      '<path d="M90 98L60 172" stroke="rgba(255,255,255,.7)" stroke-width="22" stroke-linecap="round"/>' +
      billes +
      '<ellipse cx="112" cy="66" rx="38" ry="35" fill="#fff" stroke="' + C.contour + '" stroke-width="2"/>' +
      '<ellipse cx="112" cy="66" rx="30" ry="27.5" fill="' + C.clair + '"/>' + trous +
      '<rect x="52" y="164" width="20" height="14" rx="4" fill="url(#' + p + '-metal)" transform="rotate(22 62 171)"/>' +
      anneau(112, 66, 5) + gouttes;
  };
  D["recharge-douche"] = function (p) {
    function capsule(x, y) {
      var b = "";
      var t = ["#f2c48d", "#ffffff", "#9fd4dd", "#e9a3a8", "#cfdde4", "#f2c48d"];
      for (var i = 0; i < 6; i++) b += '<circle cx="' + (x - 6 + (i % 2) * 12) + '" cy="' + (y + 18 + Math.floor(i / 2) * 22) + '" r="7" fill="' + t[i] + '" stroke="#c9b18f" stroke-width=".6"/>';
      return '<rect x="' + (x - 22) + '" y="' + y + '" width="44" height="86" rx="20" fill="rgba(255,255,255,.75)" stroke="' + C.contour + '" stroke-width="1.6"/>' + b +
        '<rect x="' + (x - 22) + '" y="' + (y - 6) + '" width="44" height="12" rx="6" fill="' + C.bleu + '"/>';
    }
    return ombre(100, 168, 60) + capsule(76, 64) + capsule(126, 72);
  };

  /* Gourde filtrante */
  D.gourde = function (p) {
    return ombre(100, 178, 36) +
      '<rect x="70" y="66" width="60" height="110" rx="24" fill="rgba(255,255,255,.8)" stroke="' + C.contour + '" stroke-width="2"/>' +
      '<path d="M71 104q29-7 58 0v48a24 24 0 0 1-24 24H95a24 24 0 0 1-24-24z" fill="url(#' + p + '-eau)" opacity=".85"/>' +
      '<rect x="93" y="62" width="14" height="62" rx="6" fill="#fff" stroke="' + C.contour + '" stroke-width="1.4"/>' +
      '<rect x="76" y="42" width="48" height="26" rx="10" fill="' + C.bleu + '"/>' +
      '<rect x="92" y="30" width="16" height="14" rx="4" fill="' + C.nuit + '"/>' +
      '<circle cx="100" cy="24" r="10" fill="none" stroke="' + C.turquoise + '" stroke-width="4"/>' +
      '<path d="M80 78l-2 80" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".9"/>' +
      anneau(112, 146, 8, "#ffffff");
  };

  /* Testeur TDS */
  D.testeur = function (p) {
    return ombre(100, 178, 30) +
      '<g transform="rotate(-14 100 104)">' +
      '<rect x="80" y="26" width="40" height="132" rx="14" fill="#fff" stroke="' + C.contour + '" stroke-width="2"/>' +
      '<rect x="80" y="26" width="40" height="24" rx="12" fill="' + C.bleu + '"/>' +
      '<rect x="87" y="58" width="26" height="40" rx="5" fill="#cfe9d9" stroke="#9cc4ac" stroke-width="1.2"/>' +
      '<text x="100" y="80" text-anchor="middle" font-family="Outfit, sans-serif" font-weight="700" font-size="13" fill="' + C.nuit + '">045</text>' +
      '<text x="100" y="92" text-anchor="middle" font-family="Manrope, sans-serif" font-weight="700" font-size="7" fill="' + C.nuit + '">ppm</text>' +
      '<circle cx="100" cy="112" r="6" fill="' + C.clair + '" stroke="' + C.contour + '"/>' +
      '<rect x="92" y="156" width="16" height="14" rx="3" fill="url(#' + p + '-metal)"/>' +
      '<path d="M96 170v10M104 170v10" stroke="#8ea3ad" stroke-width="2.4" stroke-linecap="round"/>' +
      anneau(100, 136, 7) +
      "</g>";
  };

  /* Verres gravés zellige */
  D.verres = function (p) {
    function verre(x, y, h) {
      var l = h * 0.62;
      var etoile = '<g transform="translate(' + x + " " + (y + h * 0.42) + ')" fill="none" stroke="#a9c9d4" stroke-width="1.3"><rect x="-8" y="-8" width="16" height="16"/><rect x="-8" y="-8" width="16" height="16" transform="rotate(45)"/></g>';
      return '<path d="M' + (x - l / 2) + " " + y + "h" + l + "l-" + l * 0.08 + " " + h + "h-" + l * 0.84 + 'z" fill="rgba(255,255,255,.6)" stroke="' + C.contour + '" stroke-width="1.8"/>' +
        '<path d="M' + (x - l / 2 + l * 0.03) + " " + (y + h * 0.45) + "h" + l * 0.94 + "l-" + l * 0.05 + " " + h * 0.55 + "h-" + l * 0.84 + 'z" fill="url(#' + p + '-eau)" opacity=".7"/>' +
        etoile;
    }
    return ombre(100, 172, 74) + verre(52, 100, 70) + verre(148, 100, 70) + verre(100, 80, 90);
  };

  /* Kit d'entretien : brosse + chiffon */
  D.entretien = function (p) {
    var poils = "";
    for (var i = 0; i < 9; i++) poils += '<path d="M' + (112 + i * 5) + " 52v22M" + (112 + i * 5) + ' 52" stroke="#e7d3b5" stroke-width="3" stroke-linecap="round"/>';
    return ombre(100, 174, 70) +
      '<rect x="40" y="132" width="120" height="34" rx="10" fill="' + C.turquoise + '" opacity=".85"/>' +
      '<path d="M48 142h104M48 150h104M48 158h104" stroke="#fff" stroke-width="1.6" opacity=".5"/>' +
      '<g transform="rotate(-32 110 90)"><rect x="40" y="58" width="68" height="9" rx="4.5" fill="' + C.bleu + '"/>' +
      '<rect x="106" y="58" width="52" height="8" rx="3" fill="#c9b18f"/>' +
      '<g transform="translate(0 -9)">' + poils + "</g>" +
      '<g transform="translate(0 25) scale(1 -1) translate(0 -97)">' + poils + "</g></g>";
  };

  /* Packs : plusieurs dessins réduits et assemblés */
  function reduit(fn, p, x, y, s, o) {
    return '<g transform="translate(' + x + " " + y + ") scale(" + s + ')">' + fn(p, o) + "</g>";
  }
  D["pack-maison"] = function (p) {
    return reduit(D.douche, p, 92, -2, 0.58) + reduit(D.robinet, p, 98, 84, 0.56) + reduit(D.carafe, p, -6, 30, 0.72);
  };
  D["pack-famille"] = function (p) {
    return reduit(D["cartouches-fontaine"], p, 112, 4, 0.45) + reduit(D.testeur, p, 122, 66, 0.56) + reduit(D.fontaine, p, -6, 40, 0.7);
  };

  /* ---------------------------------------------------------------------
     API publique
     --------------------------------------------------------------------- */
  function svg(cle, o) {
    o = o || {};
    var fn = D[cle] || D.carafe;
    var p = "od" + ++compteur;
    var titre = o.titre ? '<title>' + String(o.titre).replace(/[<>&"]/g, "") + "</title>" : "";
    return '<svg class="dessin-produit" viewBox="0 0 200 200" ' +
      (o.titre ? 'role="img" aria-label="' + String(o.titre).replace(/[<>&"]/g, "") + '"' : 'aria-hidden="true"') +
      ' focusable="false">' + titre + definitions(p) +
      '<circle cx="100" cy="104" r="86" fill="url(#' + p + '-fond)"/>' + fn(p, o) + "</svg>";
  }

  window.OsmartDessins = { svg: svg, liste: Object.keys(D) };
})();
