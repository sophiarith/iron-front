# Iron Front

An original real-time strategy game for the browser: build a base, harvest ore, train an army and destroy the enemy.
It runs on phones, tablets and computers, works **offline** against the AI, and has **online 1v1**.

## Play locally
```bash
cd ra
python3 -m http.server 8000     # or: npx serve .
```
Open http://localhost:8000. To play from a phone on the same Wi-Fi, open `http://<your-computer-IP>:8000`.
(Opening `index.html` directly also works for skirmish, but offline install needs a web server.)

## Put it online (so any device can install it)
Upload the folder to any static HTTPS host: GitHub Pages, Netlify (drag & drop the folder), Cloudflare Pages, Vercel.
Then open the URL on any device and choose **Install app** (Android/desktop Chrome/Edge) or
**Share → Add to Home Screen** (iPhone/iPad). After the first visit it works with no internet.

## Online multiplayer
Player 1 taps **Host an online match** and shares the 5-letter code; player 2 enters it and taps **Join**.
Connections are peer-to-peer (WebRTC via the free PeerJS cloud broker), so no game server is needed.
Both players need internet for online matches; the host runs the simulation and should keep the game open.

## Files
| File | Purpose |
|---|---|
| `index.html` | Page layout, menus, styles |
| `sim.js` | Game rules: map generation, units, combat, economy, pathfinding, AI (no DOM, also runs in Node) |
| `render3d.js` | 3D graphics (Three.js): terrain, water, models, shadows, explosions, fog of war |
| `game.js` | Camera, touch/mouse/keyboard input, UI, sound, networking |
| `vendor/three.min.js` | Three.js r158 (MIT licence), bundled so the game works offline |
| `sw.js`, `manifest.webmanifest`, `icon*` | Offline support and app install |

To tweak balance, edit the `BUILDINGS`, `UNITS` and `WEAPONS` tables at the top of `sim.js`. `BUILD_SPEED` there controls how fast everything is built.
After changing files on a live site, bump `CACHE` in `sw.js` so installed copies update.

## Credits

Ground textures in `tex/` are from [Poly Haven](https://polyhaven.com) and are CC0 (public domain).

3D unit models in `models/` come from [Poly Pizza](https://poly.pizza). CC-BY 3.0 models require crediting their authors:

| File | Model | Author | Licence | Source |
|---|---|---|---|---|
| `tank.glb` | Tank | Zsky | CC-BY 3.0 | https://poly.pizza/m/7GG1xDtc8l |
| `heavy.glb` | Tank | KolosStudios | CC-BY 3.0 | https://poly.pizza/m/egcLMSGiuA |
| `jeep.glb` | Humvee | madtrollstudio | CC-BY 3.0 | https://poly.pizza/m/Ebryot9iKM |
| `harvester.glb` | Truck | Zsky | CC-BY 3.0 | https://poly.pizza/m/EWp0hGvZPV |
| `mlauncher.glb` | Light Tank | Zsky | CC-BY 3.0 | https://poly.pizza/m/S1jUTRmAjD |
| `heli.glb` | Helicopter | Zsky | CC-BY 3.0 | https://poly.pizza/m/hG2Qr0A3zR |
| `jet.glb` | Jet | jeremy | CC-BY 3.0 | https://poly.pizza/m/6fyLMORhgGK |
| `gunboat.glb` | Military Boat | Zsky | CC-BY 3.0 | https://poly.pizza/m/wouBxOe3CD |
| `destroyer.glb` | Simple Battleship | Thomas de Rivaz | CC-BY 3.0 | https://poly.pizza/m/aYAmfkUYZjg |
| `soldier2.glb` | Soldier | KolosStudios | CC-BY 3.0 | https://poly.pizza/m/p0wFrzSVLS |
| `pillbox.glb` | Gatelng Gun Turret | Zsky | CC-BY 3.0 | https://poly.pizza/m/T8ofhRSenf |
| `turret.glb` | Gun Cannon Turret | Zsky | CC-BY 3.0 | https://poly.pizza/m/rxgAVyYKh6 |
| `sam.glb` | Missile Turret | Zsky | CC-BY 3.0 | https://poly.pizza/m/RqnAj5N9fL |

Buildings, effects and anything else are made in code.
