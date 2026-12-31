import { Chess, SQUARES, type Square } from 'chess.js';

export type SquareControl = { white: number; black: number };
export type SquareControlChange = { white: number; black: number };
export type SquareAttackers = { white: Square[]; black: Square[] };
export type ControlBreakdown = { total: number; empty: number; pawns: number; pieces: number };

export function getSquareAttackers(game: Chess, square: Square): SquareAttackers {
  return {
    white: game.attackers(square, 'w'),
    black: game.attackers(square, 'b'),
  };
}

export function getSquareControl(game: Chess): Map<Square, SquareControl> {
  const control = new Map<Square, SquareControl>();

  for (const square of SQUARES) {
    const attackers = getSquareAttackers(game, square);
    const white = attackers.white.length;
    const black = attackers.black.length;
    if (white || black) control.set(square, { white, black });
  }

  return control;
}

export function getControlBreakdown(
  game: Chess,
  control: ReadonlyMap<Square, SquareControl>,
): Record<'either' | 'white' | 'black', ControlBreakdown> {
  const breakdown = {
    either: { total: 0, empty: 0, pawns: 0, pieces: 0 },
    white: { total: 0, empty: 0, pawns: 0, pieces: 0 },
    black: { total: 0, empty: 0, pawns: 0, pieces: 0 },
  };

  for (const [square, attackers] of control) {
    if (!attackers.white && !attackers.black) continue;
    const piece = game.get(square);
    const category = !piece ? 'empty' : piece.type === 'p' ? 'pawns' : 'pieces';
    breakdown.either.total++;
    breakdown.either[category]++;
    for (const color of ['white', 'black'] as const) {
      if (attackers[color] > 0) {
        breakdown[color].total++;
        breakdown[color][category]++;
      }
    }
  }

  return breakdown;
}

export function getMoveControlPreview(game: Chess, from: Square, to: Square) {
  const preview = new Chess(game.fen());
  preview.move({ from, to, promotion: 'q' });
  const control = getSquareControl(preview);
  return { control, breakdown: getControlBreakdown(preview, control) };
}

export function getControlChanges(
  current: ReadonlyMap<Square, SquareControl>,
  future: ReadonlyMap<Square, SquareControl>,
): Map<Square, SquareControlChange> {
  const changes = new Map<Square, SquareControlChange>();
  for (const square of SQUARES) {
    const before = current.get(square);
    const after = future.get(square);
    const white = (after?.white ?? 0) - (before?.white ?? 0);
    const black = (after?.black ?? 0) - (before?.black ?? 0);
    if (white || black) changes.set(square, { white, black });
  }
  return changes;
}

export function getControlColor({ white, black }: SquareControl): string {
  const total = white + black;
  if (!total) return 'transparent';
  const blue = [30, 104, 220];
  const red = [204, 48, 48];
  const color = blue.map((component, index) =>
    Math.round((component * white + red[index] * black) / total));
  const opacity = Math.min(0.86, 0.38 + 0.1 * (total - 1));
  return `rgba(${color.join(', ')}, ${opacity.toFixed(2)})`;
}
