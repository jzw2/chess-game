# Chess Game

A browser-based chess game designed to help players visualize and understand the position while playing normal chess.

Play at [jzw2.github.io/chess-game](https://jzw2.github.io/chess-game/).

## Project goals

The goal is to make tactical relationships on the board easier to see without changing the rules of chess. Planned features include:

- Identifying more tactical patterns, such as discovered attacks.
- Improving explanations and visualization of tactical threats.

## Current features

- Local two-player chess with legal move and capture highlighting.
- Turn, check, checkmate, and draw status.
- Last move display and a button to start a new game.
- Automatic promotion to a queen.
- Automatic fork, pin, and skewer indicators for both sides. Select a pattern to highlight the attacking piece and its targets; the indicators update after every move.
- A space viewer that replaces the checkerboard with a neutral background, showing White's control in blue and Black's in red. Darker shading indicates more controlling pieces; squares controlled by both sides blend the colors in proportion to their control. Hover over a square for the counts. It shows attacked and defended squares, including attacks by pinned pieces and pawn diagonals, rather than legal moves or pawn advances.

The indicators describe potential patterns, not guaranteed winning moves. Pins and skewers use standard approximate piece values; lines involving equally valued pieces are not reported.

## Development

The project uses TypeScript, Vite, `chess.js`, and a Nix flake. With Nix flakes enabled, install dependencies and start the development server:

```sh
nix develop -c npm ci
nix develop -c npm run dev
```

Build and type-check the app with:

```sh
nix develop -c npm run build
```

Run the tests with `nix develop -c npm test`, or a single test file with `nix develop -c node --experimental-strip-types --test tests/space.test.mjs`.

Pushes to `master` deploy the app to GitHub Pages.
