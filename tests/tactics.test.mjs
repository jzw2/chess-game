import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Chess } from 'chess.js';
import { findTactics } from '../src/tactics.ts';

function patterns(fen, kind) {
  return findTactics(new Chess(fen)).filter((tactic) => tactic.kind === kind);
}

test('the starting position has no tactical patterns', () => {
  assert.deepEqual(findTactics(new Chess()), []);
});

test('detects a fork including a checked king', () => {
  const forks = patterns('8/5k2/2q5/4N3/8/8/8/K7 b - - 0 1', 'fork');
  const fork = forks.find((tactic) => tactic.attacker === 'e5');
  assert.ok(fork);
  assert.equal(fork.color, 'w');
  assert.deepEqual(new Set(fork.targets), new Set(['c6', 'f7']));
});

test('detects absolute and relative pins', () => {
  const absolute = patterns('4k3/4n3/8/8/8/8/8/K3R3 b - - 0 1', 'pin');
  assert.ok(absolute.some((tactic) =>
    tactic.attacker === 'e1' && tactic.front === 'e7' && tactic.rear === 'e8'));

  const relative = patterns('k3q3/4n3/8/8/8/8/8/K3R3 b - - 0 1', 'pin');
  assert.ok(relative.some((tactic) =>
    tactic.attacker === 'e1' && tactic.front === 'e7' && tactic.rear === 'e8'));
});

test('detects a skewer on a diagonal', () => {
  const skewers = patterns('7k/8/5r2/8/3q4/8/1B6/K7 b - - 0 1', 'skewer');
  assert.ok(skewers.some((tactic) =>
    tactic.attacker === 'b2' && tactic.front === 'd4' && tactic.rear === 'f6'));
});

test('detects a skewer when the king is in front', () => {
  const skewers = patterns('4q3/4k3/8/8/8/8/8/K3R3 b - - 0 1', 'skewer');
  assert.ok(skewers.some((tactic) =>
    tactic.attacker === 'e1' && tactic.front === 'e7' && tactic.rear === 'e8'));
});

test('does not report a line through a friendly blocker or equal-value pieces', () => {
  assert.deepEqual(patterns('4k3/4n3/8/8/4P3/8/8/K3R3 w - - 0 1', 'pin'), []);
  const tactics = findTactics(new Chess('k3r3/4r3/8/8/8/8/8/K3R3 w - - 0 1'));
  assert.ok(!tactics.some((tactic) =>
    tactic.kind !== 'fork' && tactic.attacker === 'e1' && tactic.front === 'e7'));
});

test('does not report illegal captures by a pinned piece as a fork', () => {
  const tactics = findTactics(new Chess('k3r3/8/8/8/8/2p3p1/4N3/4K3 w - - 0 1'));
  assert.ok(!tactics.some((tactic) => tactic.kind === 'fork' && tactic.attacker === 'e2'));
  assert.ok(tactics.some((tactic) =>
    tactic.kind === 'pin' && tactic.attacker === 'e8' && tactic.front === 'e2' && tactic.rear === 'e1'));
});

test('detects an en passant fork only while en passant is available', () => {
  const fen = 'k7/8/5r2/3pP3/8/8/8/K7 w - d6 0 1';
  const fork = patterns(fen, 'fork').find((tactic) => tactic.attacker === 'e5');
  assert.ok(fork);
  assert.deepEqual(new Set(fork.targets), new Set(['d5', 'f6']));
  assert.ok(!patterns(fen.replace(' d6 ', ' - '), 'fork').some((tactic) => tactic.attacker === 'e5'));
});

test('finds tactics for black and does not change the game or its history', () => {
  const game = new Chess();
  for (const move of ['e4', 'e5', 'Nf3', 'Nc6', 'd4', 'd6', 'Bb5']) game.move(move);
  const before = { fen: game.fen(), history: game.history() };
  assert.ok(findTactics(game).some((tactic) =>
    tactic.kind === 'pin' && tactic.color === 'w' && tactic.attacker === 'b5' &&
    tactic.front === 'c6' && tactic.rear === 'e8'));
  assert.deepEqual({ fen: game.fen(), history: game.history() }, before);

  const blackForks = patterns('8/7k/8/8/4n3/2Q3R1/8/K7 w - - 0 1', 'fork');
  const fork = blackForks.find((tactic) => tactic.attacker === 'e4');
  assert.equal(fork?.color, 'b');
  assert.deepEqual(new Set(fork.targets), new Set(['c3', 'g3']));
});

test('updates patterns when the position changes and after reset', () => {
  const game = new Chess('4k3/4n3/8/8/8/8/8/K3R3 w - - 0 1');
  assert.ok(findTactics(game).some((tactic) => tactic.kind === 'pin'));
  game.move({ from: 'e1', to: 'd1' });
  assert.ok(!findTactics(game).some((tactic) => tactic.kind === 'pin'));
  game.reset();
  assert.deepEqual(findTactics(game), []);
});
