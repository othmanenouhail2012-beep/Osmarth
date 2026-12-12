/* ==========================================================================
   OSMART LIVREUR — Service worker : notifications « Nouvelle commande »
   Reçoit les alertes envoyées par la boutique, même application fermée.
   ========================================================================== */
self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (e) { e.waitUntil(self.clients.claim()); });

self.addEventListener("push", function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { corps: e.data ? e.data.text() : "" }; }
  var titre = d.titre || "Nouvelle commande Osmart";
  e.waitUntil(Promise.all([
    self.registration.showNotification(titre, {
      body: d.corps || "Ouvrez l'application pour la prendre.",
      icon: "icon-192.png",
      badge: "icon-192.png",
      tag: d.ref || "osmart",
      renotify: true,
      requireInteraction: true,
      vibrate: [250, 120, 250, 120, 250],
      data: { ref: d.ref || null },
    }),
    // L'application ouverte se met à jour tout de suite
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (liste) {
      liste.forEach(function (c) { c.postMessage({ type: "actualiser", ref: d.ref || null }); });
    }),
  ]));
});

self.addEventListener("notificationclick", function (e) {
  e.notification.close();
  var ref = e.notification.data && e.notification.data.ref;
  var url = new URL("./" + (ref ? "#" + ref : ""), self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (liste) {
    for (var i = 0; i < liste.length; i++) {
      if ("focus" in liste[i]) {
        liste[i].postMessage({ type: "ouvrir", ref: ref });
        return liste[i].focus();
      }
    }
    return self.clients.openWindow(url);
  }));
});
