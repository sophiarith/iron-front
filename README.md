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

## Saves and match history

Single-player games autosave every 20 seconds, when the app goes to the background, and when you quit to the menu.
**Continue** on the main menu resumes the last game. Finished games (and online games you leave) are recorded in
**Match history** with result, map, difficulty, length and stats. Both live in the browser's local storage on that device.

## Credits

Ground textures in `tex/` are from [Poly Haven](https://polyhaven.com) and are CC0 (public domain).

3D models in `models/` (units, buildings, animals) come from [Poly Pizza](https://poly.pizza). CC-BY 3.0 models require crediting their authors:

| File | Model | Author | Licence | Source |
|---|---|---|---|---|
| `a_bear.glb` | Running Brown Bear | Google Data Arts Team | CC-BY 3.0 | https://poly.pizza/m/Coppphok4P |
| `a_wolf.glb` | Wolf | Quaternius | CC0 1.0 | https://poly.pizza/m/XU7oNeKShV |
| `b_container.glb` | Container | KolosStudios | CC-BY 3.0 | https://poly.pizza/m/CQMziXZfYh |
| `b_dish.glb` | Satellite Dish | Kenney | CC0 1.0 | https://poly.pizza/m/IDRrztoAMB |
| `b_factory.glb` | Factory | Poly by Google | CC-BY 3.0 | https://poly.pizza/m/2J7L2oILiwP |
| `b_gastank.glb` | Gas Tank | Quaternius | CC0 1.0 | https://poly.pizza/m/RoCvKBGkoC |
| `b_office.glb` | Large Building | Kenney | CC0 1.0 | https://poly.pizza/m/sxXonOmtct |
| `b_plant.glb` | Factory | Poly by Google | CC-BY 3.0 | https://poly.pizza/m/fiTYyyiZXqF |
| `b_port.glb` | Shipping Port | Quaternius | CC0 1.0 | https://poly.pizza/m/mJXJPCIkbM |
| `b_pylon.glb` | Power Pylon | Google Data Arts Team | CC-BY 3.0 | https://poly.pizza/m/gpIZxirG4X |
| `b_radar.glb` | Roof Radar | Quaternius | CC0 1.0 | https://poly.pizza/m/V7XQDxF8JC |
| `b_silos.glb` | Silos | Poly by Google | CC-BY 3.0 | https://poly.pizza/m/cmFRkvRgpiv |
| `b_tent.glb` | Survival Engine  | Indie Marc | CC-BY 3.0 | https://poly.pizza/m/vQANVbSE0v |
| `b_tower.glb` | TV Tower | Quaternius | CC0 1.0 | https://poly.pizza/m/R8DtfW6Nx5 |
| `b_watertank.glb` | Water Tank | Quaternius | CC0 1.0 | https://poly.pizza/m/XVB8vUbnZb |
| `destroyer.glb` | Simple Battleship | Thomas de Rivaz | CC-BY 3.0 | https://poly.pizza/m/aYAmfkUYZjg |
| `gunboat.glb` | Military Boat | Zsky | CC-BY 3.0 | https://poly.pizza/m/wouBxOe3CD |
| `harvester.glb` | Truck | Zsky | CC-BY 3.0 | https://poly.pizza/m/EWp0hGvZPV |
| `heavy.glb` | Tank | KolosStudios | CC-BY 3.0 | https://poly.pizza/m/egcLMSGiuA |
| `heli.glb` | Helicopter | Zsky | CC-BY 3.0 | https://poly.pizza/m/hG2Qr0A3zR |
| `jeep.glb` | Humvee | madtrollstudio | CC-BY 3.0 | https://poly.pizza/m/Ebryot9iKM |
| `jet.glb` | Jet | jeremy | CC-BY 3.0 | https://poly.pizza/m/6fyLMORhgGK |
| `mlauncher.glb` | Light Tank | Zsky | CC-BY 3.0 | https://poly.pizza/m/S1jUTRmAjD |
| `pillbox.glb` | Gatelng Gun Turret | Zsky | CC-BY 3.0 | https://poly.pizza/m/T8ofhRSenf |
| `sam.glb` | Missile Turret | Zsky | CC-BY 3.0 | https://poly.pizza/m/RqnAj5N9fL |
| `soldier2.glb` | Soldier | KolosStudios | CC-BY 3.0 | https://poly.pizza/m/p0wFrzSVLS |
| `tank.glb` | Tank | Zsky | CC-BY 3.0 | https://poly.pizza/m/7GG1xDtc8l |
| `turret.glb` | Gun Cannon Turret | Zsky | CC-BY 3.0 | https://poly.pizza/m/rxgAVyYKh6 |
| `a_scorpion.glb` | Scorpion | Google Data Arts Team | CC-BY 3.0 | https://poly.pizza/m/WCIGJcF4gm |
| `a_croc.glb` | Crocodile | Poly by Google | CC-BY 3.0 | https://poly.pizza/m/2an6E2WjW3z |
| `a_tiger.glb` | Tiger | Poly by Google | CC-BY 3.0 | https://poly.pizza/m/5A3w06FXUup |
| `a_hyena.glb` | Hyena | Poly by Google | CC-BY 3.0 | https://poly.pizza/m/1oHM48-dY6O |
| `a_boar.glb` | Boar | Poly by Google | CC-BY 3.0 | https://poly.pizza/m/57fSWum6F1P |

Animal sounds in `sfx/` are CC0 recordings from [Freesound](https://freesound.org) (credit not required, given anyway):

| File | Recording | Author | Source |
|---|---|---|---|
| `wolf_howl.mp3` | 22_Lobo_aullando.wav | JoseAgudelo | https://freesound.org/people/JoseAgudelo/sounds/472402/ |
| `wolf_growl.mp3` | 30-wolfGrowling.wav | cazadordoblekatana | https://freesound.org/people/cazadordoblekatana/sounds/429123/ |
| `wolf_cry.mp3` | 15-WolfCrying.wav | cazadordoblekatana | https://freesound.org/people/cazadordoblekatana/sounds/429109/ |
| `bear_growl.mp3` | Bear Angry Growl | celldroid | https://freesound.org/people/celldroid/sounds/763026/ |
| `bear_short.mp3` | growl6.wav | lendrick | https://freesound.org/people/lendrick/sounds/77637/ |
| `tiger_roar.mp3` | tiger_roar.wav | Vaporpup | https://freesound.org/people/Vaporpup/sounds/571288/ |
| `lion_grunt.mp3` | Lion Grunt.wav | 8bitmyketison | https://freesound.org/people/8bitmyketison/sounds/699928/ |
| `hyena_laugh.mp3` | HyenaLaugh1.wav | sounagix | https://freesound.org/people/sounagix/sounds/680844/ |
| `dog_growl.mp3` | Dog Shih Tzu Growling 03.wav | Glitchedtones | https://freesound.org/people/Glitchedtones/sounds/372537/ |
| `dog_yelp.mp3` | Malinois Good Morning Yawn Yelp | qubodup | https://freesound.org/people/qubodup/sounds/827319/ |
| `croc_growl.mp3` | CrocodilianTypeGrowl | Ovkovko | https://freesound.org/people/Ovkovko/sounds/825609/ |
| `bite.mp3` | Bite (Cartoon Style) | Jofae | https://freesound.org/people/Jofae/sounds/353067/ |
| `rattle.mp3` | Reptiles - Snake; Timber Rattlesnake, Rattle, Close Perspective | TheKingOfGeeks360 | https://freesound.org/people/TheKingOfGeeks360/sounds/855914/ |
| `hiss.mp3` | hiss2.wav | Reitanna | https://freesound.org/people/Reitanna/sounds/343927/ |
| `beetle.mp3` | Beetle Squark5.wav | warrenXG | https://freesound.org/people/warrenXG/sounds/502211/ |
| `pig_grunt.mp3` | Pig.ogg | egomassive | https://freesound.org/people/egomassive/sounds/536746/ |
| `pig_snort.mp3` | Pig - Snort 9 - 96kHz.wav | JarredGibb | https://freesound.org/people/JarredGibb/sounds/233158/ |
| `pig_scream.mp3` | Pig - Scream 3 - 96kHz.wav | JarredGibb | https://freesound.org/people/JarredGibb/sounds/233153/ |

Building pads, the airfield runway, the silo doors, effects and the fallback shapes are made in code.
