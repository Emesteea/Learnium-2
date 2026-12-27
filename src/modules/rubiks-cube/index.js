import { cubeCommunity } from "./data/community.js";
import "../../core/syllabus/styles.css";
import "./styles.css";
import { createSyllabus } from "../../core/syllabus/features/workspace.js";
import { createSyllabusData } from "../../core/syllabus/data/storage.js";
import { dateNow, escapeHtml as esc, uid } from "../../core/utils.js";
import { getPuzzle, puzzleId, DEFAULT_PUZZLE } from "./puzzles/index.js";
import {
  CUBE_TYPES,
  FAMILIARITY,
  MODULE_ID,
  algorithmSetup,
  buildCube,
  buildDemonstrations,
  demonstrations,
  importHeaders,
  importRow,
  isCubeType,
  validateCubeEntry,
  validateCubeSession,
} from "./data/model.js";
import { starterEntries } from "./data/starter.js";
import { mountPlayer, notationHelp, playerHtml } from "./components/player.js";
import { mountTimer, timerHtml } from "./features/timer.js";
import {
  currentEntry,
  flush,
  hasPending,
  save,
  settle,
  updateCube,
} from "./features/persistence.js";
import { dashboardPanel, getLearningProgress } from "./dashboard.js";
import { REQUIRED_COMMON_TOOL_IDS } from "../../core/syllabus/common-tools.js";

const textBlock = (text) => (text ? `<p class="rc-text">${esc(text)}</p>` : "");

function field(
  label,
  name,
  value = "",
  {
    type = "text",
    required = false,
    placeholder = "",
    help = "",
    rows = 3,
    options = null,
  } = {},
) {
  let control;
  if (options) {
    control = `<select name="${name}">${options
      .map(
        ([id, title]) =>
          `<option value="${esc(id)}" ${String(value) === String(id) ? "selected" : ""}>${esc(title)}</option>`,
      )
      .join("")}</select>`;
  } else if (type === "textarea") {
    control = `<textarea name="${name}" rows="${rows}" ${required ? "required" : ""} placeholder="${esc(placeholder)}">${esc(value)}</textarea>`;
  } else {
    control = `<input name="${name}" type="${type}" value="${esc(value)}" ${required ? "required" : ""} placeholder="${esc(placeholder)}">`;
  }
  return `<label class="field"><span>${esc(label)}${required ? " *" : ""}</span>${control}${help ? `<small>${help}</small>` : ""}</label>`;
}

const more = (content, open = false) =>
  `<details class="rc-form-more" ${open ? "open" : ""}><summary>More options</summary><div class="rc-stack">${content}</div></details>`;

function dialog(api, options) {
  const body = api.context.ui.openDialog(options);
  body.classList.add("general-learning");
  return body;
}

function openForm(type, existing, parentTitle, onSave, api) {
  if (!isCubeType(type)) return false;
  const ui = api.context.ui;
  const latest = existing ? currentEntry(api, existing.id) : null;
  const c = latest?.cube || {};
  if (c.puzzle && puzzleId(c.puzzle) !== DEFAULT_PUZZLE) {
    try {
      getPuzzle(c.puzzle);
    } catch (error) {
      ui.showToast(error.message, "error");
      return true;
    }
  }
  const label = CUBE_TYPES.find((t) => t.id === type).label;
  const defaults = {
    "interactive-cube": "Interactive Cube",
    "cube-algorithm": "",
    "cube-exercise": "",
    "cube-timer": "Solve Timer",
  };
  const instructions = field(
    type === "cube-algorithm" ? "Explanation" : "Instructions",
    "instructions",
    existing?.instructions || "",
    { type: "textarea", rows: 3 },
  );
  let fields = "";

  if (type === "interactive-cube") {
    fields =
      instructions +
      more(
        field("Starting scramble", "setup", c.setup || "", {
          placeholder: "Leave empty for a solved cube",
          help: "Separate moves with spaces, for example R U R' U'.",
        }) +
          field("Demonstration moves", "moves", c.moves || "", {
            type: "textarea",
            rows: 2,
            placeholder: "R U R' U'",
            help: "Optional sequence that plays step by step from the starting position.",
          }),
        Boolean(c.setup || c.moves),
      );
  } else if (type === "cube-algorithm") {
    fields =
      field("Algorithm", "moves", c.moves || "", {
        type: "textarea",
        rows: 2,
        required: true,
        placeholder: "R U R' U'",
        help: "The cube will start in the position that this algorithm solves.",
      }) +
      instructions +
      more(
        field(
          "Alternative algorithms",
          "alternatives",
          (c.alternatives || []).join("\n"),
          {
            type: "textarea",
            rows: 2,
            help: "One algorithm per line.",
          },
        ) +
          field("Custom starting scramble", "setup", c.setup || "", {
            help: "Optional. Leave empty to use the inverse of the algorithm.",
          }) +
          `<div class="rc-form-columns">${field("Method", "method", c.method || "", { placeholder: "Beginner, CFOP, Roux…" })}${field("Stage", "stage", c.stage || "", { placeholder: "First layer, OLL, PLL…" })}</div>` +
          field("Familiarity", "familiarity", c.familiarity || "new", {
            options: FAMILIARITY,
          }),
        Boolean(c.alternatives?.length || c.setup || c.method || c.stage),
      );
  } else if (type === "cube-exercise") {
    fields =
      field("Exercise type", "mode", c.mode || "moves", {
        options: [
          ["moves", "Perform moves on the cube"],
          ["recognition", "Recognise a case"],
        ],
      }) +
      instructions +
      `<div data-mode-fields="moves">${field(
        "Solution moves",
        "moves",
        c.moves || "",
        {
          type: "textarea",
          rows: 2,
          placeholder: "R U R' U'",
          help: "The learner turns the cube to reach the same result as these moves.",
        },
      )}</div>` +
      `<div data-mode-fields="recognition" class="rc-stack">
        ${field("Question", "question", c.question || "", { placeholder: "Which face needs to turn?" })}
        ${field("Correct answer", "answer", c.answer || "")}
        ${field("Answer options", "options", (c.options || []).join("\n"), {
          type: "textarea",
          rows: 3,
          help: "One option per line, including the correct answer. Leave empty for a typed answer.",
        })}
      </div>` +
      field("Starting scramble", "setup", c.setup || "", {
        help: "For a move exercise, leave empty to start from the inverse of the solution.",
      }) +
      field("Hint", "hint", c.hint || "", { type: "textarea", rows: 2 });
  } else if (type === "cube-timer") {
    fields =
      field("Scramble", "scrambleMode", c.scrambleMode || "random", {
        options: [
          ["random", "New random scramble for each solve"],
          ["fixed", "Repeat the same scramble"],
          ["none", "No scramble"],
        ],
      }) +
      `<div data-fixed>${field("Fixed scramble", "setup", c.setup || "", { placeholder: "R U R' U'" })}</div>` +
      `<label class="checkbox-field"><input type="checkbox" name="inspection" ${c.inspection ? "checked" : ""}><span>Use 15-second inspection</span></label>` +
      instructions +
      more(
        field("Solving method", "method", c.method || "", {
          placeholder: "Beginner, CFOP, Roux…",
        }),
        Boolean(c.method),
      );
  }

  const body = dialog(api, {
    title: `${existing ? "Edit" : "Add"} ${label}`,
    body: `<p class="dialog-copy">Inside <strong>${esc(parentTitle)}</strong>.</p>
      <form class="challenge-form rubiks-cube rc-stack">
        ${field("Title", "title", existing?.title || defaults[type], { required: true })}
        ${fields}
        ${type !== "cube-timer" ? notationHelp() : ""}
        <div class="form-error" data-error role="alert"></div>
        <div class="dialog-actions"><button type="button" class="button button-quiet" data-cancel>Cancel</button><button type="submit" class="button button-primary">${existing ? "Save changes" : "Create"}</button></div>
      </form>`,
  });
  const form = body.querySelector("form");
  const updateVisibility = () => {
    if (type === "cube-exercise") {
      const mode = form.elements.mode.value;
      form.querySelectorAll("[data-mode-fields]").forEach((el) => {
        el.hidden = el.dataset.modeFields !== mode;
      });
      form.elements.moves.required = mode === "moves";
      form.elements.question.required = mode === "recognition";
      form.elements.answer.required = mode === "recognition";
    }
    if (type === "cube-timer") {
      const fixed = form.elements.scrambleMode.value === "fixed";
      form.querySelector("[data-fixed]").hidden = !fixed;
      form.elements.setup.required = fixed;
    }
  };
  form.addEventListener("change", updateVisibility);
  updateVisibility();
  body.querySelector("[data-cancel]").onclick = ui.closeDialog;

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submit = form.querySelector('[type="submit"]');
    if (submit.disabled) return;
    const error = form.querySelector("[data-error]");
    try {
      const values = Object.fromEntries(new FormData(form));
      const title = String(values.title || "").trim();
      if (!title) throw new Error("A title is required.");
      values.puzzle = c.puzzle || DEFAULT_PUZZLE;
      if (type === "cube-timer")
        values.inspection = form.elements.inspection.checked;
      const previous = existing ? currentEntry(api, existing.id)?.cube : null;
      const cube = buildCube(type, values, previous);
      if (
        type === "interactive-cube" &&
        previous &&
        previous.setup === cube.setup &&
        previous.moves === cube.moves
      ) {
        if (previous.currentSetup != null)
          cube.currentSetup = previous.currentSetup;
      }
      submit.disabled = true;
      error.textContent = "";
      await onSave({
        title,
        instructions: String(values.instructions || "").trim(),
        cube,
      });
    } catch (err) {
      error.textContent = err.message || "Could not save this entry.";
    } finally {
      submit.disabled = false;
    }
  });
  return true;
}

function demoRow(d = {}) {
  return `<div class="rc-demo-row" data-demo-row>
    <div class="rc-form-columns">
      <label class="field"><span>Demonstration title</span><input data-demo-title value="${esc(d.title || "")}" placeholder="Cube demonstration"></label>
      <label class="field"><span>Moves</span><input data-demo-moves value="${esc(d.moves || "")}" placeholder="R U R' U'"></label>
    </div>
    <div class="rc-demo-row-bottom">
      <label class="field"><span>Starting scramble (optional)</span><input data-demo-setup value="${esc(d.setup || "")}" placeholder="Leave empty for a solved cube"></label>
      <button type="button" class="button button-quiet button-small" data-remove-demo>Remove</button>
    </div>
  </div>`;
}

function readDemos(body) {
  return [...body.querySelectorAll("[data-demo-row]")].map((row) => ({
    title: row.querySelector("[data-demo-title]").value,
    moves: row.querySelector("[data-demo-moves]").value,
    setup: row.querySelector("[data-demo-setup]").value,
  }));
}

const formExtension = {
  html(type, e) {
    if (type !== "lesson" && type !== "note") return "";
    const demos = demonstrations(e.cube);
    return `<details class="full-width rc-form-more rubiks-cube" ${demos.length ? "open" : ""}>
      <summary>Add cube demonstrations (optional)</summary>
      <div class="rc-stack"><div class="rc-stack" data-demo-list>${demos.map(demoRow).join("")}</div>
      <div><button type="button" class="button button-secondary button-small" data-add-demo>＋ Add cube demonstration</button></div></div>
    </details>`;
  },
  mount(body, type) {
    if (type !== "lesson" && type !== "note") return;
    const list = body.querySelector("[data-demo-list]");
    body.querySelector("[data-add-demo]").addEventListener("click", () => {
      list.insertAdjacentHTML("beforeend", demoRow());
      list.lastElementChild.querySelector("input").focus();
    });
    list.addEventListener("click", (event) => {
      const remove = event.target.closest("[data-remove-demo]");
      if (remove) remove.closest("[data-demo-row]").remove();
    });
  },
  allowEmptyContent(body, type) {
    return (
      ["lesson", "note"].includes(type) &&
      readDemos(body).some((d) => d.moves.trim() || d.setup.trim())
    );
  },
  read(body, type, e) {
    if (type !== "lesson" && type !== "note") return {};
    const list = buildDemonstrations(
      readDemos(body),
      e.cube?.puzzle || DEFAULT_PUZZLE,
    );
    if (!list.length && !e.cube) return {};
    return {
      cube: {
        ...(e.cube || {}),
        puzzle: e.cube?.puzzle || DEFAULT_PUZZLE,
        demonstrations: list,
      },
    };
  },
};

let activeTimer = null;
let leaving = false;

function sequenceLine(label, value) {
  return `<div class="rc-line"><span class="small-muted">${esc(label)}</span><div class="rc-mono">${esc(value || "Start with a solved cube")}</div></div>`;
}

async function copy(api, value) {
  try {
    await navigator.clipboard.writeText(value);
    api.context.ui.showToast("Moves copied.");
  } catch {
    api.context.ui.showToast("Could not copy the moves.", "error");
  }
}

function practiceSession(entry, started, fields) {
  const now = dateNow();
  return {
    id: uid(),
    challengeId: entry.challengeId,
    moduleId: MODULE_ID,
    systemId: MODULE_ID,
    entryId: entry.id,
    kind: "cube-exercise",
    puzzle: puzzleId(entry.cube.puzzle),
    startedAt: new Date(
      Date.now() - (performance.now() - started),
    ).toISOString(),
    completedAt: now,
    status: "completed",
    durationSeconds: Math.max(0, (performance.now() - started) / 1000),
    ...fields,
  };
}

function mountExercise(root, entry, api) {
  const c = entry.cube;
  const puzzle = getPuzzle(c.puzzle);
  const feedback = root.querySelector("[data-feedback]");
  let started = performance.now();
  let finished = false;
  let helped = false;
  let busy = false;
  let player = null;

  const renderAttempts = () => {
    const attempts = api.sessions.filter(
      (s) => s.entryId === entry.id && s.kind === "cube-exercise",
    );
    const correct = attempts.filter((s) => s.correct).length;
    root.querySelector("[data-attempts]").textContent = attempts.length
      ? `${attempts.length} attempt${attempts.length === 1 ? "" : "s"} · ${correct} correct`
      : "No attempts yet";
  };

  async function record(correct) {
    if (finished || busy) return;
    busy = true;
    try {
      await save(api, {
        sessions: [
          practiceSession(entry, started, {
            correct,
            selfCompleted: correct,
            usedHint: helped,
            ...(player ? { moves: player.history } : {}),
          }),
        ],
      });
      finished = true;
      feedback.className = `rc-feedback ${correct ? "is-correct" : "is-incorrect"}`;
      feedback.textContent = correct
        ? "Correct! Your attempt has been saved."
        : `The correct answer is: ${c.answer}`;
      root.querySelector("[data-retry]").hidden = false;
      root
        .querySelectorAll(
          "[data-check], [data-answer-option], [data-answer-form] button",
        )
        .forEach((b) => (b.disabled = true));
      renderAttempts();
    } catch (error) {
      api.context.ui.showToast(
        error.message || "Could not save your attempt.",
        "error",
      );
    } finally {
      busy = false;
    }
  }

  if (c.mode === "moves") {
    player = mountPlayer(root.querySelector("[data-cube-player]"), {
      puzzle: c.puzzle,
      setup: c.setup,
      sequence: "",
      manual: true,
      onMessage: (message) => api.context.ui.showToast(message, "info"),
    });
  }

  const target =
    c.mode === "moves"
      ? puzzle.apply(puzzle.apply(puzzle.solved(), c.setup), c.moves)
      : null;

  root.addEventListener("click", async (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.matches("[data-check]")) {
      if (finished || busy) return;
      const state = player.state;
      const correct =
        puzzle.same(state, target) ||
        (puzzle.isSolved(target) && puzzle.isSolved(state));
      if (correct) await record(true);
      else {
        feedback.className = "rc-feedback is-incorrect";
        feedback.textContent =
          "The cube is not in the target position yet. Keep trying, or use a hint.";
      }
    } else if (button.matches("[data-hint]")) {
      helped = true;
      root.querySelector("[data-hint-text]").hidden = false;
    } else if (button.matches("[data-solution]")) {
      helped = true;
      const solution = root.querySelector("[data-solution-text]");
      solution.hidden = false;
      if (player) player.load({ setup: c.setup, sequence: c.moves });
    } else if (button.matches("[data-answer-option]")) {
      await record(button.dataset.answerOption === c.answer);
    } else if (button.matches("[data-retry]")) {
      finished = false;
      helped = false;
      started = performance.now();
      feedback.textContent = "";
      feedback.className = "rc-feedback";
      button.hidden = true;
      root
        .querySelectorAll(
          "[data-check], [data-answer-option], [data-answer-form] button",
        )
        .forEach((b) => (b.disabled = false));
      root
        .querySelectorAll("[data-hint-text], [data-solution-text]")
        .forEach((el) => (el.hidden = true));
      const input = root.querySelector("[data-answer-form] input");
      if (input) input.value = "";
      if (player) player.load({ setup: c.setup, sequence: "" });
    }
  });

  const form = root.querySelector("[data-answer-form]");
  if (form) {
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const value = form.elements.answer.value.trim();
      if (!value) return;
      const normalize = (text) =>
        text.trim().replace(/[’‘′]/g, "'").replace(/\s+/g, " ").toLowerCase();
      await record(normalize(value) === normalize(c.answer));
    });
  }
  renderAttempts();
  return () => player?.destroy();
}

function exerciseHtml(entry) {
  const c = entry.cube;
  const puzzle = getPuzzle(c.puzzle);
  const recognition = c.mode === "recognition";
  return `<div class="rubiks-cube rc-layout">
    <section class="rc-panel">${
      recognition
        ? `<div class="rc-recognition-view">${puzzle.render(puzzle.apply(puzzle.solved(), c.setup))}</div>
           <details class="rc-extra"><summary>Show all six faces</summary><div class="rc-recognition-view">${puzzle.render(puzzle.apply(puzzle.solved(), c.setup), { flat: true })}</div></details>`
        : playerHtml()
    }</section>
    <section class="rc-panel rc-stack">
      <h2>${recognition ? "Recognise the case" : "Solve the position"}</h2>
      ${textBlock(entry.instructions)}
      ${
        recognition
          ? `<h3>${esc(c.question)}</h3>${
              c.options?.length
                ? `<div class="rc-answers">${c.options.map((option) => `<button type="button" class="button button-secondary" data-answer-option="${esc(option)}">${esc(option)}</button>`).join("")}</div>`
                : '<form data-answer-form class="rc-inline-form"><label class="field"><span>Your answer</span><input name="answer" required autocomplete="off"></label><button class="button button-primary" type="submit">Check answer</button></form>'
            }`
          : `<p class="small-muted">Use the buttons below the cube to turn its faces, then check your result.</p>
             ${sequenceLine("Starting scramble for a physical cube", c.setup)}
             <div><button type="button" class="button button-primary" data-check>Check cube</button></div>`
      }
      <div class="rc-feedback" data-feedback role="status"></div>
      <div class="rc-controls">
        ${c.hint ? '<button type="button" class="button button-secondary button-small" data-hint>Show hint</button>' : ""}
        ${c.moves ? '<button type="button" class="button button-quiet button-small" data-solution>Show solution</button>' : ""}
        <button type="button" class="button button-secondary button-small" data-retry hidden>Try again</button>
      </div>
      <div class="rc-reveal" data-hint-text hidden>${textBlock(c.hint)}</div>
      <div class="rc-reveal" data-solution-text hidden>${sequenceLine("Solution", c.moves)}</div>
      <p class="small-muted" data-attempts></p>
      ${recognition ? "" : notationHelp()}
    </section>
  </div>`;
}

function activity(entry, api) {
  const isReading = ["lesson", "note"].includes(entry.type);
  if (
    !isCubeType(entry.type) &&
    !(isReading && demonstrations(entry.cube).length)
  )
    return null;
  entry = currentEntry(api, entry.id) || entry;
  const c = entry.cube || {};
  let puzzle;
  try {
    puzzle = getPuzzle(c.puzzle);
  } catch (error) {
    return {
      content: `<section class="study-intro"><p>${esc(error.message)}</p></section>`,
    };
  }
  const message = (text) => api.context.ui.showToast(text, "info");

  if (isReading) {
    const demos = demonstrations(c);
    return {
      append: `<div class="rubiks-cube rc-lesson-demos">${demos
        .map(
          (d, i) =>
            `<section class="rc-panel"><h2>${esc(d.title)}</h2>${d.setup ? sequenceLine("Starting scramble", d.setup) : ""}<div data-lesson-demo="${i}" class="rc-player"></div></section>`,
        )
        .join("")}${notationHelp()}</div>`,
      mount(root) {
        const players = demos.map((d, i) =>
          mountPlayer(root.querySelector(`[data-lesson-demo="${i}"]`), {
            puzzle: c.puzzle,
            setup: d.setup,
            sequence: d.moves,
            manual: false,
            onMessage: message,
          }),
        );
        return () => players.forEach((p) => p.destroy());
      },
    };
  }

  if (entry.type === "cube-timer") {
    return {
      wide: true,
      content: `<div class="rubiks-cube">${entry.instructions ? `<div class="rc-intro">${textBlock(entry.instructions)}</div>` : ""}${timerHtml(entry)}</div>`,
      mount(root) {
        const timer = mountTimer(root, entry, api);
        activeTimer = timer;
        return () => {
          timer.destroy();
          if (activeTimer === timer) activeTimer = null;
        };
      },
    };
  }

  if (entry.type === "cube-exercise") {
    return {
      wide: true,
      content: exerciseHtml(entry),
      mount: (root) => mountExercise(root, entry, api),
    };
  }

  if (entry.type === "interactive-cube") {
    const initialSetup = c.currentSetup ?? c.setup ?? "";
    return {
      wide: true,
      content: `<div class="rubiks-cube rc-layout">
        <section class="rc-panel">${playerHtml()}</section>
        <section class="rc-panel rc-stack">
          <h2>Explore the cube</h2>
          ${textBlock(entry.instructions || "Turn the faces to experiment with the cube. Your position is saved automatically.")}
          <div data-current-setup></div>
          <div data-current-moves></div>
          <form data-apply-form class="rc-inline-form">
            <label class="field"><span>Apply a sequence</span><input name="sequence" placeholder="R U R' U'" autocomplete="off"></label>
            <p class="form-error" data-apply-error role="alert"></p>
            <button type="submit" class="button button-secondary">Play sequence</button>
          </form>
          <div><button type="button" class="button button-secondary" data-save-note>Save moves as note</button></div>
          ${notationHelp()}
        </section>
      </div>`,
      mount(root) {
        const show = ({ history, setup }) => {
          root.querySelector("[data-current-setup]").innerHTML = sequenceLine(
            "Starting position",
            setup,
          );
          root.querySelector("[data-current-moves]").innerHTML =
            `<div class="rc-line"><span class="small-muted">Moves made (${history.length})</span><div class="rc-mono">${esc(history.join(" ") || "No moves yet")}</div></div>`;
        };
        const player = mountPlayer(root.querySelector("[data-cube-player]"), {
          puzzle: c.puzzle,
          setup: initialSetup,
          sequence: c.moves || "",
          current: c.current || [],
          resetSetup: c.setup || "",
          resetSequence: c.moves || "",
          scramble: true,
          manual: true,
          onMessage: message,
          onChange({ history, setup }) {
            show({ history, setup });
            updateCube(
              api,
              entry.id,
              (cube) => ({ ...cube, current: history, currentSetup: setup }),
              { debounce: true },
            );
          },
        });
        show({ history: player.history, setup: player.setup });

        // Reset returns to the position originally defined for this entry.
        const form = root.querySelector("[data-apply-form]");
        form.addEventListener("submit", (event) => {
          event.preventDefault();
          const error = root.querySelector("[data-apply-error]");
          error.textContent = "";
          try {
            const sequence = puzzle.normalize(form.elements.sequence.value);
            if (!sequence) throw new Error("Enter one or more moves.");
            // Preserve the current position by combining the starting scramble and previous moves.
            const combined = [player.setup, ...player.history]
              .filter(Boolean)
              .join(" ");
            if (puzzle.parse(combined).length > 1000)
              throw new Error("Reset the cube before applying more moves.");
            player.load({ setup: combined, sequence });
            form.reset();
          } catch (err) {
            error.textContent = err.message;
          }
        });

        root
          .querySelector("[data-save-note]")
          .addEventListener("click", async (event) => {
            const button = event.currentTarget;
            button.disabled = true;
            try {
              const history = player.history.join(" ");
              const setup = player.setup;
              if (!history && !setup)
                throw new Error(
                  "Make some moves or scramble the cube before saving a note.",
                );
              const content =
                `<p>Starting position: ${esc(setup || "Solved cube")}</p>` +
                `<p>Moves: ${esc(history || "No moves yet")}</p>`;
              const note = api.makeEntry("note", entry.parentId, {
                title: `${entry.title} — saved moves`,
                content,
                cube: {
                  puzzle: puzzle.id,
                  demonstrations: [
                    { title: "Saved cube moves", setup, moves: history },
                  ],
                },
              });
              await save(api, { entries: [note] });
              api.context.ui.showToast("Note saved in the same syllabus Item.");
            } catch (error) {
              api.context.ui.showToast(error.message, "error");
            } finally {
              button.disabled = false;
            }
          });
        return () => player.destroy();
      },
    };
  }

  if (entry.type === "cube-algorithm") {
    const variants = [c.moves, ...(c.alternatives || [])];
    const initialSetup = algorithmSetup(c);
    return {
      wide: true,
      content: `<div class="rubiks-cube rc-layout">
        <section class="rc-panel">${playerHtml()}</section>
        <section class="rc-panel rc-stack">
          <h2>Algorithm</h2>
          ${c.method || c.stage ? `<p class="small-muted">${esc([c.method, c.stage].filter(Boolean).join(" · "))}</p>` : ""}
          ${textBlock(entry.instructions)}
          ${
            variants.length > 1
              ? `<label class="field"><span>Choose an algorithm</span><select data-variant>${variants
                  .map(
                    (v, i) =>
                      `<option value="${i}">${i === 0 ? "Preferred" : `Alternative ${i}`}: ${esc(v)}</option>`,
                  )
                  .join("")}</select></label>`
              : ""
          }
          <div data-algorithm-details></div>
          <label class="field"><span>How well do you know this algorithm?</span><select data-familiarity>${FAMILIARITY.map(
            ([id, label]) =>
              `<option value="${id}" ${(c.familiarity || "new") === id ? "selected" : ""}>${label}</option>`,
          ).join("")}</select></label>
          <div><button type="button" class="button button-secondary" data-create-practice>Create practice exercise</button></div>
          ${notationHelp()}
        </section>
      </div>`,
      mount(root) {
        let selected = c.moves;
        const player = mountPlayer(root.querySelector("[data-cube-player]"), {
          puzzle: c.puzzle,
          setup: initialSetup,
          sequence: selected,
          manual: true,
          onMessage: message,
        });
        const details = () => {
          const setup = algorithmSetup(c, selected);
          root.querySelector("[data-algorithm-details]").innerHTML = `
            ${sequenceLine(`Moves (${puzzle.parse(selected).length})`, selected)}
            ${sequenceLine("Set up your physical cube", setup)}
            <div class="rc-controls">
              <button type="button" class="button button-quiet button-small" data-copy-algorithm>Copy algorithm</button>
              <button type="button" class="button button-quiet button-small" data-copy-setup>Copy setup</button>
            </div>`;
        };
        details();
        root
          .querySelector("[data-variant]")
          ?.addEventListener("change", (event) => {
            selected = variants[Number(event.target.value)];
            player.load({
              setup: algorithmSetup(c, selected),
              sequence: selected,
            });
            details();
          });
        root
          .querySelector("[data-algorithm-details]")
          .addEventListener("click", (event) => {
            if (event.target.closest("[data-copy-algorithm]"))
              copy(api, selected);
            if (event.target.closest("[data-copy-setup]"))
              copy(api, algorithmSetup(c, selected));
          });
        root
          .querySelector("[data-familiarity]")
          .addEventListener("change", async (event) => {
            try {
              await updateCube(api, entry.id, (cube) => ({
                ...cube,
                familiarity: event.target.value,
              }));
            } catch (error) {
              api.context.ui.showToast(error.message, "error");
            }
          });
        root
          .querySelector("[data-create-practice]")
          .addEventListener("click", async (event) => {
            const button = event.currentTarget;
            button.disabled = true;
            try {
              const cube = buildCube("cube-exercise", {
                puzzle: c.puzzle,
                mode: "moves",
                setup: algorithmSetup(c, selected),
                moves: selected,
              });
              const exercise = api.makeEntry("cube-exercise", entry.parentId, {
                title: `${entry.title} — practice`,
                instructions:
                  "Try to perform the algorithm from memory. Show the solution if you need help.",
                cube,
              });
              await save(api, { entries: [exercise] });
              await api.openEntry(exercise.id);
            } catch (error) {
              button.disabled = false;
              api.context.ui.showToast(error.message, "error");
            }
          });
        return () => player.destroy();
      },
    };
  }
  return null;
}

async function flushAll() {
  if (activeTimer?.isActive()) {
    if (leaving) return false;
    leaving = true;
    try {
      const ok = await activeTimerContext?.ui.confirmAction({
        title: "Leave this solve?",
        message:
          "The current timed attempt has not finished and will be discarded.",
        confirmText: "Leave",
      });
      if (!ok) return false;
      activeTimer?.cancel();
    } finally {
      leaving = false;
    }
  }
  if (activeTimer?.hasUnsaved()) {
    const ok = await activeTimerContext?.ui.confirmAction({
      title: "Unsaved solve",
      message:
        "A solve could not be saved. Leave and discard this unsaved result?",
      confirmText: "Leave",
    });
    if (!ok) return false;
  }
  await flush();
  await settle();
  return true;
}

let activeTimerContext = null;

const syllabus = createSyllabus({
  moduleId: MODULE_ID,
  systemId: MODULE_ID,
  name: "Rubik's Cube",
  challengeLabel: "Rubik's Cube Challenge",
  specialisedLabel: "Rubik's Cube tools",
  types: CUBE_TYPES,
  dashboard: dashboardPanel,
  emptyText:
    "Use Add to create Items for your topics, then add lessons, algorithms, exercises, and timers inside them.",
  initialize(api) {
    activeTimerContext = api.context;
  },
  openForm,
  formExtension,
  openAfterCreate: CUBE_TYPES.map((t) => t.id),
  returnToEditedEntry: true,
  activity,
  isWide: (entry) => isCubeType(entry.type),
  preview(entry) {
    const c = entry.cube;
    if (!c) return "";
    if (entry.type === "cube-algorithm")
      return [c.moves, c.method, c.stage].filter(Boolean).join(" · ");
    if (entry.type === "cube-exercise")
      return (
        entry.instructions ||
        (c.mode === "recognition" ? c.question : "Practise moves on the cube")
      );
    if (entry.type === "cube-timer")
      return c.scrambleMode === "fixed"
        ? "Timer with a fixed scramble"
        : "Time your solves and review your results";
    if (entry.type === "interactive-cube")
      return entry.instructions || "Turn the cube and explore move sequences";
    return "";
  },
  importHeaders,
  importPrefix: MODULE_ID,
  importRow,
  listExtra(api, parent) {
    if (parent || api.entries.length) return "";
    return `<section class="rubiks-cube rc-panel rc-starter"><div><h2>New to the Rubik's Cube?</h2>
      <p>Add a beginner syllabus with lessons, algorithms, exercises, and a solve timer, or use <strong>Add</strong> to create your own.</p></div>
      <button type="button" class="button button-primary" data-add-starter>Add starter lessons</button></section>`;
  },
  bindList(root, api) {
    const button = root?.querySelector("[data-add-starter]");
    if (!button) return;
    button.onclick = async () => {
      button.disabled = true;
      try {
        await save(api, { entries: starterEntries(api) });
        await api.reload();
        api.context.ui.showToast("Starter lessons added.");
      } catch (error) {
        button.disabled = false;
        api.context.ui.showToast(
          error.message || "Could not add starter lessons.",
          "error",
        );
      }
    };
  },
  flush: flushAll,
  close() {
    flush().catch(() => {});
  },
});

const shared = createSyllabusData(MODULE_ID);

function beforeUnload(event) {
  if (hasPending()) {
    flush().catch(() => {});
    event.preventDefault();
    event.returnValue = "";
  }
}

function visibility() {
  if (document.visibilityState === "hidden") flush().catch(() => {});
}

let headerApproved = false;
function headerHome(event) {
  if (headerApproved || !event.target.closest?.("#home-button")) return;
  if (!activeTimer?.isActive() && !activeTimer?.hasUnsaved()) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  flushAll()
    .then((ok) => {
      if (!ok) return;
      headerApproved = true;
      try {
        document.querySelector("#home-button").click();
      } finally {
        headerApproved = false;
      }
    })
    .catch((error) => activeTimerContext?.ui.showToast(error.message, "error"));
}

export default {
  community: cubeCommunity,
  id: MODULE_ID,
  name: "Rubik's Cube",
  commonTools: REQUIRED_COMMON_TOOL_IDS,
  cardLabel: "Rubik's Cube challenge",
  cardDescription:
    "Learn to solve the cube, practise algorithms, and track your solves.",
  data: {
    ...shared,
    prepareRestore(data) {
      shared.prepareRestore(data);
      const challenges = new Set(
        data.challenges
          .filter((c) => c.moduleId === MODULE_ID)
          .map((c) => c.id),
      );
      for (const entry of data.entries) {
        if (challenges.has(entry.challengeId)) {
          try {
            validateCubeEntry(entry);
          } catch {
            throw new Error(
              `The backup contains invalid Rubik's Cube content in “${entry.title || "Untitled"}”.`,
            );
          }
        }
      }
      for (const session of data.sessions) {
        if (challenges.has(session.challengeId)) validateCubeSession(session);
      }
    },
  },
  getProgress(challenge, data) {
    return getLearningProgress(
      (data.entries || []).filter(
        (e) => e.challengeId === challenge.id && !e.deletedAt,
      ),
    );
  },
  async open(context) {
    await flush().catch(() => {});
    await settle();
    document.addEventListener("click", headerHome, true);
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("visibilitychange", visibility);
    return syllabus.open(context);
  },
  render: syllabus.renderCurrent,
  flush: flushAll,
  close() {
    syllabus.close();
    document.removeEventListener("click", headerHome, true);
    window.removeEventListener("beforeunload", beforeUnload);
    document.removeEventListener("visibilitychange", visibility);
  },
};
