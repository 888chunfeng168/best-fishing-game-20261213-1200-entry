# Lantern Tide

![make.fun competition](https://make.fun/badge/best-fishing-game-20261213-1200.svg)
![rank](https://make.fun/badge/best-fishing-game-20261213-1200/888chunfeng168/best-fishing-game-20261213-1200-entry/rank.svg)
![reward](https://make.fun/badge/best-fishing-game-20261213-1200/888chunfeng168/best-fishing-game-20261213-1200-entry/reward.svg)

A one-day fishing game in a lantern-lit cove, built for the
[make.fun best fishing game bounty](https://make.fun/c/best-fishing-game-20261213-1200).

Pick a spot and bait, hold to charge the cast, and watch the bobber through
false nibbles — strike only on the real plunge. Then fight the fish on a
tension line: reel while it rests, give line while it runs, and keep the
needle out of the red. Twelve species keep their own hours and depths, from
the dawn Ember Trout to the Lantern King that only rises at dusk. Every cast
eats daylight; land 420 coins of fish before lantern time (21:00) for the
harbour bonus, and spend the takings on bait, rods and stronger line.
Harbour milestones (first fish, five fish, six species known…) pay small
one-off bonuses along the way, and the angler's log tracks every species
you have ever landed, with its best weight.

## Play

Static files, no build step, no network:

```sh
node serve.ts        # then open http://localhost:8080
```

Or serve `game/` with any static HTTP server.

- **Hold + release Space / mouse** — charge and cast (further = deeper fish)
- **Space / click on the plunge** — strike; nibbles are false alarms
- **Hold during the fight** — reel in; **release when it runs** — give line
- **1 / 2 / 3** — Sunny Shallows / Reed Shadows / The Deep Drop
- **Q / E** — cycle bait · **B** shop · **L** log · **H** help · **P** pause · **M** mute

All art is drawn with canvas paths at run time and every sound is
synthesised with WebAudio — the game ships no image or audio files.

## Layout

- `game/` — the static game (`index.html` + `src/main.js`, `data.js`, `art.js`, `audio.js`)
- `screenshots/` — 1280×900 shots of the game itself
- `main.ts` — hands the game in: copies `game/` + `screenshots/` to the output
  and writes `dossier.json` with `vendor/makefun-game.ts`
- `serve.ts` — local static server for play-testing
