const scope = self.registration.scope;
const prefix = "neartalk-" + scope + "-";
const current = prefix + version;
const urls = files.map((f) => new URL(f, scope).href);
self.addEventListener("install", (e) =>
  e.waitUntil(
    caches
      .open(current)
      .then((c) =>
        c.addAll(urls.map((url) => new Request(url, { cache: "reload" }))),
      ),
  ),
);
self.addEventListener("activate", (e) =>
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys())
        if (k.startsWith(prefix) && k !== current) await caches.delete(k);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("message", (e) =>
  e.waitUntil(
    (async () => {
      const c = await caches.open(current);
      if (e.data === "repair") {
        await Promise.allSettled(
          urls.map(async (url) => {
            if (!(await c.match(url)))
              await c.add(new Request(url, { cache: "reload" }));
          }),
        );
      }
      const ok = await Promise.all(
        urls.map(async (url) => !!(await c.match(url))),
      );
      e.ports[0]?.postMessage(ok.every(Boolean));
    })(),
  ),
);
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const url = e.request.url === scope ? scope + "index.html" : e.request.url;
  if (!urls.includes(url)) return;
  e.respondWith(
    (async () => {
      const c = await caches.open(current);
      const file = await c.match(url);
      if (file) return file;
      const res = await fetch(url);
      if (res.ok) await c.put(url, res.clone());
      return res;
    })(),
  );
});
