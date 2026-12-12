/* ==========================================================================
   OSMART — Notifications des livreurs (Web Push, gratuit)
   --------------------------------------------------------------------------
   Chaque téléphone de livreur qui a touché « Activer les alertes » est
   enregistré dans sa fiche. À chaque nouvelle commande, tous les livreurs
   actifs reçoivent une notification, même application fermée.
   ========================================================================== */
import webpush from "web-push";
import { magasin, prenom } from "./osmart.mjs";

export function pushConfigure() {
  return Boolean(process.env.OSMART_VAPID_PUBLIC && process.env.OSMART_VAPID_PRIVATE);
}

function preparer() {
  webpush.setVapidDetails(
    process.env.OSMART_VAPID_SUJET || "https://osmart-boutique.netlify.app",
    process.env.OSMART_VAPID_PUBLIC,
    process.env.OSMART_VAPID_PRIVATE
  );
}

/* Envoie le même message à tous les livreurs actifs (sauf « sauf ») */
export async function notifierLivreurs(message, { sauf } = {}) {
  if (!pushConfigure()) return { envoyes: 0 };
  preparer();
  const livreurs = magasin("livreurs");
  const { blobs } = await livreurs.list();
  let envoyes = 0;
  await Promise.all(
    blobs.map(async ({ key }) => {
      if (key === sauf) return;
      const l = await livreurs.get(key, { type: "json" });
      if (!l || !l.actif || !(l.abonnements || []).length) return;
      const morts = [];
      await Promise.all(
        l.abonnements.map(async (abo) => {
          try {
            await webpush.sendNotification(abo, JSON.stringify(message), { TTL: 3600, urgency: "high", timeout: 5000 });
            envoyes++;
          } catch (e) {
            // 404 / 410 : le téléphone a retiré l'autorisation, on l'oublie
            if (e && (e.statusCode === 404 || e.statusCode === 410)) morts.push(abo.endpoint);
            else console.error("Notification non envoyée", e && (e.statusCode || e.message));
          }
        })
      );
      if (morts.length) {
        l.abonnements = l.abonnements.filter((a) => !morts.includes(a.endpoint));
        await livreurs.setJSON(key, l);
      }
    })
  );
  return { envoyes };
}

export function messageNouvelleCommande(c) {
  const nb = c.articles > 1 ? c.articles + " articles" : "1 article";
  return {
    titre: "Nouvelle commande · " + c.client.ville,
    corps: prenom(c.client.nom) + " · " + nb + " · " + c.total + " MAD à encaisser",
    ref: c.ref,
    url: "./#" + c.ref,
  };
}
