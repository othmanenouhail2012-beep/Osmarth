/* ==========================================================================
   OSMART — Comptes clients
   --------------------------------------------------------------------------
   POST  /api/compte/inscription  { nom, telephone, motDePasse, ville?, adresse?,
                                    commandes?: [{ ref, jeton }] }
   POST  /api/compte/connexion    { telephone, motDePasse, commandes? }
   GET   /api/compte              (connecté) fiche + commandes et leur suivi
   PATCH /api/compte              (connecté) { nom?, ville?, adresse? }

   Le compte est identifié par le numéro de téléphone. « commandes » permet de
   rattacher une commande passée juste avant sans compte : le jeton secret
   gardé par le navigateur prouve qu'elle appartient bien à ce client.
   ========================================================================== */
import {
  REF, avecCors, creerJeton, empreinte, hacher, json, lireJeton, lireJson, magasin,
  normaliserTelephone, porteur, prenom, refusSecret, secretConfigure, texte, verifier,
} from "../lib/osmart.mjs";

const MDP_MIN = 6;

const ficheClient = (f) => ({ nom: f.nom, telephone: f.telephone, ville: f.ville || "", adresse: f.adresse || "" });

/* Ce que le client voit de sa commande */
function suivi(c) {
  return {
    ref: c.ref,
    statut: c.statut,
    creeLe: c.creeLe,
    valideeLe: c.valideeLe,
    livreeLe: c.livreeLe || null,
    lignes: (c.lignes || []).map((l) => ({ id: l.id, nom: l.nom, q: l.q, sousTotal: l.sousTotal })),
    total: c.total,
    articles: c.articles,
    adresse: c.client ? [c.client.adresse, c.client.ville].filter(Boolean).join(", ") : "",
    livreur: c.statut === "expediee" && c.livreur ? { prenom: prenom(c.livreur.nom), telephone: c.livreur.telephone } : null,
    historique: (c.historique || []).filter((h) => h.statut !== "brouillon").map((h) => ({ statut: h.statut, le: h.le })),
  };
}

/* Rattache des commandes passées sans compte (preuve : leur jeton secret) */
async function rattacher(fiche, liste) {
  if (!Array.isArray(liste)) return false;
  const commandes = magasin("commandes");
  let change = false;
  for (const { ref, jeton } of liste.slice(0, 5)) {
    if (!REF.test(ref) || typeof jeton !== "string") continue;
    const c = await commandes.get(ref, { type: "json" });
    if (!c || c.jeton !== empreinte(jeton).toString("hex")) continue;
    if (c.clientId && c.clientId !== fiche.id) continue;
    if (!c.clientId) {
      c.clientId = fiche.id;
      await commandes.setJSON(ref, c);
    }
    fiche.commandes = fiche.commandes || [];
    if (!fiche.commandes.includes(ref)) {
      fiche.commandes.unshift(ref);
      change = true;
    }
  }
  return change;
}

async function inscription(req, clients) {
  const d = await lireJson(req);
  if (!d) return json({ ok: false, erreur: "Format invalide." }, 400);
  const id = normaliserTelephone(d.telephone);
  const nom = texte(d.nom, 80);
  const mdp = String(d.motDePasse || "");
  if (nom.length < 2) return json({ ok: false, champ: "nom", erreur: "Indiquez votre nom." }, 422);
  if (!id) return json({ ok: false, champ: "telephone", erreur: "Numéro marocain invalide (ex. 06 12 34 56 78)." }, 422);
  if (mdp.length < MDP_MIN) return json({ ok: false, champ: "motDePasse", erreur: "Choisissez un mot de passe d'au moins " + MDP_MIN + " caractères." }, 422);

  const maintenant = new Date().toISOString();
  const fiche = {
    id,
    nom,
    telephone: texte(d.telephone, 24),
    ville: texte(d.ville, 60),
    adresse: texte(d.adresse, 200),
    mdp: hacher(mdp),
    version: 0,
    creeLe: maintenant,
    majLe: maintenant,
    commandes: [],
  };
  await rattacher(fiche, d.commandes);
  const { modified } = await clients.setJSON(id, fiche, { onlyIfNew: true });
  if (!modified) return json({ ok: false, champ: "telephone", erreur: "Un compte existe déjà avec ce numéro : connectez-vous." }, 409);
  return json({ ok: true, jeton: creerJeton("c", id, 0), client: ficheClient(fiche) });
}

async function connexion(req, clients) {
  const d = await lireJson(req);
  if (!d) return json({ ok: false, erreur: "Format invalide." }, 400);
  const id = normaliserTelephone(d.telephone);
  const fiche = id ? await clients.get(id, { type: "json" }) : null;
  // Même réponse que le numéro existe ou non
  if (!fiche || !verifier(String(d.motDePasse || ""), fiche.mdp)) {
    return json({ ok: false, erreur: "Numéro ou mot de passe incorrect." }, 401);
  }
  if (await rattacher(fiche, d.commandes)) await clients.setJSON(id, fiche);
  return json({ ok: true, jeton: creerJeton("c", id, fiche.version || 0), client: ficheClient(fiche) });
}

async function ficheConnectee(req, clients) {
  const session = lireJeton(porteur(req), "c");
  if (!session) return null;
  const fiche = await clients.get(session.s, { type: "json" });
  if (!fiche || (fiche.version || 0) !== session.v) return null;
  return fiche;
}

async function monCompte(fiche) {
  const commandes = magasin("commandes");
  const liste = await Promise.all((fiche.commandes || []).slice(0, 50).map((ref) => commandes.get(ref, { type: "json" })));
  return json({
    ok: true,
    client: ficheClient(fiche),
    commandes: liste.filter((c) => c && c.statut !== "brouillon").map(suivi),
  });
}

async function modifier(req, clients, fiche) {
  const d = await lireJson(req);
  if (!d) return json({ ok: false, erreur: "Format invalide." }, 400);
  if (d.nom !== undefined) {
    const nom = texte(d.nom, 80);
    if (nom.length < 2) return json({ ok: false, champ: "nom", erreur: "Indiquez votre nom." }, 422);
    fiche.nom = nom;
  }
  if (d.ville !== undefined) fiche.ville = texte(d.ville, 60);
  if (d.adresse !== undefined) fiche.adresse = texte(d.adresse, 200);
  fiche.majLe = new Date().toISOString();
  await clients.setJSON(fiche.id, fiche);
  return json({ ok: true, client: ficheClient(fiche) });
}

async function traiter(req, context) {
  if (!secretConfigure()) return refusSecret();
  const clients = magasin("clients");
  const action = context.params && context.params.action;

  if (req.method === "POST" && action === "inscription") return inscription(req, clients);
  if (req.method === "POST" && action === "connexion") return connexion(req, clients);
  if (action) return json({ ok: false, erreur: "Adresse inconnue." }, 404);

  const fiche = await ficheConnectee(req, clients);
  if (!fiche) return json({ ok: false, erreur: "Session expirée : reconnectez-vous." }, 401);
  if (req.method === "GET") return monCompte(fiche);
  if (req.method === "PATCH") return modifier(req, clients, fiche);
  return json({ ok: false, erreur: "Méthode non prise en charge." }, 405);
}

export default avecCors(traiter);

export const config = {
  path: ["/api/compte", "/api/compte/:action"],
  // Freine les essais de mots de passe : 30 requêtes par minute et par adresse IP
  rateLimit: { windowLimit: 30, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
