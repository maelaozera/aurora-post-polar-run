# Aurora Post: Polar Run ✉️

[![make.fun bounty](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/maelaozera/aurora-post-polar-run/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/maelaozera/aurora-post-polar-run/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

You are the fjord's post pilot. Thread your little red floatplane through
every glowing mail ring over an Arctic fjord — under dawn light, a full
aurora, or a midnight snow squall — then bring her home and grease the
landing on the gravel strip at Skerry Post.

![Chasing the gold ring](screenshots/2-ring-chase.jpg)
![Banking under the aurora](screenshots/3-aurora-bank.jpg)

## How to play

1. Pick a mission with **1 / 2 / 3**, press **Enter** to start.
2. Hold **Shift** for full throttle, roll down the strip, and press **W**
   to climb away once you are fast enough.
3. Fly through the rings **in order** — gold is next, teal is later.
   Threading the exact centre earns a perfect bonus.
4. After the last ring, follow the chart home and land gently on the
   strip: slow, wings level, lined up with the edge lights.
5. Score comes from rings, perfect centres, beating par time, and how
   soft and centred your landing is.

Watch your airspeed: fly too slowly and the wing stalls — the nose drops
and the warning sounds until you dive to regain speed. Crosswind pushes
you sideways on the harder missions, and the fjord water is always there
for an emergency alighting (you are a floatplane, after all).

## Controls

| Key | Action |
| --- | --- |
| W / ↑ | Climb |
| S / ↓ | Descend |
| A D / ← → | Bank left / right |
| Q / E | Rudder |
| Shift / Ctrl (or R / F) | Throttle up / down |
| Mouse drag | Steer like a stick |
| P or Esc | Pause |
| H | Toggle the help bar |
| M | Mute |

## The three missions

- **Dawn Patrol** — five rings in first light, a gentle introduction.
- **Aurora Run** — seven rings under a full aurora with a crosswind.
- **Midnight Mail** — nine rings in a snow squall, for post pilots only.

## Running it

No build step and no network requests: serve the `game/` folder with any
static server (`node serve.ts` serves it on http://localhost:8080) and
open it in a desktop browser. Everything — terrain, aurora, engine and
wind sound — is generated in code with Canvas 2D and WebAudio.

Deterministic screenshot scenes live at `?shot=1` … `?shot=4`
(menu, ring chase, aurora bank, final approach).

## Layout

- `game/src/config.js` — tuning, palette, missions
- `game/src/world.js` — fjord terrain, runway, ring routes, settlements
- `game/src/render.js` — chase-view perspective renderer
- `game/src/hud.js` — gauges, compass, minimap, screens
- `game/src/main.js` — flight model and game state
- `game/src/audio.js` — synthesised engine, wind and chimes
- `game/src/input.js`, `random.js`, `shots.js` — controls, seeded noise, scenes

MIT licensed — see [LICENSE](LICENSE). Built for the make.fun
"best flight game" bounty; the fjord, rings and aurora are all original.
