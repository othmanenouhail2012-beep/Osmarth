/* ==========================================================================
   OSMART — Outils partagés par les fonctions serveur
   --------------------------------------------------------------------------
   Réponses JSON, autorisations entre sites (CORS), mots de passe, jetons de
   connexion des clients et des livreurs, index des commandes en cours.

   Variables Netlify (site de la boutique) :
     OSMART_ADMIN_PASSWORD   mot de passe du tableau de bord
     OSMART_SECRET           clé qui signe les connexions clients et livreurs
     OSMART_TABLEAU_ORIGINE  adresse du tableau de bord
     OSMART_LIVREUR_ORIGINE  adresse de l'application livreur
     OSMART_VAPID_PUBLIC / OSMART_VAPID_PRIVATE  notifications des livreurs
   ========================================================================== */
import { getStore } from "@netlify/blobs";
import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

export const TELEPHONE = /^(?:\+212|00212|0)[5-8]\d{8}$/;
export const REF = /^OSM-[2-9A-HJ-NP-Z]{6}$/;
export const TAILLE_MAX = 16 * 1024;

export const magasin = (nom) => getStore({ name: nom, consistency: "strong" });

export const json = (donnees, statut = 200) =>
  new Response(JSON.stringify(donnees), {
    status: statut,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });

export const texte = (v, max) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);

export const empreinte = (t) => createHash("sha256").update(String(t)).digest();

export async function lireJson(req) {
  const brut = await req.text();
  if (brut.length > TAILLE_MAX) return null;
  try {
    const d = JSON.parse(brut || "{}");
    return d && typeof d === "object" ? d : null;
  } catch {
    return null;
  }
}

/* 06 12 34 56 78, +212 6…, 00212 6… -> 212612345678 (ou null) */
export function normaliserTelephone(brut) {
  const t = String(brut || "").replace(/[\s.\-()]/g, "");
  if (!TELEPHONE.test(t)) return null;
  return "212" + t.replace(/^(?:\+212|00212|0)/, "");
}

/* --- Autorisations entre sites (CORS) ------------------------------------ */
function originesAutorisees() {
  return [process.env.OSMART_TABLEAU_ORIGINE, process.env.OSMART_LIVREUR_ORIGINE]
    .join(",")
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter(Boolean);
}

export function entetesCors(req, methodes = "GET, POST, PATCH, DELETE, OPTIONS") {
  const origine = req.headers.get("origin");
  if (!origine || !originesAutorisees().includes(origine)) return { Vary: "Origin" };
  return {
    "Access-Control-Allow-Origin": origine,
    "Access-Control-Allow-Methods": methodes,
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  };
}

/* Enveloppe commune : pré-vérification CORS + en-têtes sur chaque réponse */
export function avecCors(traiter) {
  return async (req, context) => {
    const cors = entetesCors(req);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    let reponse;
    try {
      reponse = await traiter(req, context);
    } catch (e) {
      console.error(e);
      reponse = json({ ok: false, erreur: "Erreur du serveur, réessayez." }, 500);
    }
    for (const [cle, valeur] of Object.entries(cors)) reponse.headers.set(cle, valeur);
    return reponse;
  };
}

/* --- Tableau de bord ------------------------------------------------------ */
export function estAdmin(req) {
  const attendu = process.env.OSMART_ADMIN_PASSWORD;
  if (!attendu) return null; // pas configuré
  const fourni = porteur(req);
  return fourni.length > 0 && timingSafeEqual(empreinte(fourni), empreinte(attendu));
}

export function refusAdmin(req) {
  const admin = estAdmin(req);
  if (admin === null) return json({ ok: false, erreur: "Mot de passe non configuré : ajoutez la variable OSMART_ADMIN_PASSWORD dans Netlify." }, 503);
  if (!admin) return json({ ok: false, erreur: "Mot de passe incorrect." }, 401);
  return null;
}

export function porteur(req) {
  const entete = req.headers.get("authorization") || "";
  return entete.startsWith("Bearer ") ? entete.slice(7).trim() : "";
}

/* --- Mots de passe et codes (scrypt + sel) -------------------------------- */
export function hacher(secret) {
  const sel = randomBytes(16);
  return sel.toString("hex") + ":" + scryptSync(String(secret), sel, 32).toString("hex");
}

export function verifier(secret, stocke) {
  const [sel, h] = String(stocke || "").split(":");
  if (!sel || !h) return false;
  const calcule = scryptSync(String(secret), Buffer.from(sel, "hex"), 32);
  const attendu = Buffer.from(h, "hex");
  return attendu.length === calcule.length && timingSafeEqual(attendu, calcule);
}

/* --- Jetons de connexion signés (clients « c » et livreurs « l ») --------- */
const b64 = (b) => Buffer.from(b).toString("base64url");

export function secretConfigure() {
  return Boolean(process.env.OSMART_SECRET && process.env.OSMART_SECRET.length >= 16);
}

function signature(charge) {
  return createHmac("sha256", process.env.OSMART_SECRET).update(charge).digest("base64url");
}

export function creerJeton(role, sujet, version = 0, jours = 120) {
  const charge = b64(JSON.stringify({ r: role, s: sujet, v: version, e: Date.now() + jours * 86400000 }));
  return charge + "." + signature(charge);
}

export function lireJeton(jeton, role) {
  if (!secretConfigure() || typeof jeton !== "string") return null;
  const [charge, sig] = jeton.split(".");
  if (!charge || !sig) return null;
  const attendue = Buffer.from(signature(charge));
  const recue = Buffer.from(sig);
  if (attendue.length !== recue.length || !timingSafeEqual(attendue, recue)) return null;
  try {
    const d = JSON.parse(Buffer.from(charge, "base64url").toString());
    if (d.r !== role || !(d.e > Date.now())) return null;
    return d;
  } catch {
    return null;
  }
}

export const refusSecret = () =>
  json({ ok: false, erreur: "Comptes non configurés : ajoutez la variable OSMART_SECRET dans Netlify." }, 503);

/* --- Index des commandes en cours (lu par l'application livreur) ---------- */
const FINALS = ["livree", "annulee", "brouillon"];

export async function indexer(commande) {
  const actives = magasin("commandes-actives");
  if (FINALS.includes(commande.statut)) await actives.delete(commande.ref);
  else await actives.set(commande.ref, commande.statut);
}

/* Ce que le client voit du livreur, et ce que le livreur voit de la commande */
export const prenom = (nom) => String(nom || "").trim().split(/\s+/)[0] || "";

export function pourLivreur(c) {
  return {
    ref: c.ref,
    statut: c.statut,
    client: c.client,
    position: c.position || null,
    lignes: (c.lignes || []).map((l) => ({ nom: l.nom, q: l.q, sousTotal: l.sousTotal })),
    total: c.total,
    articles: c.articles,
    devise: c.devise,
    valideeLe: c.valideeLe,
    priseLe: c.priseLe || null,
    livreeLe: c.livreeLe || null,
    livreur: c.livreur ? { id: c.livreur.id, nom: c.livreur.nom } : null,
  };
}
