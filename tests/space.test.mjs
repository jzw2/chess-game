import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Chess } from 'chess.js';
import { getControlBreakdown, getControlChanges, getControlColor, getMoveControlPreview, getSquareAttackers, getSquareControl } from '../src/space.ts';

test('shows pawn diagonals, contested squares, and excludes pawn advances', () => {
  const game = new Chess('k7/8/2p5/8/2P5/8/8/7K w - - 0 1');
  const control = getSquareControl(game);
  assert.deepEqual(control.get('b5'), { white: 1, black: 1 });
  assert.deepEqual(control.get('d5'), { white: 1, black: 1 });
  assert.equal(control.get('c5'), undefined);
});

test('identifies the pieces attacking a square from both sides', () => {
  const game = new Chess('7k/8/2p5/8/8/2N1N3/8/K7 w - - 0 1');
  const attackers = getSquareAttackers(game, 'd5');
  assert.deepEqual(new Set(attackers.white), new Set(['c3', 'e3']));
  assert.deepEqual(attackers.black, ['c6']);
  assert.deepEqual(getSquareAttackers(game, 'a5'), { white: [], black: [] });
});

test('includes defended occupied squares but not squares behind a blocker', () => {
  const game = new Chess('7k/8/8/3P4/3R4/8/8/K7 w - - 0 1');
  const control = getSquareControl(game);
  assert.deepEqual(control.get('d5'), { white: 1, black: 0 });
  assert.equal(control.get('d6'), undefined);
});

test('includes attacks by pinned pieces even when they cannot legally move', () => {
  const game = new Chess('k3r3/8/8/8/8/2p3p1/4N3/4K3 w - - 0 1');
  assert.deepEqual(getSquareControl(game).get('c3'), { white: 1, black: 0 });
  assert.deepEqual(getSquareAttackers(game, 'c3').white, ['e2']);
  assert.ok(!game.moves({ square: 'e2', verbose: true }).some((move) => move.to === 'c3'));
});

test('keeps colors assigned to the same sides after moves and reset', () => {
  const game = new Chess();
  assert.ok(getSquareControl(game).get('d3').white > 0);
  assert.ok(getSquareControl(game).get('d6').black > 0);
  game.move('e4');
  assert.ok(getSquareControl(game).get('d3').white > 0);
  assert.ok(getSquareControl(game).get('d6').black > 0);
  assert.deepEqual(getSquareControl(game).get('f5'), { white: 1, black: 0 });
  game.move('e5');
  assert.deepEqual(getSquareControl(game).get('f5'), { white: 1, black: 0 });
  assert.deepEqual(getSquareControl(game).get('d4'), { white: 0, black: 1 });
  game.reset();
  assert.ok(getSquareControl(game).get('d3').white > 0);
  assert.equal(getSquareControl(game).get('f5'), undefined);
});

test('counts multiple pieces on each side for a contested square', () => {
  const game = new Chess('7k/8/2p5/8/8/2N1N3/8/K7 w - - 0 1');
  assert.deepEqual(getSquareControl(game).get('d5'), { white: 2, black: 1 });
});

test('breaks down unique controlled squares by occupancy, counting shared squares for both sides', () => {
  const game = new Chess('7k/8/8/8/1n6/8/Pn6/KN6 w - - 0 1');
  const breakdown = getControlBreakdown(game, getSquareControl(game));
  assert.deepEqual(breakdown.either, { total: 18, empty: 15, pawns: 1, pieces: 2 });
  assert.deepEqual(breakdown.white, { total: 7, empty: 4, pawns: 1, pieces: 2 });
  assert.deepEqual(breakdown.black, { total: 12, empty: 11, pawns: 1, pieces: 0 });
});

test('updates the control breakdown after a move and reset', () => {
  const game = new Chess();
  const breakdown = () => getControlBreakdown(game, getSquareControl(game));
  const initial = breakdown();
  game.move('e4');
  assert.notDeepEqual(breakdown(), initial);
  game.reset();
  assert.deepEqual(breakdown(), initial);
});

test('previews normal moves, castling, en passant, and queen promotion without changing the game', () => {
  const scenarios = [
    {
      before: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      from: 'e2', to: 'e4',
      after: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    },
    {
      before: 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1',
      from: 'e1', to: 'g1',
      after: 'r3k2r/8/8/8/8/8/8/R4RK1 b kq - 1 1',
    },
    {
      before: 'k7/8/5r2/3pP3/8/8/8/K7 w - d6 0 1',
      from: 'e5', to: 'd6',
      after: 'k7/8/3P1r2/8/8/8/8/K7 b - - 0 1',
    },
    {
      before: '7k/P7/8/8/8/8/8/7K w - - 0 1',
      from: 'a7', to: 'a8',
      after: 'Q6k/8/8/8/8/8/8/7K b - - 0 1',
    },
  ];

  for (const { before, from, to, after } of scenarios) {
    const game = new Chess(before);
    const expected = new Chess(after);
    const original = { fen: game.fen(), history: game.history() };
    const preview = getMoveControlPreview(game, from, to);
    assert.deepEqual(preview.control, getSquareControl(expected));
    assert.deepEqual(preview.breakdown, getControlBreakdown(expected, getSquareControl(expected)));
    assert.deepEqual({ fen: game.fen(), history: game.history() }, original);
  }
});

test('preview leaves an existing game and its history unchanged', () => {
  const game = new Chess();
  game.move('e4');
  game.move('e5');
  const before = { fen: game.fen(), history: game.history() };
  getMoveControlPreview(game, 'g1', 'f3');
  assert.deepEqual({ fen: game.fen(), history: game.history() }, before);
  assert.throws(() => getMoveControlPreview(game, 'g1', 'g5'));
  assert.deepEqual({ fen: game.fen(), history: game.history() }, before);
});

test('finds gains and losses for each side, including changes on contested squares', () => {
  const current = new Map([
    ['e4', { white: 2, black: 1 }],
    ['b3', { white: 1, black: 0 }],
    ['c3', { white: 1, black: 1 }],
  ]);
  const future = new Map([
    ['e4', { white: 1, black: 3 }],
    ['a1', { white: 0, black: 1 }],
    ['c3', { white: 1, black: 1 }],
  ]);
  const changes = getControlChanges(current, future);
  assert.deepEqual(changes.get('e4'), { white: -1, black: 2 });
  assert.deepEqual(changes.get('b3'), { white: -1, black: 0 });
  assert.deepEqual(changes.get('a1'), { white: 0, black: 1 });
  assert.equal(changes.has('c3'), false);
  assert.equal(changes.size, 3);
});

test('identifies changed squares without playing the previewed move', () => {
  const game = new Chess();
  const before = game.fen();
  const changes = getControlChanges(getSquareControl(game), getMoveControlPreview(game, 'e2', 'e4').control);
  assert.deepEqual(changes.get('d5'), { white: 1, black: 0 });
  assert.deepEqual(changes.get('f5'), { white: 1, black: 0 });
  assert.deepEqual(changes.get('a6'), { white: 1, black: 0 });
  assert.equal(game.fen(), before);
});

test('intensifies shading and blends toward the side with more control', () => {
  assert.equal(getControlColor({ white: 0, black: 0 }), 'transparent');
  const components = (control) => getControlColor(control).match(/\d+(?:\.\d+)?/g).map(Number);
  const oneWhite = components({ white: 1, black: 0 });
  const twoWhite = components({ white: 2, black: 0 });
  const equal = components({ white: 1, black: 1 });
  const moreWhite = components({ white: 2, black: 1 });
  const moreBlack = components({ white: 1, black: 2 });
  assert.ok(twoWhite[3] > oneWhite[3]);
  assert.ok(moreWhite[3] > equal[3]);
  assert.ok(moreWhite[2] > equal[2] && moreWhite[0] < equal[0]);
  assert.ok(moreBlack[0] > equal[0] && moreBlack[2] < equal[2]);
});

test('the same position has identical control regardless of whose turn it is', () => {
  const whiteTurn = new Chess();
  const blackTurn = new Chess(whiteTurn.fen().replace(' w ', ' b '));
  assert.deepEqual(getSquareControl(whiteTurn), getSquareControl(blackTurn));
});
