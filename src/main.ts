import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js';
import { getControlBreakdown, getControlChanges, getControlColor, getMoveControlPreview, getSquareAttackers, getSquareControl, type ControlBreakdown, type SquareAttackers, type SquareControl, type SquareControlChange } from './space';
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
const pieceStyleSelect = getRequiredElement<HTMLSelectElement>('#piece-style');
const spaceLegend = getRequiredElement<HTMLDivElement>('#space-legend');
const spacePreviewLabel = getRequiredElement<HTMLParagraphElement>('#space-preview-label');
const spacePreviewHint = getRequiredElement<HTMLParagraphElement>('#space-preview-hint');
const spaceEitherSummary = getRequiredElement<HTMLTableRowElement>('#space-either-summary');
const spaceWhiteSummary = getRequiredElement<HTMLTableRowElement>('#space-white-summary');
const spaceBlackSummary = getRequiredElement<HTMLTableRowElement>('#space-black-summary');
const inspectToggle = getRequiredElement<HTMLButtonElement>('#inspect-toggle');
const inspectorSummary = getRequiredElement<HTMLParagraphElement>('#inspector-summary');
const inspectorResults = getRequiredElement<HTMLDivElement>('#inspector-results');
const inspectorWhite = getRequiredElement<HTMLParagraphElement>('#inspector-white');
const inspectorBlack = getRequiredElement<HTMLParagraphElement>('#inspector-black');
const tacticsSummary = getRequiredElement<HTMLParagraphElement>('#tactics-summary');
const tacticsList = getRequiredElement<HTMLUListElement>('#tactics-list');

const game = new Chess();
let selectedSquare: Square | null = null;
let legalMoves: Move[] = [];
let tactics: Tactic[] = [];
let selectedTactic: number | null = null;
let showSpace = false;
let inspectOnly = false;
let inspectedSquare: Square | null = null;
let previewSquare: Square | null = null;
let previewChanges: ReadonlyMap<Square, SquareControlChange> | null = null;
const pieceStyles = new Set(['cburnett', 'symbols', 'chessnut', 'fantasy', 'rhosgfx']);
let pieceStyle = 'cburnett';
try {
  const savedStyle = localStorage.getItem('chess-piece-style');
  if (savedStyle && pieceStyles.has(savedStyle)) pieceStyle = savedStyle;
} catch {
  // Storage may be unavailable in private or restricted browsing.
}
pieceStyleSelect.value = pieceStyle;
let drag: {
  pointerId: number;
  from: Square;
  startX: number;
  startY: number;
  ghost: HTMLElement | null;
} | null = null;

const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
const pieceSymbols: Record<Color, Record<PieceSymbol, string>> = {
  w: { p: '♙', n: '♘', b: '♗', r: '♖', q: '♕', k: '♔' },
  b: { p: '♟', n: '♞', b: '♝', r: '♜', q: '♛', k: '♚' },
};

function updateSpaceSummary(control: ReadonlyMap<Square, SquareControl> | null = null): void {
  const preview = selectedSquare && previewSquare
    ? { from: selectedSquare, to: previewSquare }
    : null;
  spaceLegend.hidden = !showSpace && !preview;
  spacePreviewLabel.hidden = !preview;
  spacePreviewHint.hidden = !preview;
  previewChanges = null;
  if (!showSpace && !preview) return;

  if (preview) spacePreviewLabel.textContent = `Preview ${preview.from} → ${preview.to}`;
  const currentControl = control ?? getSquareControl(game);
  const current = getControlBreakdown(game, currentControl);
  const future = preview ? getMoveControlPreview(game, preview.from, preview.to) : null;
  if (future) previewChanges = getControlChanges(currentControl, future.control);
  const fields = ['total', 'empty', 'pawns', 'pieces'] as const;
  const updateRow = (row: HTMLTableRowElement, counts: ControlBreakdown, next?: ControlBreakdown) => {
    fields.forEach((field, index) => {
      const value = counts[field];
      const delta = next ? next[field] - value : null;
      const signature = `${value}:${delta ?? ''}`;
      const cell = row.cells[index + 1];
      if (cell.dataset.summary === signature) return;
      cell.dataset.summary = signature;
      cell.textContent = String(value);
      if (delta !== null) {
        const change = document.createElement('span');
        change.className = `space-delta ${delta > 0 ? 'increase' : delta < 0 ? 'decrease' : 'unchanged'}`;
        change.textContent = delta >= 0 ? `+${delta}` : String(delta);
        change.setAttribute('aria-label', `change ${delta >= 0 ? 'plus' : 'minus'} ${Math.abs(delta)}`);
        cell.append(change);
      }
    });
  };
  updateRow(spaceEitherSummary, current.either, future?.breakdown.either);
  updateRow(spaceWhiteSummary, current.white, future?.breakdown.white);
  updateRow(spaceBlackSummary, current.black, future?.breakdown.black);
}

function updatePreviewHighlights(): void {
  boardElement.querySelectorAll<HTMLButtonElement>('.square').forEach((button) => {
    button.querySelector('.space-preview-outline')?.remove();
    button.querySelector('.space-preview-badges')?.remove();
    const change = previewChanges?.get(button.dataset.square as Square);
    const baseLabel = button.dataset.baseLabel ?? '';
    const baseTitle = button.dataset.baseTitle ?? '';

    if (!change) {
      button.setAttribute('aria-label', baseLabel);
      if (baseTitle) button.title = baseTitle;
      else button.removeAttribute('title');
      return;
    }

    const gains = change.white > 0 || change.black > 0;
    const losses = change.white < 0 || change.black < 0;
    const outline = document.createElement('span');
    outline.className = `space-preview-outline ${gains && losses ? 'mixed' : gains ? 'increase' : 'decrease'}`;
    outline.setAttribute('aria-hidden', 'true');
    button.append(outline);

    const badges = document.createElement('span');
    badges.className = 'space-preview-badges';
    badges.setAttribute('aria-hidden', 'true');
    const descriptions: string[] = [];
    for (const color of ['white', 'black'] as const) {
      const delta = change[color];
      if (!delta) continue;
      const value = delta > 0 ? `+${delta}` : String(delta);
      const badge = document.createElement('span');
      badge.className = `space-preview-badge ${color}`;
      badge.textContent = value;
      badges.append(badge);
      descriptions.push(`${color === 'white' ? 'White' : 'Black'} ${value}`);
    }
    button.append(badges);
    const description = `preview change: ${descriptions.join(', ')}`;
    button.setAttribute('aria-label', `${baseLabel}, ${description}`);
    button.title = baseTitle ? `${baseTitle}; ${description}` : description;
  });
}

function setPreview(square: Square | null): void {
  if (square && (!selectedSquare || !legalMoves.some((move) => move.to === square))) return;
  if (previewSquare === square) return;
  previewSquare = square;
  updateSpaceSummary();
  updatePreviewHighlights();
}

function renderBoard(): void {
  const focusedSquare = document.activeElement instanceof HTMLButtonElement
    && boardElement.contains(document.activeElement)
    ? document.activeElement.dataset.square
    : undefined;
  boardElement.classList.toggle('space-view', showSpace);
  boardElement.innerHTML = '';
  const board = game.board();
  const control = showSpace ? getSquareControl(game) : null;
  updateSpaceSummary(control);
  const attackers = inspectedSquare ? getSquareAttackers(game, inspectedSquare) : null;
  updateInspector(attackers);

  board.forEach((rank, rankIndex) => {
    rank.forEach((piece, fileIndex) => {
      const square = `${files[fileIndex]}${8 - rankIndex}` as Square;
      const button = document.createElement('button');
      const isLight = (rankIndex + fileIndex) % 2 === 0;
      const move = legalMoves.find((candidate) => candidate.to === square);
      const squareControl = control?.get(square);
      const isWhiteAttacker = attackers?.white.includes(square) ?? false;
      const isBlackAttacker = attackers?.black.includes(square) ?? false;

      button.type = 'button';
      button.dataset.square = square;
      button.className = `square ${isLight ? 'light' : 'dark'}`;
      button.setAttribute('role', 'gridcell');
      const controlDescription = control
        ? `, white control: ${squareControl?.white ?? 0}, black control: ${squareControl?.black ?? 0}`
        : '';
      const inspectionDescription = square === inspectedSquare ? ', inspected square'
        : isWhiteAttacker || isBlackAttacker ? `, attacks ${inspectedSquare}` : '';
      button.dataset.baseLabel = `${square}${piece ? `, ${piece.color === 'w' ? 'white' : 'black'} ${piece.type}` : ''}${controlDescription}${inspectionDescription}`;
      button.setAttribute('aria-label', button.dataset.baseLabel);

      if (square === inspectedSquare) button.classList.add('inspected');
      if (isWhiteAttacker) button.classList.add('inspector-white-attacker');
      if (isBlackAttacker) button.classList.add('inspector-black-attacker');
      if (control) {
        button.title = `White: ${squareControl?.white ?? 0}, Black: ${squareControl?.black ?? 0}`;
      }
      button.dataset.baseTitle = button.title;
      if (squareControl) {
        const side = squareControl.white && squareControl.black ? 'contested'
          : squareControl.white ? 'white' : 'black';
        button.classList.add(`space-${side}`);
        button.style.setProperty('--space-color', getControlColor(squareControl));
      }
      if (square === selectedSquare) {
        button.classList.add('selected');
      }
      if (!inspectOnly && piece?.color === game.turn()) {
        button.classList.add('draggable');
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
        const pieceElement = pieceStyle === 'symbols' ? document.createElement('span') : document.createElement('img');
        pieceElement.className = `piece ${piece.color === 'w' ? 'white-piece' : 'black-piece'}`;
        if (pieceElement instanceof HTMLImageElement) {
          pieceElement.classList.add('piece-image');
          pieceElement.src = `${import.meta.env.BASE_URL}pieces/${pieceStyle}/${piece.color}${piece.type.toUpperCase()}.svg`;
          pieceElement.alt = '';
          pieceElement.draggable = false;
        } else {
          pieceElement.textContent = pieceSymbols[piece.color][piece.type];
        }
        pieceElement.setAttribute('aria-hidden', 'true');
        button.append(pieceElement);
      }

      if (move) {
        button.addEventListener('mouseenter', () => setPreview(square));
        button.addEventListener('focus', () => setPreview(square));
        button.addEventListener('mouseleave', () => {
          if (previewSquare === square && document.activeElement !== button) setPreview(null);
        });
        button.addEventListener('blur', () => {
          if (previewSquare === square && !button.matches(':hover')) setPreview(null);
        });
      }
      button.addEventListener('click', () => handleSquareClick(square));
      boardElement.append(button);
    });
  });

  updatePreviewHighlights();
  if (focusedSquare) {
    boardElement.querySelector<HTMLButtonElement>(`[data-square="${focusedSquare}"]`)?.focus({ preventScroll: true });
  }
}

function handleSquareClick(square: Square): void {
  clearDrag();
  previewSquare = null;
  inspectedSquare = square;
  if (inspectOnly) {
    renderBoard();
    return;
  }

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

function squareAtPoint(x: number, y: number): Square | null {
  const square = document.elementFromPoint(x, y)?.closest<HTMLButtonElement>('.square');
  return square && boardElement.contains(square) ? square.dataset.square as Square : null;
}

function clearDrag(): void {
  if (!drag) return;
  const wasDragging = !!drag.ghost;
  drag.ghost?.remove();
  boardElement.querySelector('.drag-source')?.classList.remove('drag-source');
  if (boardElement.hasPointerCapture(drag.pointerId)) boardElement.releasePointerCapture(drag.pointerId);
  drag = null;
  if (wasDragging) setPreview(null);
}

boardElement.addEventListener('pointerdown', (event) => {
  if (drag || inspectOnly || !event.isPrimary || event.button !== 0) return;
  const square = (event.target as Element).closest<HTMLButtonElement>('.square');
  const from = square?.dataset.square as Square | undefined;
  if (!from || game.get(from)?.color !== game.turn()) return;
  drag = { pointerId: event.pointerId, from, startX: event.clientX, startY: event.clientY, ghost: null };
});

window.addEventListener('pointermove', (event) => {
  if (!drag || event.pointerId !== drag.pointerId) return;
  if (!drag.ghost) {
    if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 6) return;
    boardElement.setPointerCapture(event.pointerId);
    selectedSquare = drag.from;
    legalMoves = game.moves({ square: drag.from, verbose: true });
    inspectedSquare = drag.from;
    previewSquare = null;
    renderBoard();

    const source = boardElement.querySelector<HTMLButtonElement>(`[data-square="${drag.from}"]`)!;
    const piece = source.querySelector<HTMLElement>('.piece')!;
    const ghost = piece.cloneNode(true) as HTMLElement;
    ghost.classList.add('drag-piece');
    ghost.style.fontSize = getComputedStyle(piece).fontSize;
    if (piece instanceof HTMLImageElement) {
      const bounds = piece.getBoundingClientRect();
      ghost.style.width = `${bounds.width}px`;
      ghost.style.height = `${bounds.height}px`;
    }
    document.body.append(ghost);
    source.classList.add('drag-source');
    drag.ghost = ghost;
  }

  drag.ghost.style.left = `${event.clientX}px`;
  drag.ghost.style.top = `${event.clientY}px`;
  const target = squareAtPoint(event.clientX, event.clientY);
  setPreview(target && legalMoves.some((move) => move.to === target) ? target : null);
});

window.addEventListener('pointerup', (event) => {
  if (!drag || event.pointerId !== drag.pointerId) return;
  const wasDragging = !!drag.ghost;
  const target = wasDragging ? squareAtPoint(event.clientX, event.clientY) : null;
  const canMove = target && selectedSquare === drag.from && legalMoves.some((move) => move.to === target);
  clearDrag();
  if (canMove) handleSquareClick(target);
});

window.addEventListener('pointercancel', (event) => {
  if (!drag || event.pointerId !== drag.pointerId) return;
  clearDrag();
});

window.addEventListener('blur', clearDrag);
boardElement.addEventListener('dragstart', (event) => event.preventDefault());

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

function updateInspector(attackers: SquareAttackers | null): void {
  const summary = inspectedSquare ? `Square ${inspectedSquare}` : 'Click a square to inspect it.';
  if (inspectorSummary.textContent !== summary) inspectorSummary.textContent = summary;
  inspectorResults.hidden = !attackers;
  if (!attackers) return;

  const describeAttackers = (color: string, squares: Square[]) =>
    `${color} (${squares.length}): ${squares.length ? squares.map(describePiece).join(', ') : 'none'}`;
  const white = describeAttackers('White', attackers.white);
  const black = describeAttackers('Black', attackers.black);
  if (inspectorWhite.textContent !== white) inspectorWhite.textContent = white;
  if (inspectorBlack.textContent !== black) inspectorBlack.textContent = black;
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
      clearDrag();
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
  clearDrag();
  game.reset();
  previewSquare = null;
  selectedSquare = null;
  inspectedSquare = null;
  legalMoves = [];
  lastMoveElement.textContent = 'No moves yet';
  updateStatus();
  updateTactics();
  renderBoard();
}

resetButton.addEventListener('click', resetGame);
inspectToggle.addEventListener('click', () => {
  clearDrag();
  previewSquare = null;
  inspectOnly = !inspectOnly;
  inspectToggle.setAttribute('aria-pressed', String(inspectOnly));
  if (inspectOnly) {
    selectedSquare = null;
    legalMoves = [];
  }
  renderBoard();
});
spaceToggle.addEventListener('click', () => {
  clearDrag();
  showSpace = !showSpace;
  spaceToggle.setAttribute('aria-pressed', String(showSpace));
  renderBoard();
});
pieceStyleSelect.addEventListener('change', () => {
  if (!pieceStyles.has(pieceStyleSelect.value)) return;
  clearDrag();
  pieceStyle = pieceStyleSelect.value;
  try {
    localStorage.setItem('chess-piece-style', pieceStyle);
  } catch {
    // The style still applies for this session if storage is unavailable.
  }
  renderBoard();
});
updateStatus();
updateTactics();
renderBoard();
