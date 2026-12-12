/* ==========================================================================
   OSMART — Fonction serveur « commandes » (Netlify Functions + Netlify Blobs)
   --------------------------------------------------------------------------
   POST   /api/commandes           public : enregistre un panier en cours
                                   (« brouillon ») ou une commande validée
                                   (« nouvelle »). Si le client est connecté
                                   (champ « compte »), la commande rejoint
                                   son compte. À chaque nouvelle commande,
                                   les livreurs reçoivent une notification.
   GET    /api/commandes           tableau de bord : liste des commandes
   PATCH  /api/commandes/:ref      tableau de bord : statut et note
   DELETE /api/commandes/:ref      tableau de bord : suppression

   Le tableau de bord s'identifie avec l'en-tête
   « Authorization: Bearer <mot de passe> » (variable OSMART_ADMIN_PASSWORD).
   Les prix et les totaux sont recalculés ici à partir de js/catalogue.js :
   un visiteur ne peut pas modifier le prix de sa commande.
   ========================================================================== */
import catalogue from "../../js/catalogue.js";
import {
  REF, avecCors, empreinte, indexer, json, lireJeton, lireJson, magasin,
  normaliserTelephone, refusAdmin, texte,
} from "../lib/osmart.mjs";
import { messageNouvelleCommande, notifierLivreurs } from "../lib/notifications.mjs";

const STATUTS = ["brouillon", "nouvelle", "confirmee", "expediee", "livree", "annulee"];
const STATUTS_ADMIN = STATUTS.filter((s) => s !== "brouillon");
const JETON = /^[a-f0-9]{32}$/;
const LIGNES_MAX = 30;
const QUANTITE_MAX = 20;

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
  if (client.nom.length < 2 || !normaliserTelephone(client.telephone)) return null;
  if (exigerTout && (client.ville.length < 2 || client.adresse.length < 6)) return null;
  return client;
}

/* Position GPS partagée par le client pour le livreur */
function positionValide(p) {
  if (!p || typeof p !== "object") return null;
  const lat = Number(p.lat);
  const lng = Number(p.lng);
  const precision = Math.round(Number(p.precision) || 0);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6, precision: Math.min(Math.max(precision, 0), 100000) };
}

/* Ce que le tableau de bord reçoit (sans l'empreinte du jeton) */
const publique = ({ jeton, ...commande }) => commande;

/* Ajoute la commande à la liste du compte client */
async function rattacherAuCompte(clientId, ref) {
  const clients = magasin("clients");
  const fiche = await clients.get(clientId, { type: "json" });
  if (!fiche) return;
  fiche.commandes = fiche.commandes || [];
  if (fiche.commandes.includes(ref)) return;
  fiche.commandes.unshift(ref);
  fiche.commandes = fiche.commandes.slice(0, 200);
  await clients.setJSON(clientId, fiche);
}

async function enregistrer(req, store, context) {
  const d = await lireJson(req);
  if (!d) return json({ ok: false, erreur: "Format invalide ou requête trop volumineuse." }, 400);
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

  // Client connecté : la commande rejoint son compte
  const session = d.compte ? lireJeton(String(d.compte), "c") : null;
  const clientId = (existante && existante.clientId) || (session && session.s) || null;

  const maintenant = new Date().toISOString();
  const commande = {
    ref: d.ref,
    jeton,
    statut,
    client,
    clientId,
    position: positionValide(d.position) || (existante && existante.position) || null,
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

  if (statut === "nouvelle") {
    await indexer(commande);
    if (clientId) await rattacherAuCompte(clientId, d.ref);
    // Les livreurs sont prévenus sans faire attendre le client
    const envoi = notifierLivreurs(messageNouvelleCommande(commande)).catch((e) => console.error(e));
    if (context && typeof context.waitUntil === "function") context.waitUntil(envoi);
    else await envoi;
  }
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
  // Les commandes en attente qui manquent à l'index (passées avant l'arrivée
  // de l'application livreur) y sont remises, pour que les livreurs les voient.
  const { blobs: indexees } = await magasin("commandes-actives").list();
  const dejaLa = new Set(indexees.map((b) => b.key));
  const manquantes = commandes.filter((c) => ["nouvelle", "confirmee", "expediee"].includes(c.statut) && !dejaLa.has(c.ref));
  await Promise.all(manquantes.map((c) => indexer(c)));
  return json({ ok: true, commandes, catalogue: catalogue.produits.map((p) => ({ id: p.id, nom: p.nom, prix: p.prix, categorie: p.categorie })) });
}

async function modifier(req, store, ref) {
  const existante = await store.get(ref, { type: "json" });
  if (!existante) return json({ ok: false, erreur: "Commande introuvable." }, 404);
  const d = await lireJson(req);
  if (!d) return json({ ok: false, erreur: "Format invalide." }, 400);
  const maintenant = new Date().toISOString();
  if (d.statut !== undefined) {
    if (!STATUTS_ADMIN.includes(d.statut)) return json({ ok: false, erreur: "Statut inconnu." }, 400);
    if (d.statut !== existante.statut) {
      existante.historique = [...(existante.historique || []), { statut: d.statut, le: maintenant, par: "admin" }];
      if (existante.statut === "brouillon" && !existante.valideeLe) existante.valideeLe = maintenant;
      if (d.statut === "livree") existante.livreeLe = maintenant;
      // Revenue avant la livraison : le livreur n'en est plus chargé
      if (["nouvelle", "confirmee", "annulee"].includes(d.statut)) existante.livreur = null;
      existante.statut = d.statut;
    }
  }
  if (d.note !== undefined) existante.note = texte(d.note, 1000);
  existante.majLe = maintenant;
  await store.setJSON(ref, existante);
  await indexer(existante);
  return json({ ok: true, commande: publique(existante) });
}

async function traiter(req, context) {
  const store = magasin("commandes");
  const ref = context.params && context.params.ref;

  if (req.method === "POST" && !ref) return enregistrer(req, store, context);

  const refus = refusAdmin(req);
  if (refus) return refus;

  if (req.method === "GET" && !ref) return lister(store);
  if (ref && !REF.test(ref)) return json({ ok: false, erreur: "Référence invalide." }, 400);
  if (req.method === "PATCH" && ref) return modifier(req, store, ref);
  if (req.method === "DELETE" && ref) {
    await store.delete(ref);
    await magasin("commandes-actives").delete(ref);
    return json({ ok: true });
  }
  return json({ ok: false, erreur: "Méthode non prise en charge." }, 405);
}

export default avecCors(traiter);

export const config = {
  path: ["/api/commandes", "/api/commandes/:ref"],
  // Limite les envois abusifs : 60 requêtes par minute et par adresse IP
  rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
