// Keeps a copy of the app's own files, so it opens at once and can say that the server is out of reach.
// It never stores anything from /api: a home's state must always be live.
const CACHE = 'atelier-home-1'
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return
  e.respondWith((async () => {
    const cache = await caches.open(CACHE)
    try {
      const fresh = await fetch(e.request)
      if (fresh.ok) await cache.put(e.request, fresh.clone())
      return fresh
    } catch (error) {
      const kept = await cache.match(e.request.mode === 'navigate' ? '/' : e.request)
      if (kept) return kept
      throw error
    }
  })())
})
