# 🌆 NEON VENDETTA

**One city. One car. One score to settle.**

An original 3D browser game: free-roam a neon night city, run checkpoint street
races against the clock, and settle it rooftop-style in 1v1 arena fights.
Built for a player who loves open-world driving, racing, and fighting games —
but with its own city, car, fighters, and name. No assets, characters, or logos
from any existing franchise.

## ▶️ Play

**https://jweb0689.github.io/neon-vendetta/**

Or run it locally (any static server — ES modules need http, not `file://`):

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

Best on desktop with a keyboard. Touch controls appear on mobile; a gamepad
works for driving (left stick steer, RT gas, LT brake, RB nitro, A handbrake).

## 🎮 Modes

| Mode | What you do |
|---|---|
| 🏙️ **Free Roam** | Cruise the procedural neon city, dodge traffic, grab 💵 cash pickups (+$50). Drive into the glowing **🏁 RACE** gate (north) or **🥊 ARENA** gate (east) to start those modes. |
| 🏁 **Street Race** | 8 checkpoints across the city against the clock. Follow the yellow nav arrow and the light beam. Best time is saved in your browser; prize money scales with your time. |
| 🥊 **Arena Fight** | Best-of-3 rooftop fight vs **VIPER**, an AI opponent who blocks, jumps, and gets meaner every round. Build your meter to unleash the ⚡ special. Win $600, lose and still take $150. |

## 🕹️ Controls

**Driving**

| Key | Action |
|---|---|
| `W A S D` / arrows | Accelerate, steer, brake/reverse |
| `Space` | Handbrake (drift) |
| `Shift` | Nitro (watch the blue bar — it refills) |
| `C` | Camera: chase → hood → top-down |
| `R` | Reset car to nearest road |
| `Esc` / `P` | Pause |

**Fighting**

| Key | Action |
|---|---|
| `A` / `D` | Move |
| `W` | Jump |
| `S` | Block / crouch (chip damage only) |
| `J` | Punch (fast) |
| `K` | Kick (more damage, more range) |
| `L` | ⚡ Special — needs a full meter |

## 🛠️ Tech notes

- Pure static site, **no build step**: `index.html` + `css/style.css` + `js/game.js`.
- [Three.js](https://threejs.org) r160 is vendored in `js/vendor/` (MIT licensed),
  so the game has **zero CDN/runtime dependencies** and works offline once loaded.
- The city is procedural: canvas-generated road map and building-window textures,
  instanced streetlights, gradient sky dome, fog, and a shadow-casting moonlight.
- Arcade car physics (forward/lateral grip model, handbrake drift, nitro FOV kick),
  circle-vs-AABB building collisions, traffic AI driving the grid.
- Fighters are code-animated low-poly rigs (no model files) with a state-machine AI.
- All sound is synthesized live with WebAudio — engine hum pitched to speed,
  checkpoint chimes, hit thuds. No audio files.
- Honest scope note: this is a polished single-session **browser** 3D game, not an
  Unreal Engine / AAA-studio production. It runs anywhere a browser does, which is
  the point — click the link and play.

## 📁 Layout

```
index.html                  page, HUD, menus, touch controls
css/style.css               neon UI styling
js/game.js                  the whole game (~1,100 lines)
js/vendor/three.module.min.js   Three.js r160 (MIT)
```
