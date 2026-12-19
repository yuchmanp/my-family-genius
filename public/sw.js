// v5: pages are no longer cached. v4 cached every page, including the
// sign-in page served in place of "/" when a session lapsed, and replayed it
// whenever the network hiccuped: people saw the sign-in page while signed in.
// Activating v5 deletes that cache.
const CACHE_NAME = "mfg-v5";

self.addEventListener("install", () => self.skipWaiting());

// Clean up old caches on activate, and take over open pages right away.
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

// Only static files (images, icons, built JS/CSS, fonts) are cached. Pages,
// data and auth always go to the network, so the server decides who is signed
// in. Static files: network first, cache as an offline fallback.
const STATIC = /^\/(_next\/static|icons|bg)\/|\.(png|jpe?g|webp|svg|ico|woff2?)$/;

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (event.request.mode === "navigate" || !STATIC.test(url.pathname)) return;

  event.respondWith(
    caches.open(CACHE_NAME).then((cache) =>
      fetch(event.request)
        .then((response) => {
          if (response.ok && !response.redirected) {
            cache.put(event.request, response.clone());
          }
          return response;
        })
        .catch(() => cache.match(event.request))
    )
  );
});

// Push notification handler
self.addEventListener("push", (event) => {
  let data = { title: "My Family Genius", body: "You have a chore to do!" };
  try {
    data = event.data.json();
  } catch {
    // Use default
  }

  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: data.tag || "chore-reminder",
      data: { url: data.url || "/chores" },
    })
  );
});

// Open app on notification click
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url || "/chores";
  const fullUrl = new URL(url, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: "window" }).then((clients) => {
      for (const client of clients) {
        if (client.url.includes(self.location.origin) && "focus" in client) {
          return client.focus().then((focusedClient) => {
            // Try navigate() first (works on Chrome/Android)
            if (focusedClient && "navigate" in focusedClient) {
              return focusedClient.navigate(fullUrl);
            }
            // Fallback for iOS: postMessage to tell the app to navigate
            if (focusedClient) {
              focusedClient.postMessage({ type: "navigate", url: fullUrl });
            }
            return focusedClient;
          });
        }
      }
      return self.clients.openWindow(fullUrl);
    })
  );
});
