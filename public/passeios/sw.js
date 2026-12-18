// Service worker do app Passeios para Cães (/passeios): instalar na tela inicial e avisos de passeio marcado. Sem cache.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});

self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { title: event.data ? event.data.text() : "Passeios para Cães" }; }
  event.waitUntil(self.registration.showNotification(data.title || "Passeios para Cães", {
    body: data.body || "",
    icon: "/passeios/icon-192.png",
    badge: "/passeios/icon-192.png",
    vibrate: [120, 60, 120],
    data: { url: data.url || "/passeios?painel" },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/passeios?painel", self.location.origin).href;
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    const open = list.find((c) => c.url.includes("/passeios"));
    if (open) { open.navigate?.(url); return open.focus(); }
    return self.clients.openWindow(url);
  }));
});
