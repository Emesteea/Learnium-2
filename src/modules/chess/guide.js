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
    rules: '"fen" is the starting position. "solutionPgn" holds the solution moves, including any replies by the opponent. Add comments on moves when necessary, in curly braces after the move. "solveSide" must match the side to move in "fen".',
    example: {
      title: 'Back-rank mate',
      fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',
      solutionPgn: '1. Rd8# {The rook mates because the king is trapped by its own pawns.}',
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
    rules: '"pgn" must start from the standard starting position. Add comments on moves when necessary, in curly braces after the move. "trainSide" is "white" or "black".',
    example: {
      title: 'Italian Game',
      pgn: '1. e4 {White takes the centre.} e5 2. Nf3 {The knight attacks e5 and prepares to castle.} Nc6 3. Bc4 {The bishop aims at f7.} Bc5',
      trainSide: 'white',
      tags: ['opening'],
      notes: 'Develop quickly, control the centre, and castle early.',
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
    rules: '"pgn" holds the game. Put each PGN header on its own line. Add comments on moves when necessary, in curly braces after the move. "trainSide" is "white" or "black".',
    example: {
      title: 'The Opera Game',
      pgn: '[Event "Paris"]\n[Date "1858.??.??"]\n[White "Paul Morphy"]\n[Black "Duke Karl / Count Isouard"]\n[Result "1-0"]\n\n1. e4 {White opens with the king pawn and takes the centre.} e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O {White castles and brings the rook to the centre.} Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0',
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
    'Add Lessons and Notes for reminders and study. A Note is one quick page. A Lesson can have several pages, headings, heading numbering, page numbering, and a table of contents. Page titles show numbering, and headings show their numbers when heading numbering is on. Write with the edit mode options bar, then use the reading mode options bar to highlight, comment, copy, and save or discard.',
  ],
  tips: [
    'Check that the side to solve in a puzzle matches the side to move in its FEN.',
    'Lines always begin from the standard starting position.',
  ],
  exampleTitle: 'Chess fundamentals',
  exampleCategory: 'Chess',
  sources: 'established chess databases, recognised opening references, and material from titled players and chess federations',
  promptNotes: [
    'Every FEN must be a legal position and every move must be legal in standard algebraic notation. Prefer well-known positions and games you are confident about.',
    'Add comments on moves when necessary. Put each comment in curly braces immediately after the move, as shown in the example data. Comment only when the comment explains an idea, a plan, or a mistake.',
  ],
  studyFlow: 'a lesson on one idea, a diagram that shows it, an annotated line or game to follow, puzzles on the same idea, then a short review.',
  exampleFlow: [
    'lesson', 'line', 'quiz', 'exercise', 'game',
    { type: 'lesson', title: 'The back rank', content: '<h2>When the king has no escape</h2><p>The Opera Game ended with a rook mate on the back rank. A king behind three unmoved pawns can be trapped when a rook or queen reaches that rank.</p><h3>Example</h3><p>Moving one pawn in front of the king, such as h2 to h3, gives it an escape square.</p>' },
    'note', 'puzzle',
    { type: 'lesson', title: 'Kings in the endgame', content: '<h2>The opposition</h2><p>Once most pieces are gone, the king becomes an active piece. When the kings face each other with one square between them, the side that has to move must usually give way.</p>' },
    'diagram', 'flashcards',
  ],
  examples: {
    lesson: { title: 'Opening principles', content: '<h2>Opening principles</h2><p>The opening is the first phase of the game. Bring your pieces into play, fight for the centre, and keep the king safe.</p><h3>Key points</h3><ul><li>Control the centre with pawns and pieces.</li><li>Develop knights and bishops before moving the same piece twice.</li><li>Castle early so the king leaves the centre.</li></ul><h3>Example</h3><p>After 1. e4 e5 2. Nf3, White has taken the centre and developed a knight. The next useful steps are to develop the other minor pieces and castle.</p>' },
    note: { title: 'Before every move', content: '<p>Before you move, check for checks, captures, and threats. Ask what the opponent threatens, then choose a move that answers it or improves your position.</p>' },
    quiz: {
      title: 'Opening principles quiz',
      instructions: 'Answer from the opening lesson. Read each explanation after you answer.',
      questions: [
        { kind: 'mcq', prompt: 'Which piece is usually developed early?', options: ['Knight', 'Queen', 'Rook'], answer: 'Knight', explanation: 'Knights develop quickly and influence the centre. The queen and rooks usually wait until the minor pieces are out.' },
        { kind: 'truefalse', prompt: 'Castling helps keep the king safe.', answer: 'true', explanation: 'Castling moves the king away from the centre and often brings a rook toward the centre.' },
        { kind: 'typed', prompt: 'What is the move that moves the king and rook together called?', answer: 'castling', accepted: ['castle'], caseSensitive: false, explanation: 'Castling moves both pieces in one turn.' },
      ],
    },
    flashcards: { title: 'Tactics terms', cards: [
      { prompt: 'Fork', answer: 'One piece attacking two or more pieces at once.', explanation: 'Knights are well suited to forks.' },
      { prompt: 'Why castle early?', answer: 'To move the king away from the centre and bring a rook into play.', explanation: 'An uncastled king is easier to attack once the centre opens.' },
    ] },
    exercise: { title: 'Explain your opening', instructions: 'Explain the main ideas of the Italian Game and name one typical plan for White.', referenceAnswer: 'White develops the knight and bishop quickly, controls the centre, aims the bishop at f7, and castles early.', criteria: ['Mentions development', 'Mentions the centre', 'Mentions castling or king safety'], responseEnabled: true },
  },
  tools: specialisedGuides(CHESS_SPECIALISED_TYPES, tools),
};
