import { TYPES } from './data.js';
import { createSyllabusCommunity } from '../../core/syllabus/data/community.js';
import { isPracticeType } from '../../core/syllabus/utils/index.js';
import { parseLine, positionForPgn, validateFen } from './pgn.js';
import { DEFAULT_POSITION } from 'chess.js';
import { invalid, isObject, list, pick, text } from '../../core/community/content.js';

const square = (value) => {
  if (typeof value !== 'string' || !/^[a-h][1-8]$/.test(value)) invalid('This challenge contains an invalid chessboard mark.');
  return value;
};

const sharedCommunity = createSyllabusCommunity('chess');

export const chessCommunity = {
  types: TYPES,
  attachments: true,
  options: [
    {
      id: 'annotations',
      label: 'Include chess analysis comments and board marks',
      description: 'Your analysis comments and board marks are private unless you include them.',
    },
  ],
  entry(entry, context = {}) {
    if (!TYPES.some((type) => type.id === entry.type)) invalid(`This challenge contains an unsupported chess content type: ${entry.type}.`);
    if (isPracticeType(entry.type)) return sharedCommunity.entry(entry, context);
    const source = { ...entry };
    if (typeof source.tags === 'string') source.tags = source.tags.split(/[;,]/).map((tag) => tag.trim()).filter(Boolean);
    const result = pick(source, {
      description: 'string', content: 'rich', fen: 'string', solutionPgn: 'string',
      solveSide: 'string', theme: 'string', difficulty: 'string', tags: 'strings',
      hints: (value) => Array.isArray(value) ? value.map((hint) => text(hint, 'hint')).join('\n') : text(value, 'hint'),
      source: 'string', moveCount: 'number', pgn: 'string', trainSide: 'string',
      notes: 'string', caption: 'string', startFen: 'string', whiteName: 'string',
      blackName: 'string', event: 'string', date: 'string', result: 'string',
      showPlayerNames: 'boolean',
      fileName: 'string', mimeType: 'string', fileSize: 'number',
    });
    if (entry.assetId) {
      const assetId = context.assets?.get(entry.assetId);
      if (!assetId) invalid(`The file for “${entry.title || 'Reference'}” is missing.`);
      result.assetId = assetId;
    } else if (entry.type === 'material') {
      invalid(`The file for “${entry.title || 'Reference'}” is missing.`);
    }
    for (const key of ['solveSide', 'trainSide']) {
      if (result[key] && !['white', 'black'].includes(result[key])) invalid(`“${entry.title}” has an invalid chess side.`);
    }
    try {
      for (const key of ['fen', 'startFen']) {
        if (result[key] && !validateFen(result[key]).ok) throw new Error('Invalid starting position.');
      }
      if (entry.type === 'puzzle') {
        if (!result.fen) throw new Error('Missing starting position.');
        parseLine(result.solutionPgn || '', result.fen);
      } else if (entry.type === 'line') {
        parseLine(result.pgn || '', DEFAULT_POSITION);
      } else if (entry.type === 'game') {
        if (result.pgn) parseLine(result.pgn, result.startFen || positionForPgn(result.pgn));
      } else if (entry.type === 'diagram' && !result.fen) {
        throw new Error('Missing position.');
      }
    } catch (error) {
      invalid(`“${entry.title || 'Chess entry'}” contains invalid chess content. ${error.message}`);
    }
    return result;
  },
  annotations(rows, context) {
    if (context.exporting && !context.options.annotations) {
      // Keep deletions of comments embedded in the original PGN, so removed comments stay removed.
      rows = rows.filter((row) => row.source === 'pgn' && row.deleted);
    }
    const result = [];
    for (const row of rows) {
      if (!isObject(row)) invalid();
      if (!context.entries.has(row.entryId)) {
        if (context.exporting) continue;
        invalid('This challenge contains a chess annotation without linked content.');
      }
      if (!['comment', 'marks'].includes(row.kind)) {
        if (context.exporting) continue;
        invalid('This challenge contains an unsupported chess annotation.');
      }
      const cleaned = pick(row, {
        kind: 'string', moveIndex: 'number', positionFen: 'string', text: 'string',
        source: 'string', pgnIndex: 'number', deleted: 'boolean',
      });
      if (row.kind === 'marks') {
        cleaned.marks = list(row.marks || [], 'board marks').map((mark) => {
          if (!isObject(mark)) invalid();
          const color = ['green', 'yellow', 'red'].includes(mark.color) ? mark.color : 'red';
          if (mark.type === 'arrow') return { type: 'arrow', from: square(mark.from), to: square(mark.to), color };
          if (mark.type === 'circle') return { type: 'circle', square: square(mark.square), color };
          return invalid('This challenge contains an invalid chessboard mark.');
        });
      }
      result.push({ ...cleaned, entryId: context.entries.get(row.entryId) });
    }
    return result;
  },
};
