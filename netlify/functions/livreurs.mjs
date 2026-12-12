/* ==========================================================================
   OSMART — Gestion des livreurs (tableau de bord, mot de passe administrateur)
   --------------------------------------------------------------------------
   GET    /api/livreurs        liste
   POST   /api/livreurs        { nom, telephone } -> crée le livreur et donne son code
   PATCH  /api/livreurs/:id    { actif?, nom?, nouveauCode? }
   DELETE /api/livreurs/:id

   Le code à 6 chiffres n'est montré qu'une fois ; il est ensuite stocké
   chiffré. « nouveauCode » en crée un autre et déconnecte l'ancien téléphone.
   ========================================================================== */
import { randomInt } from "node:crypto";
import { avecCors, hacher, json, lireJson, magasin, normaliserTelephone, refusAdmin, texte } from "../lib/osmart.mjs";

const nouveauCode = () => String(randomInt(0, 1000000)).padStart(6, "0");

const publique = (l) => ({
  id: l.id,
  nom: l.nom,
  telephone: l.telephone,
  actif: l.actif,
  creeLe: l.creeLe,
  notifications: (l.abonnements || []).length,
  livrees: (l.livrees || []).length,
  derniereLivraison: (l.livrees && l.livrees[0] && l.livrees[0].le) || null,
});

async function traiter(req, context) {
  const refus = refusAdmin(req);
  if (refus) return refus;
  const livreurs = magasin("livreurs");
  const id = context.params && context.params.id;

  if (!id && req.method === "GET") {
    const { blobs } = await livreurs.list();
    const liste = (await Promise.all(blobs.map((b) => livreurs.get(b.key, { type: "json" })))).filter(Boolean);
    liste.sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
    return json({ ok: true, livreurs: liste.map(publique) });
  }

  if (!id && req.method === "POST") {
    const d = await lireJson(req);
    if (!d) return json({ ok: false, erreur: "Format invalide." }, 400);
    const nom = texte(d.nom, 60);
    const cle = normaliserTelephone(d.telephone);
    if (nom.length < 2) return json({ ok: false, erreur: "Indiquez le nom du livreur." }, 422);
    if (!cle) return json({ ok: false, erreur: "Numéro marocain invalide (ex. 06 12 34 56 78)." }, 422);
    const code = nouveauCode();
    const fiche = {
      id: cle,
      nom,
      telephone: texte(d.telephone, 24),
      code: hacher(code),
      version: 0,
      actif: true,
      creeLe: new Date().toISOString(),
      abonnements: [],
      livrees: [],
    };
    const { modified } = await livreurs.setJSON(cle, fiche, { onlyIfNew: true });
    if (!modified) return json({ ok: false, erreur: "Un livreur existe déjà avec ce numéro." }, 409);
    return json({ ok: true, livreur: publique(fiche), code });
  }

  if (!id) return json({ ok: false, erreur: "Méthode non prise en charge." }, 405);
  const fiche = await livreurs.get(id, { type: "json" });
  if (!fiche) return json({ ok: false, erreur: "Livreur introuvable." }, 404);

  if (req.method === "DELETE") {
    await livreurs.delete(id);
    return json({ ok: true });
  }
  if (req.method === "PATCH") {
    const d = await lireJson(req);
    if (!d) return json({ ok: false, erreur: "Format invalide." }, 400);
    let code;
    if (typeof d.actif === "boolean") fiche.actif = d.actif;
    if (d.nom !== undefined && texte(d.nom, 60).length >= 2) fiche.nom = texte(d.nom, 60);
    if (d.nouveauCode) {
      code = nouveauCode();
      fiche.code = hacher(code);
      fiche.version = (fiche.version || 0) + 1; // l'ancien téléphone est déconnecté
      fiche.abonnements = [];
    }
    await livreurs.setJSON(id, fiche);
    return json({ ok: true, livreur: publique(fiche), ...(code ? { code } : {}) });
  }
  return json({ ok: false, erreur: "Méthode non prise en charge." }, 405);
}

export default avecCors(traiter);

export const config = {
  path: ["/api/livreurs", "/api/livreurs/:id"],
  rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
