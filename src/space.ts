import { SQUARES, type Chess, type Square } from 'chess.js';

export type SquareControl = { white: number; black: number };

export function getSquareControl(game: Chess): Map<Square, SquareControl> {
  const control = new Map<Square, SquareControl>();

  for (const square of SQUARES) {
    const white = game.attackers(square, 'w').length;
    const black = game.attackers(square, 'b').length;
    if (white || black) control.set(square, { white, black });
  }

  return control;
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
