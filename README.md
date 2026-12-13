# TIDEMAPPER — dead ends flood first

[![make.fun bounty](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/Cogaich/tidemapper/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/Cogaich/tidemapper/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)

You keep the charts of a lighthouse that is sinking one corridor at a
time. Ink your way across the parchment, reach the amber beacon, and
remember the one rule this maze bends: **the dead ends flood first**. A
wrong turn is not just wasted steps — it is standing exactly where the
sea arrives earliest.

## The twist, in one breath

The water does not rise evenly. It hunts the branches first, so the map
you ink doubles as a forecast: the bluest hatching gathers where the
maze ends, and the safest ground is the route you were meant to take.

## How it plays

- A local maze viewport beside a parchment map that inks in as you
  explore, walked route and flooded branches included, with the amber
  beacon starred from the first second.
- Flood order comes from maze topology alone: dead-end tips warn with
  chevrons, shallow water slows you to two steps a tile, deep water
  drowns. Nobody dies without two visible warnings and a dry road home.
- Three tools that change the route, each costing one step because the
  tide does not pause for carpentry: the **pick** breaks a cracked wall
  into a shortcut, a **plank** bridges deep water, and a **sluice** gate
  trades one quadrant's water for another's.
- The sluice is a priced decision, never a blind one. Standing on a gate
  wheel and pressing 2 arms a preview: both quadrants tint on the map
  and are outlined and labelled in the maze, and a card states the
  trade in numbers — the drained
  quadrant is held back three tide intervals and charted onto your
  parchment, the flooded quadrant is advanced only one interval, so no
  tile can jump from warning straight to deep, and the card counts the
  tiles that would dry out against the tiles that would worsen. Press 2
  or Enter again to open the gate; move to walk away from the decision.
- Five depths, each adding exactly one idea: First Ink, Cracked Stone,
  Sluice Trade, Deep Water, and The Beacon Stair.
- Every run is timed and counted — time, steps, wrong turns, tools used,
  map inked, and a live cumulative score — against a par proved by an
  exact A* solver searching position, broken walls, planks, spent gates,
  and tide step together. Wrong turns are judged against that optimal
  play, so following par scores zero of them by construction, and
  unsolvable seeds are rejected inside generation, never shown.
- Runs are seeded and shareable (`#seed=brine-song-17&depth=3`);
  retrying a seed rebuilds the identical maze, and per-seed best scores
  persist locally where storage allows.

## Controls

WASD or arrow keys move, with input buffering so fast corners never drop
and held keys repeat at tween cadence. Keys 1/2/3 select pick, sluice,
or plank; or click a tool in the belt, then its highlighted target tile.
For the sluice, the first press previews the trade and the second opens
the gate. P pauses (or steps back from an armed preview), M mutes the
synthesised WebAudio — listen for drips quickening and sinking in pitch
as a dead end closes in — R retries the same seed, N starts a new run,
and Enter confirms on the results screens.

## Run it

Open `game/index.html` in a desktop browser. Static files only, no
network requests, works from `file://`. To produce the competition
output exactly as the grader receives it:

```sh
node main.ts
```

That copies `game/` and `screenshots/` byte-for-byte to the output
directory (`/output`, or `$MAKEFUN_OUTPUT_DIR`), verifies the
screenshots by hash, and writes `dossier.json` with the kit builder in
`vendor/makefun-game.ts`.

## Source layout

One clear job per file under `game/js/`: seeded randomness; tide and
flood order; solver and par; maze generation; run state; audio
synthesis; input and buffering; maze viewport rendering; parchment map
and HUD; and the main loop with pause, drowned, and finish screens.
Classic scripts and Canvas 2D, no dependencies and no external assets.

Built for the [make.fun best maze game bounty](https://make.fun/bounty/best-maze-game-20261212-1200?ref=d9dj2dyr).
MIT licensed. All names, art, levels, and sounds are original.
