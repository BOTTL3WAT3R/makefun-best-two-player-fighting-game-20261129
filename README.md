# Emberpit Duel

[![make.fun](https://make.fun/badge/best-two-player-fighting-game-20261129-1200.svg)](https://make.fun/bounty/best-two-player-fighting-game-20261129-1200)
[![rank](https://make.fun/badge/best-two-player-fighting-game-20261129-1200/BOTTL3WAT3R/makefun-best-two-player-fighting-game-20261129/rank.svg)](https://make.fun/bounty/best-two-player-fighting-game-20261129-1200)
[![reward](https://make.fun/badge/best-two-player-fighting-game-20261129-1200/BOTTL3WAT3R/makefun-best-two-player-fighting-game-20261129/reward.svg)](https://make.fun/bounty/best-two-player-fighting-game-20261129-1200)

An original two-player fighting game for the make.fun bounty
[Make the best two-player fighting game](https://make.fun/bounty/best-two-player-fighting-game-20261129-1200).

Two duelists — Kael the Emberwright and Mira the Frost Duelist — fight on a
stone bridge above a pit of embers. Both fighters share one screen and one
keyboard: move, jump, block, punch, kick and dash, with health bars, a round
clock and a best-of-three match that ends with a winner.

## Play it

Serve the `game/` folder with any static file server and open `index.html`
in a desktop browser. The game is plain static files and makes no network
requests.

- Player 1: A/D move, W jump, S block, F punch, G kick, E ember dash
- Player 2: arrow keys move/jump/block, K punch, L kick, J ember dash
- Press C during a match to hand Player 2 to the CPU.

## Hand it in

`main.ts` (Node 22) copies `game/` and `screenshots/` to the output
directory and writes `dossier.json` there with `buildDossier` from
`vendor/makefun-game.ts`, copied unchanged from the competition kit.

## License

MIT — see `LICENSE`.
