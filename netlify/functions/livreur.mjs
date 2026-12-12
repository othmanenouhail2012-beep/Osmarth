/* ==========================================================================
   OSMART — Application livreur
   --------------------------------------------------------------------------
   GET    /api/livreur/config                 public : clé des notifications
   POST   /api/livreur/connexion              { telephone, code }
   GET    /api/livreur/commandes              disponibles, en cours, livrées
   POST   /api/livreur/commandes/:ref/prendre le livreur prend la commande
   POST   /api/livreur/commandes/:ref/rendre  il la rend (elle redevient disponible)
   POST   /api/livreur/commandes/:ref/livree  commande livrée et encaissée
   POST   /api/livreur/abonnement             active les notifications du téléphone
   DELETE /api/livreur/abonnement             les désactive

   Les livreurs sont créés dans le tableau de bord (bouton « Livreurs »),
   qui donne à chacun un code à 6 chiffres.
   ========================================================================== */
import {
  REF, avecCors, creerJeton, indexer, json, lireJeton, lireJson, magasin, normaliserTelephone,
  porteur, pourLivreur, refusSecret, secretConfigure, verifier,
} from "../lib/osmart.mjs";
import { notifierLivreurs, pushConfigure } from "../lib/notifications.mjs";

const DISPONIBLES = ["nouvelle", "confirmee"];

async function livreurConnecte(req, livreurs) {
  const session = lireJeton(porteur(req), "l");
  if (!session) return null;
  const l = await livreurs.get(session.s, { type: "json" });
  if (!l || !l.actif || (l.version || 0) !== session.v) return null;
  return l;
}

async function connexion(req, livreurs) {
  const d = await lireJson(req);
  if (!d) return json({ ok: false, erreur: "Format invalide." }, 400);
  const id = normaliserTelephone(d.telephone);
  const l = id ? await livreurs.get(id, { type: "json" }) : null;
  if (!l || !verifier(String(d.code || "").replace(/\s/g, ""), l.code)) {
    return json({ ok: false, erreur: "Numéro ou code incorrect." }, 401);
  }
  if (!l.actif) return json({ ok: false, erreur: "Votre accès est désactivé. Contactez Osmart." }, 403);
  return json({ ok: true, jeton: creerJeton("l", id, l.version || 0, 180), livreur: { nom: l.nom, telephone: l.telephone } });
}

async function lister(l) {
  const actives = magasin("commandes-actives");
  const commandes = magasin("commandes");
  const { blobs } = await actives.list();
  const liste = (await Promise.all(blobs.map((b) => commandes.get(b.key, { type: "json" })))).filter(Boolean);
  const disponibles = liste.filter((c) => DISPONIBLES.includes(c.statut) && !c.livreur);
  const enCours = liste.filter((c) => c.statut === "expediee" && c.livreur && c.livreur.id === l.id);
  const recentes = (l.livrees || []).slice(0, 20);
  const livrees = (await Promise.all(recentes.map((x) => commandes.get(x.ref, { type: "json" }))))
    .filter((c) => c && c.statut === "livree");
  const parDate = (a, b) => String(a.valideeLe || a.creeLe).localeCompare(String(b.valideeLe || b.creeLe));
  return json({
    ok: true,
    livreur: { nom: l.nom, telephone: l.telephone, notifications: (l.abonnements || []).length },
    disponibles: disponibles.sort(parDate).map(pourLivreur),
    enCours: enCours.sort(parDate).map(pourLivreur),
    livrees: livrees.map(pourLivreur),
  });
}

async function agir(l, livreurs, ref, action) {
  if (!REF.test(ref)) return json({ ok: false, erreur: "Référence invalide." }, 400);
  const commandes = magasin("commandes");
  const lu = await commandes.getWithMetadata(ref, { type: "json" });
  if (!lu || !lu.data) return json({ ok: false, erreur: "Commande introuvable." }, 404);
  const c = lu.data;
  const maintenant = new Date().toISOString();
  const par = "livreur : " + l.nom;
  const aMoi = c.livreur && c.livreur.id === l.id;

  if (action === "prendre") {
    if (aMoi && c.statut === "expediee") return json({ ok: true, commande: pourLivreur(c) });
    if (!DISPONIBLES.includes(c.statut) || c.livreur) {
      return json({ ok: false, erreur: "Trop tard : cette commande a déjà été prise." }, 409);
    }
    c.statutAvantPrise = c.statut;
    c.statut = "expediee";
    c.livreur = { id: l.id, nom: l.nom, telephone: l.telephone };
    c.priseLe = maintenant;
    c.historique = [...(c.historique || []), { statut: "expediee", le: maintenant, par }];
  } else if (action === "rendre") {
    if (!aMoi || c.statut !== "expediee") return json({ ok: false, erreur: "Cette commande n'est pas à vous." }, 409);
    c.statut = c.statutAvantPrise || "confirmee";
    c.livreur = null;
    c.priseLe = null;
    c.historique = [...(c.historique || []), { statut: c.statut, le: maintenant, par: par + " (rendue)" }];
  } else if (action === "livree") {
    if (!aMoi || c.statut !== "expediee") return json({ ok: false, erreur: "Cette commande n'est pas à vous." }, 409);
    c.statut = "livree";
    c.livreeLe = maintenant;
    c.historique = [...(c.historique || []), { statut: "livree", le: maintenant, par }];
  } else {
    return json({ ok: false, erreur: "Action inconnue." }, 404);
  }

  c.majLe = maintenant;
  // Écriture seulement si personne n'a modifié la commande entre-temps
  const { modified } = await commandes.setJSON(ref, c, { onlyIfMatch: lu.etag });
  if (!modified) return json({ ok: false, erreur: "Trop tard : cette commande vient d'être prise ou modifiée." }, 409);
  await indexer(c);

  if (action === "livree") {
    l.livrees = [{ ref, le: maintenant, total: c.total }, ...(l.livrees || []).filter((x) => x.ref !== ref)].slice(0, 100);
    await livreurs.setJSON(l.id, l);
  }
  if (action === "rendre") {
    await notifierLivreurs(
      { titre: "Commande de nouveau disponible · " + c.client.ville, corps: c.ref + " · " + c.total + " MAD à encaisser", ref, url: "./#" + ref },
      { sauf: l.id }
    ).catch(() => {});
  }
  return json({ ok: true, commande: pourLivreur(c) });
}

async function abonnement(req, l, livreurs) {
  const d = await lireJson(req);
  if (!d) return json({ ok: false, erreur: "Format invalide." }, 400);
  const abo = d.abonnement;
  if (req.method === "DELETE") {
    l.abonnements = (l.abonnements || []).filter((a) => a.endpoint !== d.endpoint);
  } else {
    const valide = abo && typeof abo.endpoint === "string" && /^https:\/\//.test(abo.endpoint) &&
      abo.keys && typeof abo.keys.p256dh === "string" && typeof abo.keys.auth === "string";
    if (!valide) return json({ ok: false, erreur: "Abonnement invalide." }, 400);
    const propre = { endpoint: abo.endpoint.slice(0, 1000), keys: { p256dh: abo.keys.p256dh.slice(0, 200), auth: abo.keys.auth.slice(0, 100) } };
    l.abonnements = [propre, ...(l.abonnements || []).filter((a) => a.endpoint !== propre.endpoint)].slice(0, 5);
  }
  await livreurs.setJSON(l.id, l);
  return json({ ok: true, notifications: l.abonnements.length });
}

async function traiter(req, context) {
  const p = context.params || {};
  if (req.method === "GET" && p.action === "config") {
    return json({ ok: true, vapid: pushConfigure() ? process.env.OSMART_VAPID_PUBLIC : null });
  }
  if (!secretConfigure()) return refusSecret();
  const livreurs = magasin("livreurs");
  if (req.method === "POST" && p.action === "connexion") return connexion(req, livreurs);

  const l = await livreurConnecte(req, livreurs);
  if (!l) return json({ ok: false, erreur: "Session expirée : reconnectez-vous." }, 401);

  if (p.ref && req.method === "POST") return agir(l, livreurs, p.ref, p.action);
  if (p.action === "commandes" && req.method === "GET") return lister(l);
  if (p.action === "abonnement" && (req.method === "POST" || req.method === "DELETE")) return abonnement(req, l, livreurs);
  return json({ ok: false, erreur: "Adresse inconnue." }, 404);
}

export default avecCors(traiter);

export const config = {
  path: ["/api/livreur/:action", "/api/livreur/commandes/:ref/:action"],
  rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
