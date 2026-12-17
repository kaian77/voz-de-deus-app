// Service worker do app Passeios para Cães (/passeios): só para instalar na tela inicial. Sem cache.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});
