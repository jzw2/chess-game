import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js';
import { getControlColor, getSquareControl } from './space';
import { findTactics, type Tactic } from './tactics';
import './style.css';

function getRequiredElement<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) {
    throw new Error(`The chess app could not find ${selector}.`);
  }
  return element;
}

const boardElement = getRequiredElement<HTMLDivElement>('#board');
const statusElement = getRequiredElement<HTMLHeadingElement>('#status');
const lastMoveElement = getRequiredElement<HTMLParagraphElement>('#last-move');
const resetButton = getRequiredElement<HTMLButtonElement>('#reset');
const spaceToggle = getRequiredElement<HTMLButtonElement>('#space-toggle');
const spaceLegend = getRequiredElement<HTMLDivElement>('#space-legend');
const tacticsSummary = getRequiredElement<HTMLParagraphElement>('#tactics-summary');
const tacticsList = getRequiredElement<HTMLUListElement>('#tactics-list');

const game = new Chess();
let selectedSquare: Square | null = null;
let legalMoves: Move[] = [];
let tactics: Tactic[] = [];
let selectedTactic: number | null = null;
let showSpace = false;

const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
const pieceSymbols: Record<Color, Record<PieceSymbol, string>> = {
  w: { p: '♙', n: '♘', b: '♗', r: '♖', q: '♕', k: '♔' },
  b: { p: '♟', n: '♞', b: '♝', r: '♜', q: '♛', k: '♚' },
};

function renderBoard(): void {
  boardElement.classList.toggle('space-view', showSpace);
  boardElement.innerHTML = '';
  const board = game.board();
  const control = showSpace ? getSquareControl(game) : null;

  board.forEach((rank, rankIndex) => {
    rank.forEach((piece, fileIndex) => {
      const square = `${files[fileIndex]}${8 - rankIndex}` as Square;
      const button = document.createElement('button');
      const isLight = (rankIndex + fileIndex) % 2 === 0;
      const move = legalMoves.find((candidate) => candidate.to === square);
      const squareControl = control?.get(square);

      button.type = 'button';
      button.className = `square ${isLight ? 'light' : 'dark'}`;
      button.setAttribute('role', 'gridcell');
      const controlDescription = control
        ? `, white control: ${squareControl?.white ?? 0}, black control: ${squareControl?.black ?? 0}`
        : '';
      button.setAttribute('aria-label', `${square}${piece ? `, ${piece.color === 'w' ? 'white' : 'black'} ${piece.type}` : ''}${controlDescription}`);

      if (control) {
        button.title = `White: ${squareControl?.white ?? 0}, Black: ${squareControl?.black ?? 0}`;
      }
      if (squareControl) {
        const side = squareControl.white && squareControl.black ? 'contested'
          : squareControl.white ? 'white' : 'black';
        button.classList.add(`space-${side}`);
        button.style.setProperty('--space-color', getControlColor(squareControl));
      }
      if (square === selectedSquare) {
        button.classList.add('selected');
      }
      if (move) {
        button.classList.add(move.captured ? 'capture-target' : 'move-target');
      }
      const tactic = selectedTactic === null ? undefined : tactics[selectedTactic];
      if (tactic?.attacker === square) {
        button.classList.add('tactic-attacker');
      } else if (tactic && (tactic.kind === 'fork'
        ? tactic.targets.includes(square)
        : tactic.front === square || tactic.rear === square)) {
        button.classList.add('tactic-target');
      }

      if (piece) {
        const pieceElement = document.createElement('span');
        pieceElement.className = `piece ${piece.color === 'w' ? 'white-piece' : 'black-piece'}`;
        pieceElement.textContent = pieceSymbols[piece.color][piece.type];
        pieceElement.setAttribute('aria-hidden', 'true');
        button.append(pieceElement);
      }

      button.addEventListener('click', () => handleSquareClick(square));
      boardElement.append(button);
    });
  });
}

function handleSquareClick(square: Square): void {
  const piece = game.get(square);

  if (selectedSquare) {
    const move = legalMoves.find((candidate) => candidate.to === square);
    if (move) {
      makeMove(selectedSquare, square);
      return;
    }
  }

  if (piece?.color === game.turn()) {
    selectedSquare = square;
    legalMoves = game.moves({ square, verbose: true });
  } else {
    selectedSquare = null;
    legalMoves = [];
  }

  renderBoard();
}

function makeMove(from: Square, to: Square): void {
  const move = game.move({ from, to, promotion: 'q' });
  selectedSquare = null;
  legalMoves = [];
  lastMoveElement.textContent = `${move.color === 'w' ? 'White' : 'Black'} moved ${move.san}`;
  updateStatus();
  updateTactics();
  renderBoard();
}

const pieceNames: Record<PieceSymbol, string> = {
  p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king',
};

function describePiece(square: Square): string {
  const piece = game.get(square);
  if (!piece) throw new Error(`No piece found on ${square}.`);
  return `${piece.color === 'w' ? 'white' : 'black'} ${pieceNames[piece.type]} on ${square}`;
}

function describeTactic(tactic: Tactic): string {
  const attacker = describePiece(tactic.attacker);
  if (tactic.kind === 'fork') {
    return `Fork: ${attacker} attacks ${tactic.targets.map(describePiece).join(' and ')}.`;
  }
  if (tactic.kind === 'pin') {
    return `Pin: ${attacker} pins ${describePiece(tactic.front)} to ${describePiece(tactic.rear)}.`;
  }
  return `Skewer: ${attacker} attacks ${describePiece(tactic.front)} in front of ${describePiece(tactic.rear)}.`;
}

function updateTactics(): void {
  tactics = findTactics(game);
  selectedTactic = tactics.length ? 0 : null;
  tacticsSummary.textContent = tactics.length
    ? `${tactics.length} potential ${tactics.length === 1 ? 'pattern' : 'patterns'} found`
    : 'No tactical patterns found.';
  tacticsList.replaceChildren();

  tactics.forEach((tactic, index) => {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'tactic-button';
    button.textContent = describeTactic(tactic);
    button.setAttribute('aria-pressed', String(index === selectedTactic));
    button.addEventListener('click', () => {
      selectedTactic = selectedTactic === index ? null : index;
      tacticsList.querySelectorAll('button').forEach((entry, entryIndex) => {
        entry.setAttribute('aria-pressed', String(entryIndex === selectedTactic));
      });
      renderBoard();
    });
    item.append(button);
    tacticsList.append(item);
  });
}

function updateStatus(): void {
  if (game.isCheckmate()) {
    const winner = game.turn() === 'w' ? 'Black' : 'White';
    statusElement.textContent = `${winner} wins by checkmate`;
    return;
  }

  if (game.isDraw()) {
    statusElement.textContent = 'Draw';
    return;
  }

  const turn = game.turn() === 'w' ? 'White' : 'Black';
  statusElement.textContent = `${turn} to move${game.inCheck() ? ' — in check' : ''}`;
}

function resetGame(): void {
  game.reset();
  selectedSquare = null;
  legalMoves = [];
  lastMoveElement.textContent = 'No moves yet';
  updateStatus();
  updateTactics();
  renderBoard();
}

resetButton.addEventListener('click', resetGame);
spaceToggle.addEventListener('click', () => {
  showSpace = !showSpace;
  spaceToggle.setAttribute('aria-pressed', String(showSpace));
  spaceLegend.hidden = !showSpace;
  renderBoard();
});
updateStatus();
updateTactics();
renderBoard();
