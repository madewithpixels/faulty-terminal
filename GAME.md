# SEGFAULT: the hidden game (`game/claude`)

A twin-stick arena shooter that lives in the terminal look. Offered from a button; nothing extra downloads until it is pressed.

## Try it
`npm ci && npm run build`, serve the repo folder with any static server (`npx serve .`), and open `demo/game.html`.
To play on a phone, open the same page using your computer's network address.

Rules tests: `node scripts/test-game.mjs`.

## Controls
| | Move | Fire | Bomb | Pause / quit |
|---|---|---|---|---|
| Keyboard | WASD | Arrows | Space | P / Esc |
| Touch | left half | right half | BOMB button | on-screen buttons |
| Gamepad | left stick | right stick | any bumper or trigger | Start / Back |

M or the note button mutes.

## What is in it
- **Black holes** pull in you, enemies and shots, grow as they feed, burst into dead pixels at eight, and can be shot or bombed.
- **Enemies:** null (slow box), dead pixel (hops), fork (splits), leak (grows, then spills), glitch (flickers, then jumps).
- **Springy grid** that reacts to shots, kills, bombs and black holes.
- **High scores:** 3 letters, top 8, stored in the browser.

## How it works
- `src/launcher.js` ships in the main script. It handles clicks on `[data-ft-game]`, pauses the page terminals and loads the game from beside the main script.
- `src/game/` builds to `dist/faulty-terminal.game.min.js`. The build bakes its SRI hash into the main script.
- The game has its own small WebGL shader and does not use the page shader. The only change to the effect is `suspend()` / `resume()` on an instance.
- Game objects are drawn into a "one pixel per dot" buffer; fading it each frame gives the phosphor trails.
- High scores sit behind `list()` and `submit()` (`src/game/scores.js`), so a server table can replace local storage.

## Download size (gzipped)
- On launch: about 15 KB (the game file).
- On every page: about 1116 bytes more than before (the launcher).

## Putting it on the site
1. Add the attribute `data-ft-game` to the button on `/contact-success`.
2. Point the site footer at the new build, with its new integrity hash. Both files must come from the same commit.

## Tested, and not
Played in headless Chromium without graphics hardware, at desktop, phone portrait and phone landscape sizes, with emulated touch.

**Unfinished or unproven**
- Not tried on a real phone, so touch feel and frame rate are unproven. The game logic and drawing take well under 1 ms a frame on a server CPU; the cost that matters on a phone is the GPU.
- Not tried with a real gamepad, in Safari or Firefox, or by ear: the sound has never been heard.
- Difficulty is a first guess.
- No shared high score table or name blocklist yet.
- Scores are not comparable across screen sizes, because the arena changes size.
- iPhone Safari may not go full screen; the game fills the page.
- `main` has moved on (v1.18.0) since the base commit, so merging needs a rebuild of `dist/`.
