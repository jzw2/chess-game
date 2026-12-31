# Copilot Instructions

## Project direction

This repository is a browser-based chess game in TypeScript, with development tooling and dependencies managed through Nix flakes. The current flake provides a default development shell with Node.js 22, npm, Git, and `nixfmt`.

The project aims to help players visualize tactics such as pins, skewers, and forks while preserving normal chess rules; see the README for current and planned features.

Enter the development shell with `nix develop`; format Nix files with `nix fmt`.

## Commands

Run application commands inside the flake environment:

- `nix develop -c npm run dev` starts the Vite development server.
- `nix develop -c npm run build` type-checks and creates the production bundle.
- `nix develop -c npm test` runs the tests; use `nix develop -c node --experimental-strip-types --test tests/space.test.mjs` for a single test file.
- `nix develop -c npx tsc --noEmit` runs the TypeScript type-check without emitting files.
- `nix develop -c npm run preview` serves the production bundle locally.

## Architecture and conventions

The app is a small vanilla TypeScript frontend. `src/main.ts` owns the game state and DOM rendering, `src/tactics.ts` detects tactical patterns, `src/space.ts` calculates square control, and `src/style.css` owns the responsive board and page styling. `chess.js` is the rules engine: use it for legal moves, attacks, turn state, captures, check, checkmate, and draw detection rather than duplicating chess rules in the UI. Space view uses blue for White and red for Black, blending and intensifying colors by the number of attacking pieces; it indicates attacks and defenses, not legal moves.

The board is rendered as a grid of buttons from the current `Chess` position. User interaction is selection-first: select a piece belonging to the current player, highlight the legal destinations, then make a move by selecting a highlighted square. Clicking also inspects a square; inspect-only mode suppresses moves. The inspector and space viewer share `chess.js` attack semantics, including defenses and pinned pieces. Keep DOM lookups strict and fail explicitly when required elements are missing.

GitHub Pages is deployed by `.github/workflows/pages.yml` on pushes to `master`. The workflow builds in the Nix shell and passes the Pages base path to Vite, so assets work under the project site's subdirectory.
