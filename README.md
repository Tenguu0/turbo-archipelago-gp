# Turbo Archipelago GP

[![make.fun competition](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/Tenguu0/turbo-archipelago-gp/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/Tenguu0/turbo-archipelago-gp/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)

Entry for the make.fun bounty **Best Kart Racer Game**:
https://make.fun/bounty/best-kart-racer-game-20261222-1600

A real-time 3D kart racer (Three.js, bundled locally, fully offline) set
across an Indonesian archipelago. Pick your racer, pick your kart, pick a
route — then fight 7 rubber-band AI rivals over 3 laps.

![cover](cover.jpg)

## How to play

Open `game/index.html` in a desktop or phone browser (landscape). No server,
no network: everything is embedded or shipped beside the page.

Flow: **logo → loading → lobby → countdown → race → podium** (no cutscene —
this is a kart racer).

- **Lobby**: choose 1 of 8 racers, 1 of 4 karts, 1 of 3 routes and a level
  (CHILL / PRO / TURBO). You start P5 on the grid.
- **Controls**: `W A S D` / arrow keys drive, `SHIFT` drift, `SPACE` use
  item, `P` pause, `M` mute, `V` commentary toggle. On touch screens:
  ◀ ▶ DRIFT ITEM BRAKE GAS buttons, plus a fullscreen button.
- **Rocket start**: hold GAS in the last beat of the countdown. Too early
  and you spin out on the line.
- **Drift mini-turbo**: drift + steer through corners to charge blue, then
  orange; release for a boost.
- **Items** (position-weighted roulette): 🚀 BOOST, 🛡 SHIELD (blocks one
  peel), 🍌 PEEL (drop it for the kart behind), ⭐ STAR (invincible + fast).
- **Coins** raise top speed (max +10); a peel spin knocks two loose.
  **Boost pads** give a free surge. Checkpoint sectors must be crossed
  before a lap counts — no shortcuts.

## Karts — same 15 stat points, different machines

| Kart | SPD | ACC | HND | DRF | OFF | Character |
|---|---|---|---|---|---|---|
| STANDARD GT | 3 | 3 | 3 | 3 | 3 | Balanced all-rounder |
| ARROW X1 | 5 | 3 | 2 | 3 | 2 | Fastest wedge, nervous corners |
| BUGGY BOUNCE | 2 | 4 | 2 | 2 | 5 | Giant wheels, shrugs off off-road |
| DRIFT VIPER | 2 | 3 | 5 | 4 | 1 | Charges mini-turbos fast, hates grass |

Stats drive real physics: top speed, acceleration, lateral handling, drift
charge rate + turbo duration, and off-road speed cap. AI rivals run a mixed
grid of all four karts; podium and standings name every kart.

## Routes

- **PALM COAST** — sweeping beach bends, palms, umbrellas, island peaks.
- **VOLCANO SUNSET** — hairpins with real elevation over lava pools.
- **NEON HARBOR** — tight night chicanes between lit towers and containers.

Each route has its own spline layout, theme, minimap shape and saved best
lap. A live Piper-TTS commentator calls overtakes, laps, peels and the
finish, with subtitles and music ducking; a WebAudio sequencer, engine and
synth SFX carry the rest of the sound.

## Tech

- Three.js 0.170 bundled with esbuild into `game/bundle.min.js` (no CDN).
- Four karts modelled in Blender, exported as GLB and embedded base64 so
  the game runs from `file://` with zero network requests.
- Generated panorama skyboxes + environment textures per route, embedded.
- Authored source in `src/` (mirrored to `game/src/` for the dossier);
  `main.ts` hands `game/` + `screenshots/` to `/output` with the vendored
  make.fun dossier library.
- Auto-lite rendering (pixel ratio / shadows) for weaker phones,
  fullscreen landscape, touch controls, portrait rotate overlay.

## Credits

Game by **Zulfan Amin Taufiq** (Tenguu_0). Kart models: Blender.
Commentary voice: Piper TTS (en_US-bryce-medium, public-domain dataset).
One-shot SFX: CC0. Environment art: image generation, seam-healed locally.
