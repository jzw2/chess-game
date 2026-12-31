import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Chess } from 'chess.js';
import { getControlColor, getSquareControl } from '../src/space.ts';

test('shows pawn diagonals, contested squares, and excludes pawn advances', () => {
  const game = new Chess('k7/8/2p5/8/2P5/8/8/7K w - - 0 1');
  const control = getSquareControl(game);
  assert.deepEqual(control.get('b5'), { white: 1, black: 1 });
  assert.deepEqual(control.get('d5'), { white: 1, black: 1 });
  assert.equal(control.get('c5'), undefined);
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
