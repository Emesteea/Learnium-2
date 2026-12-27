import { Chess, DEFAULT_POSITION } from 'chess.js';
import { parseLine, validateFen } from './pgn.js';

const PIECES = {
  w: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' },
  b: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' },
};
const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

export function analysisMoves(savedMoves, selectedMoveIndex, scratchMoves, scratchCursor) {
  return [
    ...savedMoves.slice(0, selectedMoveIndex),
    ...scratchMoves.slice(0, scratchCursor),
  ];
}

export function buildAnalysisPgn({ startFen = DEFAULT_POSITION, moves = [], commentsByMove = new Map() }) {
  const start = validateFen(startFen);
  if (!start.ok) throw new Error(`FEN is invalid: ${start.error}`);
  const game = new Chess(start.fen);
  const parts = [];
  if (start.fen !== DEFAULT_POSITION) {
    parts.push(`[SetUp "1"]`, `[FEN "${start.fen}"]`, '');
  }
  moves.forEach((move, index) => {
    const played = game.move({
      from: move.from,
      to: move.to,
      promotion: move.promotion || undefined,
    });
    if (!played) throw new Error('The analysis line contains an illegal move.');
    if (played.color === 'w') parts.push(`${Math.floor(index / 2) + 1}.`);
    else if (index === 0) parts.push(`${Math.floor(index / 2) + 1}...`);
    parts.push(played.san);
    const comments = commentsByMove.get(index) || [];
    comments.forEach((text) => {
      const clean = String(text || '').replace(/[{}]/g, '').trim();
      if (clean) parts.push(`{${clean}}`);
    });
  });
  parts.push('*');
  const pgn = parts.join(' ');
  const replay = parseLine(pgn, start.fen);
  if (replay.length !== moves.length) throw new Error('The exported PGN could not be validated.');
  return { pgn, fen: game.fen() };
}

export function validateExportFen(fen) {
  const result = validateFen(fen);
  if (!result.ok) throw new Error(result.error || 'FEN is invalid.');
  return result.fen;
}

function squareCenter(square, orientation, size) {
  const file = FILES.indexOf(square[0]);
  const rank = Number(square[1]) - 1;
  const x = orientation === 'white' ? file : 7 - file;
  const y = orientation === 'white' ? 7 - rank : rank;
  return { x: (x + 0.5) * size, y: (y + 0.5) * size };
}

export function drawBoardPng(game, { orientation = 'white', marks = [], size = 64 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = size * 8;
  canvas.height = size * 8;
  const ctx = canvas.getContext('2d');
  const board = game.board();
  for (let rank = 0; rank < 8; rank += 1) {
    for (let file = 0; file < 8; file += 1) {
      const dark = (file + rank) % 2 === 1;
      ctx.fillStyle = dark ? '#6b8b68' : '#f0f4e8';
      ctx.fillRect(file * size, rank * size, size, size);
    }
  }
  for (const mark of marks) {
    if (mark.type === 'highlight') {
      const pos = squareCenter(mark.square, orientation, size);
      ctx.fillStyle = 'rgba(211, 168, 45, 0.28)';
      ctx.fillRect(pos.x - size / 2, pos.y - size / 2, size, size);
    }
  }
  ctx.lineWidth = Math.max(2, size * 0.06);
  ctx.globalAlpha = 0.72;
  for (const mark of marks) {
    if (mark.type === 'arrow') {
      const from = squareCenter(mark.from, orientation, size);
      const to = squareCenter(mark.to, orientation, size);
      ctx.strokeStyle = mark.color === 'green' ? '#2e9d65' : mark.color === 'yellow' ? '#d3a82d' : '#d54848';
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
    } else if (mark.type === 'circle') {
      const pos = squareCenter(mark.square, orientation, size);
      ctx.strokeStyle = mark.color === 'green' ? '#2e9d65' : mark.color === 'yellow' ? '#d3a82d' : '#d54848';
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, size * 0.38, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `${Math.round(size * 0.72)}px serif`;
  const orderedRanks = orientation === 'white' ? [8, 7, 6, 5, 4, 3, 2, 1] : [1, 2, 3, 4, 5, 6, 7, 8];
  const orderedFiles = orientation === 'white' ? FILES : [...FILES].reverse();
  orderedRanks.forEach((rank, row) => {
    orderedFiles.forEach((file, col) => {
      const piece = board[8 - rank]?.[FILES.indexOf(file)];
      if (!piece) return;
      ctx.fillStyle = piece.color === 'w' ? '#f8fafc' : '#1f2933';
      ctx.strokeStyle = piece.color === 'w' ? '#334155' : '#0f172a';
      ctx.lineWidth = 1;
      const glyph = PIECES[piece.color][piece.type];
      ctx.strokeText(glyph, col * size + size / 2, row * size + size / 2 + 1);
      ctx.fillText(glyph, col * size + size / 2, row * size + size / 2 + 1);
    });
  });
  return canvas.toDataURL('image/png');
}

export function downloadTextFile(filename, text, type = 'text/plain') {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function downloadDataUrl(filename, dataUrl) {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  link.click();
}
