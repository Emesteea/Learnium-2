import { DEFAULT_POSITION } from 'chess.js';
import { bool, choice, fail, str, strings } from '../../core/module-guide/fields.js';
import { specialisedGuides } from '../../core/module-guide/template.js';
import { CHESS_SPECIALISED_TYPES } from './data.js';
import { parseHeaders, parseLine, positionForPgn, validateFen } from './pgn.js';

const SIDES = ['white', 'black'];

function position(entry) {
  const result = validateFen(str(entry, 'fen', { required: true }));
  if (!result.ok) fail(`"fen" is invalid: ${result.error}`);
  return result;
}

function tags(entry) {
  if (typeof entry.tags === 'string') return entry.tags.split(/[;,]/).map((tag) => tag.trim()).filter(Boolean);
  return strings(entry, 'tags');
}

const tools = {
  puzzle: {
    description: 'A position to solve by finding the right moves.',
    rules: '"fen" is the starting position. "solutionPgn" holds the solution moves, including any replies by the opponent. "solveSide" must match the side to move in "fen".',
    example: {
      title: 'Back-rank mate',
      fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',
      solutionPgn: '1. Rd8#',
      solveSide: 'white',
      theme: 'Back-rank mate',
      difficulty: 'Beginner',
      tags: ['checkmate'],
      hints: 'Look at the back rank.',
      source: '',
    },
    normalize(entry) {
      const { fen, turn } = position(entry);
      const solutionPgn = str(entry, 'solutionPgn', { required: true });
      const moves = parseLine(solutionPgn, fen);
      const solveSide = choice(entry, 'solveSide', SIDES, turn);
      if (solveSide !== turn) fail(`"solveSide" must be "${turn}" because that side moves in "fen".`);
      return {
        fen, solutionPgn, solveSide,
        theme: str(entry, 'theme'),
        difficulty: str(entry, 'difficulty'),
        tags: tags(entry),
        hints: Array.isArray(entry.hints) ? strings(entry, 'hints').join('\n') : str(entry, 'hints'),
        source: str(entry, 'source'),
        moveCount: moves.length,
      };
    },
  },
  line: {
    description: 'An opening or move sequence to learn and practise.',
    rules: '"pgn" must start from the standard starting position. "trainSide" is "white" or "black".',
    example: {
      title: 'Italian Game',
      pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5',
      trainSide: 'white',
      tags: ['opening'],
      notes: 'Develop quickly and control the centre.',
      source: '',
    },
    normalize(entry) {
      const pgn = str(entry, 'pgn', { required: true });
      return {
        pgn,
        trainSide: choice(entry, 'trainSide', SIDES, 'white'),
        tags: tags(entry),
        source: str(entry, 'source'),
        notes: str(entry, 'notes'),
        moveCount: parseLine(pgn, DEFAULT_POSITION).length,
      };
    },
  },
  diagram: {
    description: 'A board position with an explanation.',
    rules: '"fen" is the position and "caption" explains it.',
    example: {
      title: 'Opposition',
      fen: '8/8/4k3/8/4K3/4P3/8/8 b - - 0 1',
      caption: 'The kings face each other with one square between them.',
      tags: ['endgame'],
      source: '',
    },
    normalize(entry) {
      return { fen: position(entry).fen, caption: str(entry, 'caption'), tags: tags(entry), source: str(entry, 'source') };
    },
  },
  game: {
    description: 'A complete game to replay and analyse.',
    rules: '"pgn" holds the game. Put each PGN header on its own line. "trainSide" is "white" or "black".',
    example: {
      title: 'The Opera Game',
      pgn: '[Event "Paris"]\n[Date "1858.??.??"]\n[White "Paul Morphy"]\n[Black "Duke Karl / Count Isouard"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0',
      trainSide: 'white',
      showPlayerNames: true,
    },
    normalize(entry) {
      const pgn = str(entry, 'pgn', { required: true });
      const headers = parseHeaders(pgn);
      const startFen = positionForPgn(pgn);
      const valid = validateFen(startFen);
      if (!valid.ok) fail(`the PGN starting position is invalid: ${valid.error}`);
      return {
        pgn, startFen,
        whiteName: headers.White || str(entry, 'whiteName', { fallback: 'White' }),
        blackName: headers.Black || str(entry, 'blackName', { fallback: 'Black' }),
        event: headers.Event || str(entry, 'event'),
        date: headers.Date || str(entry, 'date'),
        result: headers.Result || str(entry, 'result'),
        trainSide: choice(entry, 'trainSide', SIDES, 'white'),
        showPlayerNames: bool(entry, 'showPlayerNames', true),
        moveCount: parseLine(pgn, startFen).length,
      };
    },
  },
};

export const chessGuide = {
  icon: '♞',
  summary: 'Train chess with puzzles, opening lines, board diagrams, and annotated games.',
  introduction: 'The Chess module turns a challenge into a chess training programme. You can organise puzzles, opening lines, positions, and games into a syllabus and work through them on an interactive board.',
  purpose: 'Use it to build an opening repertoire, practise tactics, study endgames, or review your own games over time.',
  steps: [
    'Create a challenge and choose Chess as its discipline.',
    'Use Add to create an Item for each topic, such as openings, tactics, or endgames.',
    'Open an Item and add a Puzzle, Line, Diagram, or Game. Enter positions in FEN and moves in PGN.',
    'Use Import to bring in existing chess material in bulk.',
    'Open an entry to solve, replay, or analyse it on the board, and mark it complete when you finish.',
  ],
  tips: [
    'Check that the side to solve in a puzzle matches the side to move in its FEN.',
    'Lines always begin from the standard starting position.',
  ],
  exampleTitle: 'Chess fundamentals',
  exampleCategory: 'Chess',
  promptNotes: [
    'Every FEN must be a legal position and every move must be legal in standard algebraic notation. Prefer well-known positions and games you are confident about.',
  ],
  examples: {
    lesson: { title: 'Opening principles', content: '<h2>Opening principles</h2><ul><li>Control the centre.</li><li>Develop your pieces.</li><li>Castle early.</li></ul>' },
    note: { title: 'Before every move', content: '<p>Check for checks, captures, and threats.</p>' },
    quiz: {
      title: 'Opening principles quiz',
      instructions: 'Choose the best answer.',
      questions: [
        { kind: 'mcq', prompt: 'Which piece is usually developed early?', options: ['Knight', 'Queen', 'Rook'], answer: 'Knight', explanation: 'Knights develop quickly and influence the centre.' },
        { kind: 'truefalse', prompt: 'Castling helps keep the king safe.', answer: 'true', explanation: 'Castling moves the king away from the centre.' },
        { kind: 'typed', prompt: 'What is the move that moves the king and rook together called?', answer: 'castling', accepted: ['castle'], caseSensitive: false, explanation: 'Castling moves both pieces in one turn.' },
      ],
    },
    flashcards: { title: 'Tactics terms', cards: [{ prompt: 'Fork', answer: 'One piece attacking two or more pieces at once.', explanation: 'Knights are well suited to forks.' }] },
    exercise: { title: 'Explain your opening', instructions: 'Explain the main ideas of the Italian Game.', referenceAnswer: 'White develops quickly and aims the bishop at f7.', criteria: ['Mentions development', 'Mentions the centre'], responseEnabled: true },
  },
  tools: specialisedGuides(CHESS_SPECIALISED_TYPES, tools),
};
