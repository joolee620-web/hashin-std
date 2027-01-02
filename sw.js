const CACHE_NAME = 'hashin-std-v1.1.3';

const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon.svg',
  './css/base.css',
  './css/draft_bars.css',
  './css/openings.css',
  './css/dims.css',
  './css/mep.css',
  './css/hide.css',
  './css/zones_layers.css',
  './css/temp_dims.css',
  './vendor/three.min.js',
  './core/schema.js',
  './core/state.js',
  './core/storage.js',
  './hardware/ble_constants.js',
  './hardware/ble_bosch.js',
  './ui/ble_ui.js',
  './engine/world.js',
  './engine/wall_outlines.js',
  './engine/wall_cutout.js',
  './engine/zone_pick.js',
  './engine/zones.js',
  './ui/zones_ui.js',
  './ui/layer_filter_ui.js',
  './engine/geometry.js',
  './engine/wall_draft.js',
  './engine/wall_label_avoid.js',
  './engine/wall_labels.js',
  './engine/column_view.js',
  './engine/column_draft.js',
  './engine/beam_view.js',
  './engine/beam_draft.js',
  './engine/opening_open.js',
  './engine/opening_view.js',
  './engine/opening_draft.js',
  './engine/dim_auto.js',
  './engine/dim_snap.js',
  './engine/dim_manual.js',
  './engine/interact.js',
  './ui/input_cad.js',
  './ui/tool_rail.js',
  './ui/menu.js',
  './ui/column_ui.js',
  './ui/beam_ui.js',
  './ui/height_chip.js',
  './ui/opening_hud.js',
  './ui/opening_ui.js',
  './ui/dim_ui.js',
  './engine/mep_catalog.js',
  './engine/mep_view.js',
  './engine/mep_draft.js',
  './ui/shell.js',
  './ui/mep_ui.js',
  './engine/obj_temp_dims.js',
  './engine/wall_dividers.js',
  './engine/wall_resize.js',
  './engine/wall_temp_dims.js',
  './ui/hide_ui.js',
  './ui/wall_dim_editor.js',
  './engine/room_square.js',
  './ui/room_square_ui.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const isNavigate = req.mode === 'navigate';
  const isCodeOrStyle = /\.(?:js|mjs|css|json|webmanifest|svg)$/i.test(url.pathname);

  event.respondWith(
    fetch(req, (isNavigate || isCodeOrStyle) ? { cache: 'no-store' } : undefined)
      .then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
        }
        return res;
      })
      .catch(async () => {
        const cached = await caches.match(req, { ignoreSearch: true });
        if (cached) return cached;
        if (isNavigate && !isCodeOrStyle) {
          const fallback = await caches.match('./index.html');
          if (fallback) return fallback;
        }
        return new Response('Offline', {
          status: 503,
          statusText: 'Service Unavailable',
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      })
  );
});
