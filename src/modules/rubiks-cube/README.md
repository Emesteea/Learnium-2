# Rubik's Cube

The Rubik's Cube module uses Learnium's shared interactive syllabus. The challenge root and every nested Item have **Add** and **Import** buttons. Common Tools are Item, Note, Lesson, and Reference. Notes and Lessons come from Core, including an edit mode options bar, a reading mode options bar for highlights, comments, copy, and save or discard, code blocks, and multi-page Lessons whose contents show page numbers and, when heading numbering is on, heading numbers. Specialised Tools are the cube tools below. Quiz & Practice Tools are Quiz, Flashcards, and Exercise.

This version implements the 3×3 cube. Saved cube content and practice records include a puzzle identifier, and puzzle-specific moves, scrambles, and rendering are kept in `puzzles/`.

| Tool             | Use                                                                                                                             |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Interactive Cube | Turn the cube, scramble it, undo moves, play a sequence, and save moves as a note. The current position is saved automatically. |
| Algorithm        | Store a preferred algorithm and alternatives, follow an animated demonstration, and record familiarity.                         |
| Cube Exercise    | Perform moves on the cube or answer a recognition question. Attempts are saved.                                                 |
| Solve Timer      | Time solves with the keyboard, mouse, or touch controls. Each timer keeps its own history, penalties, notes, and averages.      |

## Importing

Each tool has an Excel template in the **Import** menu. Leave **Parent Path** empty to import into the current Item, or enter a path from the challenge root, such as `Basics > First layer`.

- Separate moves with spaces. Use `R'` for a counter-clockwise turn and `R2` for a half turn.
- Put alternative algorithms and answer options on separate lines within a cell.
- For a Cube Exercise, set **Exercise Type** to `moves` or `recognition`. A move exercise needs a **Solution**. A recognition exercise needs a **Question** and **Correct Answer**.
- For a Solve Timer, set **Scramble Type** to `random`, `fixed`, or `none`. Set **Inspection** to `yes` or `no`.
- To import previous solve times, open a Solve Timer and use **Import previous solve times** to upload a CSV file.

## Storage

Content is stored in Core's `entries` store, and solves and exercise attempts are stored in Core's `sessions` store. Learnium's central backup includes both. Cube demonstrations that earlier versions attached to Lessons and Notes are removed automatically.

Timer scrambles are generated as 25 random moves, avoiding immediate repetitions of the same face. They are suitable for practice and are not guaranteed to be uniformly random cube states.
