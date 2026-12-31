import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js';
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

const game = new Chess();
let selectedSquare: Square | null = null;
let legalMoves: Move[] = [];

const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
const pieceSymbols: Record<Color, Record<PieceSymbol, string>> = {
  w: { p: '♙', n: '♘', b: '♗', r: '♖', q: '♕', k: '♔' },
  b: { p: '♟', n: '♞', b: '♝', r: '♜', q: '♛', k: '♚' },
};

function renderBoard(): void {
  boardElement.innerHTML = '';
  const board = game.board();

  board.forEach((rank, rankIndex) => {
    rank.forEach((piece, fileIndex) => {
      const square = `${files[fileIndex]}${8 - rankIndex}` as Square;
      const button = document.createElement('button');
      const isLight = (rankIndex + fileIndex) % 2 === 0;
      const move = legalMoves.find((candidate) => candidate.to === square);

      button.type = 'button';
      button.className = `square ${isLight ? 'light' : 'dark'}`;
      button.setAttribute('role', 'gridcell');
      button.setAttribute('aria-label', `${square}${piece ? `, ${piece.color === 'w' ? 'white' : 'black'} ${piece.type}` : ''}`);

      if (square === selectedSquare) {
        button.classList.add('selected');
      }
      if (move) {
        button.classList.add(move.captured ? 'capture-target' : 'move-target');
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
  renderBoard();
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
  renderBoard();
}

resetButton.addEventListener('click', resetGame);
updateStatus();
renderBoard();
