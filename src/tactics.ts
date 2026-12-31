import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js';

export type Tactic =
  | { kind: 'fork'; color: Color; attacker: Square; targets: Square[] }
  | { kind: 'pin' | 'skewer'; color: Color; attacker: Square; front: Square; rear: Square };

const values: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: Infinity };
const orthogonal = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const diagonal = [[1, 1], [1, -1], [-1, 1], [-1, -1]];

function capturesByColor(game: Chess, color: Color): Map<Square, Set<Square>> {
  const fen = game.fen().split(' ');
  if (fen[1] !== color) {
    fen[1] = color;
    // En passant is only available to the actual side to move.
    fen[3] = '-';
  }
  const position = new Chess(fen.join(' '));
  const captures = new Map<Square, Set<Square>>();

  for (const move of position.moves({ verbose: true })) {
    if (!move.captured) continue;
    const target = move.isEnPassant() ? `${move.to[0]}${move.from[1]}` as Square : move.to;
    const targets = captures.get(move.from) ?? new Set<Square>();
    targets.add(target);
    captures.set(move.from, targets);
  }
  return captures;
}

export function findTactics(game: Chess): Tactic[] {
  const board = game.board();
  const tactics: Tactic[] = [];
  const captures = { w: capturesByColor(game, 'w'), b: capturesByColor(game, 'b') };

  for (let rank = 0; rank < 8; rank++) {
    for (let file = 0; file < 8; file++) {
      const piece = board[rank][file];
      if (!piece) continue;

      const targets = [...(captures[piece.color].get(piece.square) ?? [])];
      if (targets.length >= 2) {
        tactics.push({ kind: 'fork', color: piece.color, attacker: piece.square, targets });
      }

      const directions = piece.type === 'q' ? [...orthogonal, ...diagonal]
        : piece.type === 'r' ? orthogonal
        : piece.type === 'b' ? diagonal
        : [];

      for (const [rankStep, fileStep] of directions) {
        const found: NonNullable<typeof piece>[] = [];
        let nextRank = rank + rankStep;
        let nextFile = file + fileStep;

        while (nextRank >= 0 && nextRank < 8 && nextFile >= 0 && nextFile < 8) {
          const target = board[nextRank][nextFile];
          if (target) {
            if (target.color === piece.color) break;
            found.push(target);
            if (found.length === 2) break;
          }
          nextRank += rankStep;
          nextFile += fileStep;
        }

        if (found.length !== 2 || !captures[piece.color].get(piece.square)?.has(found[0].square)) continue;
        const [front, rear] = found;
        if (values[front.type] === values[rear.type]) continue;

        tactics.push({
          kind: values[front.type] < values[rear.type] ? 'pin' : 'skewer',
          color: piece.color,
          attacker: piece.square,
          front: front.square,
          rear: rear.square,
        });
      }
    }
  }

  return tactics;
}
