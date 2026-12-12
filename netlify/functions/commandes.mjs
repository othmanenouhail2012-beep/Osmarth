/* ==========================================================================
   OSMART — Fonction serveur « commandes » (Netlify Functions + Netlify Blobs)
   --------------------------------------------------------------------------
   POST   /api/commandes           public : enregistre un panier en cours
                                   (« brouillon ») ou une commande validée
                                   (« nouvelle »)
   GET    /api/commandes           tableau de bord : liste des commandes
   PATCH  /api/commandes/:ref      tableau de bord : statut et note
   DELETE /api/commandes/:ref      tableau de bord : suppression

   Le tableau de bord s'identifie avec l'en-tête
   « Authorization: Bearer <mot de passe> ». Le mot de passe se règle dans
   Netlify : Site configuration › Environment variables ›
   OSMART_ADMIN_PASSWORD. Il n'est jamais écrit dans le code.

   Le tableau de bord est un SITE SÉPARÉ. Son adresse doit figurer dans la
   variable OSMART_TABLEAU_ORIGINE (ex. https://osmart-tableau-de-bord.netlify.app ;
   plusieurs adresses séparées par des virgules) : seules ces adresses ont
   le droit de lire les commandes depuis un navigateur.

   Les prix et les totaux sont recalculés ici à partir de js/catalogue.js :
   un visiteur ne peut pas modifier le prix de sa commande.
   ========================================================================== */
import { getStore } from "@netlify/blobs";
import { createHash, timingSafeEqual } from "node:crypto";
import catalogue from "../../js/catalogue.js";

const STATUTS = ["brouillon", "nouvelle", "confirmee", "expediee", "livree", "annulee"];
const STATUTS_ADMIN = STATUTS.filter((s) => s !== "brouillon");
const REF = /^OSM-[2-9A-HJ-NP-Z]{6}$/;
const JETON = /^[a-f0-9]{32}$/;
const TELEPHONE = /^(?:\+212|00212|0)[5-8]\d{8}$/;
const TAILLE_MAX = 16 * 1024;
const LIGNES_MAX = 30;
const QUANTITE_MAX = 20;

/* Adresses du tableau de bord autorisées à appeler l'API (CORS) */
function origineAutorisee(req) {
  const origine = req.headers.get("origin");
  if (!origine) return null;
  const liste = String(process.env.OSMART_TABLEAU_ORIGINE || "")
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  return liste.includes(origine) ? origine : null;
}

function entetesCors(req) {
  const origine = origineAutorisee(req);
  if (!origine) return { Vary: "Origin" };
  return {
    "Access-Control-Allow-Origin": origine,
    "Access-Control-Allow-Methods": "GET, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  };
}

const json = (donnees, statut = 200) =>
  new Response(JSON.stringify(donnees), {
    status: statut,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });

const empreinte = (texte) => createHash("sha256").update(String(texte)).digest();

/* Comparaison en temps constant du mot de passe */
function estAdmin(req) {
  const attendu = process.env.OSMART_ADMIN_PASSWORD;
  if (!attendu) return null; // pas configuré
  const entete = req.headers.get("authorization") || "";
  const fourni = entete.startsWith("Bearer ") ? entete.slice(7) : "";
  return fourni.length > 0 && timingSafeEqual(empreinte(fourni), empreinte(attendu));
}

const texte = (v, max) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);

/* Garde seulement les produits connus et recalcule les prix */
function lignesValides(brutes) {
  if (!Array.isArray(brutes)) return [];
  const vues = new Map();
  for (const l of brutes.slice(0, LIGNES_MAX)) {
    const p = l && catalogue.trouver(String(l.id));
    const q = Math.floor(Number(l && l.q));
    if (!p || !(q >= 1)) continue;
    vues.set(p.id, Math.min(QUANTITE_MAX, (vues.get(p.id) || 0) + q));
  }
  return [...vues].map(([id, q]) => {
    const p = catalogue.trouver(id);
    return { id, nom: p.nom, prix: p.prix, q, sousTotal: p.prix * q };
  });
}

function clientValide(c, exigerTout) {
  c = c || {};
  const client = {
    nom: texte(c.nom, 80),
    telephone: texte(c.telephone, 24),
    ville: texte(c.ville, 60),
    adresse: texte(c.adresse, 200),
    remarque: texte(c.remarque, 500),
  };
  const tel = client.telephone.replace(/[\s.\-()]/g, "");
  if (client.nom.length < 2 || !TELEPHONE.test(tel)) return null;
  if (exigerTout && (client.ville.length < 2 || client.adresse.length < 6)) return null;
  return client;
}

/* Ce que le tableau de bord reçoit (sans l'empreinte du jeton) */
const publique = ({ jeton, ...commande }) => commande;

async function enregistrer(req, store) {
  const brut = await req.text();
  if (brut.length > TAILLE_MAX) return json({ ok: false, erreur: "Requête trop volumineuse." }, 413);
  let d;
  try {
    d = JSON.parse(brut);
  } catch {
    return json({ ok: false, erreur: "Format invalide." }, 400);
  }
  // Piège à robots : on répond « ok » sans rien enregistrer
  if (d.site_web) return json({ ok: true });

  if (!REF.test(d.ref) || !JETON.test(d.jeton)) return json({ ok: false, erreur: "Référence invalide." }, 400);
  const statut = d.statut === "nouvelle" ? "nouvelle" : "brouillon";
  const lignes = lignesValides(d.lignes);
  const client = clientValide(d.client, statut === "nouvelle");
  if (!lignes.length || !client) return json({ ok: false, erreur: "Commande incomplète." }, 422);

  const existante = await store.get(d.ref, { type: "json" });
  const jeton = empreinte(d.jeton).toString("hex");
  if (existante && existante.jeton !== jeton) return json({ ok: false, erreur: "Référence déjà utilisée." }, 409);
  // Une commande déjà validée n'est jamais ramenée à l'état de brouillon
  if (existante && existante.statut !== "brouillon") return json({ ok: true, ref: d.ref, statut: existante.statut });

  const maintenant = new Date().toISOString();
  const commande = {
    ref: d.ref,
    jeton,
    statut,
    client,
    lignes,
    total: lignes.reduce((s, l) => s + l.sousTotal, 0),
    articles: lignes.reduce((s, l) => s + l.q, 0),
    devise: catalogue.devise,
    page: texte(d.page, 80),
    creeLe: existante ? existante.creeLe : maintenant,
    majLe: maintenant,
    valideeLe: statut === "nouvelle" ? maintenant : null,
    note: existante ? existante.note || "" : "",
    historique: [...((existante && existante.historique) || []), ...(existante && existante.statut === statut ? [] : [{ statut, le: maintenant }])],
  };
  await store.setJSON(d.ref, commande);
  return json({ ok: true, ref: d.ref, statut });
}

async function lister(store) {
  const { blobs } = await store.list();
  const commandes = [];
  // Lecture par paquets de 25 pour rester rapide
  for (let i = 0; i < blobs.length; i += 25) {
    const lot = await Promise.all(blobs.slice(i, i + 25).map((b) => store.get(b.key, { type: "json" })));
    lot.forEach((c) => c && commandes.push(publique(c)));
  }
  commandes.sort((a, b) => (b.majLe || "").localeCompare(a.majLe || ""));
  return json({ ok: true, commandes, catalogue: catalogue.produits.map((p) => ({ id: p.id, nom: p.nom, prix: p.prix, categorie: p.categorie })) });
}

async function modifier(req, store, ref) {
  const existante = await store.get(ref, { type: "json" });
  if (!existante) return json({ ok: false, erreur: "Commande introuvable." }, 404);
  let d;
  try {
    d = JSON.parse((await req.text()).slice(0, TAILLE_MAX));
  } catch {
    return json({ ok: false, erreur: "Format invalide." }, 400);
  }
  const maintenant = new Date().toISOString();
  if (d.statut !== undefined) {
    if (!STATUTS_ADMIN.includes(d.statut)) return json({ ok: false, erreur: "Statut inconnu." }, 400);
    if (d.statut !== existante.statut) {
      existante.historique = [...(existante.historique || []), { statut: d.statut, le: maintenant, par: "admin" }];
      if (existante.statut === "brouillon" && !existante.valideeLe) existante.valideeLe = maintenant;
      existante.statut = d.statut;
    }
  }
  if (d.note !== undefined) existante.note = texte(d.note, 1000);
  existante.majLe = maintenant;
  await store.setJSON(ref, existante);
  return json({ ok: true, commande: publique(existante) });
}

export default async (req, context) => {
  const cors = entetesCors(req);
  // Pré-vérification du navigateur avant un appel du tableau de bord
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  const reponse = await traiter(req, context);
  for (const [cle, valeur] of Object.entries(cors)) reponse.headers.set(cle, valeur);
  return reponse;
};

async function traiter(req, context) {
  const store = getStore({ name: "commandes", consistency: "strong" });
  const ref = context.params && context.params.ref;

  if (req.method === "POST" && !ref) return enregistrer(req, store);

  const admin = estAdmin(req);
  if (admin === null) return json({ ok: false, erreur: "Mot de passe non configuré : ajoutez la variable OSMART_ADMIN_PASSWORD dans Netlify." }, 503);
  if (!admin) return json({ ok: false, erreur: "Mot de passe incorrect." }, 401);

  if (req.method === "GET" && !ref) return lister(store);
  if (ref && !REF.test(ref)) return json({ ok: false, erreur: "Référence invalide." }, 400);
  if (req.method === "PATCH" && ref) return modifier(req, store, ref);
  if (req.method === "DELETE" && ref) {
    await store.delete(ref);
    return json({ ok: true });
  }
  return json({ ok: false, erreur: "Méthode non prise en charge." }, 405);
}

export const config = {
  path: ["/api/commandes", "/api/commandes/:ref"],
  // Limite les envois abusifs : 60 requêtes par minute et par adresse IP
  rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
