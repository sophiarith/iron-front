/* Iron Front service worker: caches the game so it works fully offline. */
const CACHE = 'ironfront-v20';
const LOCAL = ['./', './index.html', './vendor/three.min.js', './vendor/three-shim.js', './vendor/gltf-boot.js', './vendor/jsm/loaders/GLTFLoader.js', './vendor/jsm/utils/BufferGeometryUtils.js', './vendor/jsm/utils/SkeletonUtils.js',
  './models/a_bear.glb', './models/a_boar.glb', './models/a_croc.glb', './models/a_hyena.glb', './models/a_scorpion.glb', './models/a_tiger.glb', './models/a_wolf.glb', './models/b_container.glb', './models/b_dish.glb', './models/b_factory.glb', './models/b_gastank.glb', './models/b_office.glb', './models/b_plant.glb', './models/b_port.glb', './models/b_pylon.glb', './models/b_radar.glb', './models/b_silos.glb', './models/b_tent.glb', './models/b_tower.glb', './models/b_watertank.glb', './models/destroyer.glb', './models/gunboat.glb', './models/harvester.glb', './models/heavy.glb', './models/heli.glb', './models/jeep.glb', './models/jet.glb', './models/mlauncher.glb', './models/pillbox.glb', './models/sam.glb', './models/soldier2.glb', './models/tank.glb', './models/turret.glb',
  './sfx/bear_growl.mp3', './sfx/bear_short.mp3', './sfx/beetle.mp3', './sfx/bite.mp3', './sfx/croc_growl.mp3', './sfx/dog_growl.mp3', './sfx/dog_yelp.mp3', './sfx/hiss.mp3', './sfx/hyena_laugh.mp3', './sfx/lion_grunt.mp3', './sfx/pig_grunt.mp3', './sfx/pig_scream.mp3', './sfx/pig_snort.mp3', './sfx/rattle.mp3', './sfx/tiger_roar.mp3', './sfx/wolf_cry.mp3', './sfx/wolf_growl.mp3', './sfx/wolf_howl.mp3',
  './sim.js', './render3d.js', './campaign.js', './game.js', './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png',
  './tex/aerial_grass_rock_diff.jpg', './tex/aerial_grass_rock_nor.jpg', './tex/aerial_rocks_02_diff.jpg', './tex/aerial_rocks_02_nor.jpg', './tex/aerial_sand_diff.jpg', './tex/aerial_sand_nor.jpg', './tex/coast_sand_01_diff.jpg', './tex/coast_sand_01_nor.jpg', './tex/dirt_aerial_02_diff.jpg', './tex/dirt_aerial_02_nor.jpg', './tex/forest_leaves_02_diff.jpg', './tex/forest_leaves_02_nor.jpg', './tex/snow_field_aerial_diff.jpg', './tex/snow_field_aerial_nor.jpg'];
const REMOTE = ['https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js'];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(LOCAL);
    for (const url of REMOTE) { try { await c.add(new Request(url, { mode: 'cors' })); } catch (err) { /* optional */ } }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

// Serve from cache immediately, refresh the cache in the background (stale-while-revalidate).
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const cacheable = url.origin === location.origin || REMOTE.includes(req.url);
  if (!cacheable) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = await c.match(req, { ignoreSearch: true });
    const net = fetch(req).then(res => { if (res && res.ok) c.put(req, res.clone()); return res; }).catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }
    const res = await net;
    if (res) return res;
    if (req.mode === 'navigate') return (await c.match('./index.html')) || Response.error();
    return Response.error();
  })());
});
