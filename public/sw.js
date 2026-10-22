const CACHE_NAAM = "csm-cache-v2";

self.addEventListener("install", (event) => {
  self.skipWaiting();
});

// Bij elke nieuwe versie van dit bestand worden ALLE oude caches gewist. In de
// vorige versie werd ook bedrijfsdata (pagina's en API-antwoorden) bewaard; dat
// blijft zo niet op het toestel achter.
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((namen) => Promise.all(namen.filter((n) => n !== CACHE_NAAM).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

// Alleen vaste, niet-persoonlijke bestanden (scripts, stijlen, pictogrammen)
// worden bewaard. Pagina's en alles onder /api bevatten gegevens van de
// gebruiker of het bedrijf en gaan altijd rechtstreeks naar de server.
function isVastBestand(url) {
  return (
    url.origin === self.location.origin &&
    (url.pathname.startsWith("/_next/static/") ||
      url.pathname.startsWith("/icons/") ||
      url.pathname === "/logo-emblem.png" ||
      url.pathname.startsWith("/pdfjs/"))
  );
}

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (!isVastBestand(url)) return; // niet onderscheppen: gewoon het netwerk

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response.ok) {
          const clone = response.clone();
          caches.open(CACHE_NAAM).then((cache) => cache.put(event.request, clone));
        }
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});

// Toont de daadwerkelijke systeemmelding zodra de server een pushbericht
// stuurt (bv. bij een nieuwe afroeporder). Werkt ook als de app niet open
// staat, zolang de browser/het besturingssysteem meldingen toestaat.
self.addEventListener("push", (event) => {
  let data = { title: "Cheese Stock Manager", body: "Er is een update.", url: "/dashboard" };
  try {
    if (event.data) data = { ...data, ...event.data.json() };
  } catch (e) {
    // geen geldige JSON meegestuurd — val terug op de standaardtekst hierboven
  }

  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      data: { url: data.url || "/dashboard" },
    })
  );
});

// Bij een tik op de melding: open de app op de relevante pagina, of geef
// focus aan een al openstaand tabblad in plaats van een nieuwe te openen.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url || "/dashboard";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.includes(self.location.origin) && "focus" in client) {
          client.navigate(url);
          return client.focus();
        }
      }
      return self.clients.openWindow(url);
    })
  );
});
