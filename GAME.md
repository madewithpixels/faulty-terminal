# SEGFAULT: the hidden game (`game/claude`)

A twin-stick arena shooter a level deeper inside the terminal: it runs in the real faulty-terminal shader, with the launching page's look. Its name is still to be decided: set `FaultyTerminalConfig.gameTitle` to show one. Offered from a button; nothing extra downloads until it is pressed.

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
- **The launch:** knocked-out headings (the big 'Thanks') drop out of the page's field, then the page dives into the glass; the game's terminal (the launching page's own settings) comes up and the madewithpixels heart forms in the glyph field and lifts off it, using the home page's lift resolve. That heart (the terminal's own 9×7 mask) is your ship: its point is the cannon and turns to where you fire, it kicks back on each shot, beats on the title, casts a shadow on the glass, and drags the terminal's cursor effect with it. It re-forms the same way after each life.
- **Enemies** (original names and art; arena-shooter behaviours): drifters wander, seekers home in, dodgers sidestep your shots, splitters break into three orbiting shards, worms trail tails you cannot shoot, sparks swarm out of an overfed black hole. Waves arrive in formations: corners, a ring round you, a swarm. Every enemy leans on the glyph grid as it moves.
- **Black holes** drift, pull you, enemies, shots and loose dots, throw dots into orbit, bend and swirl the glyph field, attract each other, orbit and merge. They grow as they feed and burst into sparks at fourteen; shoot or bomb them for big points.
- **No trails or smear:** every frame is drawn fresh, the terminal's phosphor afterglow and colour fringe are off in the game, objects cast no glow, and explosion dots flicker out rather than fade.
- **High scores:** 3 letters, top 8, stored in the browser.

## How it works
- `src/launcher.js` ships in the main script. It handles clicks on `[data-ft-game]`, pauses the page terminals and loads the game from beside the main script.
- `src/game/` builds to `dist/faulty-terminal.game.min.js`. The build bakes its SRI hash into the main script.
- The game mounts its own instance of the effect with `FaultyTerminal.mount()`, using the launching page's settings and cell size, and splices itself into that shader through the `layer` option (`src/game/field.js`).
- Game objects are dots on an even lattice, five to a cell; text is drawn in each cell's glyph area like the field's characters; headings are solid brand-coloured cells (`src/game/dots.js`).
- The ship is an HTML heart (9×7 pixels, like the site's `.mwp-logo`) above the canvas, placed through the glass curve.
- Core additions, unused unless asked for: the `layer` option; `mount()`, `suspend()`, `resume()`, `destroy()`, `cellGrid()`, `toCell()`, `toScreen()`; `logoLift` may be an element.

## Download size (gzipped)
- On launch: about 19 KB (the game file).
- On every page: about 1.4 KB more than before (the launcher and the core hooks).

## Putting it on the site
1. Add the attribute `data-ft-game` to the button on `/contact-success`.
2. Point the site footer at the new build, with its new integrity hash. Both files must come from the same commit.

## Tested, and not
Played in headless Chromium without graphics hardware, at desktop, phone portrait and phone landscape sizes, with emulated touch.

**Unfinished or unproven**
- Not tried on a real phone, so touch feel and frame rate are unproven. The full terminal shader now runs at up to 60fps during the game, which costs more than the old separate renderer; it lowers its own resolution if the frame rate drops.
- Not tried with a real gamepad, in Safari or Firefox, or by ear: the sound has never been heard.
- Difficulty is a first guess.
- Not compared against the live `/contact-success` settings; the game inherits them at runtime, so check it there.
- With reduced motion on, the background field holds still while the game plays on top.
- No shared high score table or name blocklist yet.
- Scores are not comparable across screen sizes, because the arena changes size.
- The dive scales the page's top-level elements; a page element with its own transform animation may jump at the start or end.
- iPhone Safari may not go full screen; the game fills the page.
- `main` has moved on (v1.18.0) since the base commit, so merging needs a rebuild of `dist/`.
