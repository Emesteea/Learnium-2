import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { soundKindForMove, setChessSoundPrefs, chessSoundPrefs } from '../src/modules/chess/sounds.js';
import {
  commentType,
  sortComments,
  groupCommentsByType,
  annotationsForChallenge,
} from '../src/modules/chess/annotations.js';
import { analysisMoves, buildAnalysisPgn, validateExportFen } from '../src/modules/chess/analysis-export.js';

test('classifies chess move sounds', () => {
  const game = new Chess();
  const e4 = game.move('e4');
  assert.equal(soundKindForMove(e4, game), 'move');
  game.move('d5');
  const capture = game.move('exd5');
  assert.equal(soundKindForMove(capture, game), 'capture');
  const castleGame = new Chess('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  const castle = castleGame.move('O-O');
  assert.equal(soundKindForMove(castle, castleGame), 'castle');
  const checkGame = new Chess();
  checkGame.move('e4');
  checkGame.move('f6');
  checkGame.move('d4');
  checkGame.move('g5');
  const mate = checkGame.move('Qh5');
  assert.equal(soundKindForMove(mate, checkGame), 'check');
});

test('keeps existing sound preference defaults and clamps volume', () => {
  setChessSoundPrefs({ enabled: false, volume: 4 });
  assert.deepEqual(chessSoundPrefs(), { enabled: false, volume: 1 });
  setChessSoundPrefs({ enabled: true, volume: 0.2 });
});

test('reads old comments without converting them and groups new types', () => {
  assert.equal(commentType({ text: 'Old note' }), 'note');
  assert.equal(commentType({ annotationType: 'idea' }), 'idea');
  const grouped = groupCommentsByType([
    { id: '1', text: 'Ask', annotationType: 'question' },
    { id: '2', text: 'Legacy' },
  ]);
  assert.deepEqual(grouped.map((group) => group.id), ['note', 'question']);
  const sorted = sortComments([
    { id: 'b', createdAt: '2026-01-02T00:00:00.000Z' },
    { id: 'a', createdAt: '2026-01-01T00:00:00.000Z' },
  ], 'oldest');
  assert.equal(sorted[0].id, 'a');
  assert.equal(sortComments([{ id: 'later', order: 4 }, { id: 'earlier', order: 2 }], 'oldest')[0].id, 'earlier');
});

test('loads only the current challenge annotations', () => {
  const rows = annotationsForChallenge([
    { id: '1', challengeId: 'chess-a' },
    { id: '2', challengeId: 'chess-b' },
  ], 'chess-a');
  assert.deepEqual(rows.map((row) => row.id), ['1']);
});

test('exports a validated analysis line with comments', () => {
  const game = new Chess();
  const first = game.move('e4');
  const second = game.move('e5');
  const line = analysisMoves(
    [{ from: first.from, to: first.to, san: first.san }],
    1,
    [{ from: second.from, to: second.to, san: second.san }],
    1,
  );
  const exported = buildAnalysisPgn({
    moves: line,
    commentsByMove: new Map([[0, ['King pawn']]]),
  });
  assert.match(exported.pgn, /1\. e4 \{King pawn\} e5/);
  assert.equal(validateExportFen(exported.fen), exported.fen);
});

test('rejects an invalid export FEN', () => {
  assert.throws(() => validateExportFen('not-a-fen'));
});
