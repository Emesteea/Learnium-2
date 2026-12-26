import { escapeHtml as esc } from "../../../core/utils.js";
import { getPuzzle } from "../puzzles/index.js";

const btn = (action, label, extra = "", cls = "button-secondary") =>
  `<button type="button" class="button ${cls} button-small" data-player="${action}" ${extra}>${label}</button>`;

export function notationHelp() {
  return `<details class="rc-help"><summary>How to read cube notation</summary>
    <p>Look directly at the face you are turning. <strong>R</strong> right, <strong>L</strong> left, <strong>U</strong> up, <strong>D</strong> down, <strong>F</strong> front, and <strong>B</strong> back each turn that face clockwise.</p>
    <p>An apostrophe turns counter-clockwise, for example <strong>R'</strong>. A <strong>2</strong> turns the face halfway around, for example <strong>R2</strong>.</p>
    <p>Start with white on top and green facing you. Wide moves such as <strong>Rw</strong>, middle-layer moves <strong>M E S</strong>, and whole-cube rotations <strong>x y z</strong> are also supported.</p>
  </details>`;
}

export function playerHtml() {
  return '<div class="rc-player" data-cube-player></div>';
}

export function mountPlayer(container, options) {
  const puzzle = getPuzzle(options.puzzle);
  let setup = options.setup || "";
  let sequence = puzzle.parse(options.sequence || "");
  let initial = puzzle.apply(puzzle.solved(), setup);
  let history = [...(options.current || [])];
  let state = puzzle.apply(initial, history);
  let azimuth = 45;
  let elevation = 30;
  let flat = false;
  let animation = null;
  let frame = null;
  let playTimer = null;
  let playing = false;
  let destroyed = false;
  let lastMove = "";
  const manual = options.manual !== false;

  container.innerHTML = `
    <div class="rc-view-bar">
      <span class="rc-position" data-position></span>
      <div class="rc-view-actions">
        ${btn("view-left", "↶", 'aria-label="Rotate view left" title="Rotate view left"', "button-quiet")}
        ${btn("view-right", "↷", 'aria-label="Rotate view right" title="Rotate view right"', "button-quiet")}
        ${btn("view-bottom", "Bottom", 'title="Show the bottom or top of the cube"', "button-quiet")}
        ${btn("flat", "All faces", 'aria-pressed="false"', "button-quiet")}
      </div>
    </div>
    <div class="rc-visual" data-visual></div>
    <p class="rc-move-description" data-description aria-live="polite"></p>
    <div class="rc-demo" data-demo>
      <div class="rc-sequence" data-sequence aria-label="Demonstration moves"></div>
      <div class="rc-controls rc-center">
        ${btn("previous", "← Previous")}
        ${btn("play", "▶ Play", "", "button-primary")}
        ${btn("next", "Next →")}
      </div>
    </div>
    ${
      manual
        ? `<div class="rc-manual"><div class="rc-manual-heading"><strong>Turn the cube</strong><span class="small-muted">Clockwise and counter-clockwise</span></div>
        <div class="rc-turns">${Object.entries(puzzle.faces)
          .map(
            ([face, info]) =>
              `<div class="rc-turn-pair"><button type="button" data-turn="${face}" title="${esc(puzzle.describeMove(face))}" aria-label="${esc(puzzle.describeMove(face))}">${face}</button><button type="button" data-turn="${face}'" title="${esc(puzzle.describeMove(`${face}'`))}" aria-label="${esc(puzzle.describeMove(`${face}'`))}">${face}'</button></div>`,
          )
          .join("")}</div></div>`
        : ""
    }
    <div class="rc-controls rc-center rc-utility">
      ${btn("undo", "Undo")}
      ${btn("reset", "Reset")}
      ${options.scramble ? btn("scramble", "Scramble") : ""}
      ${options.extraControls || ""}
    </div>`;

  const $ = (selector) => container.querySelector(selector);
  const visual = $("[data-visual]");

  function guided() {
    return (
      history.length <= sequence.length &&
      history.every((move, i) => move === sequence[i])
    );
  }

  function draw() {
    if (destroyed) return;
    visual.innerHTML = puzzle.render(state, {
      azimuth,
      elevation,
      flat,
      animation,
    });
  }

  function update() {
    if (destroyed) return;
    const inDemo = guided();
    $("[data-position]").textContent = puzzle.isSolved(state)
      ? "Solved"
      : `${puzzle.name} cube`;
    $("[data-demo]").hidden = !sequence.length;
    $("[data-sequence]").innerHTML = sequence
      .map((move, i) => {
        const cls =
          inDemo && i < history.length
            ? "is-done"
            : inDemo && i === history.length
              ? "is-next"
              : "";
        return `<span class="${cls}">${esc(move)}</span>`;
      })
      .join("");
    $('[data-player="previous"]').disabled = !inDemo || history.length === 0;
    $('[data-player="next"]').disabled =
      inDemo && history.length >= sequence.length;
    $('[data-player="play"]').textContent = playing
      ? "Ⅱ Pause"
      : inDemo && history.length === sequence.length
        ? "▶ Replay"
        : "▶ Play";
    $('[data-player="undo"]').disabled = !history.length;
    $('[data-player="flat"]').textContent = flat ? "3D view" : "All faces";
    $('[data-player="flat"]').setAttribute("aria-pressed", String(flat));
    $('[data-player="view-left"]').disabled = flat;
    $('[data-player="view-right"]').disabled = flat;
    $('[data-player="view-bottom"]').disabled = flat;
    $('[data-player="view-bottom"]').textContent =
      elevation < 0 ? "Top" : "Bottom";

    let description = "";
    if (sequence.length && !inDemo)
      description =
        "You changed the cube manually. Use Undo or Reset to return to the demonstration.";
    else if (sequence.length && history.length < sequence.length)
      description = `Next: ${sequence[history.length]} — ${puzzle.describeMove(sequence[history.length])}`;
    else if (sequence.length) description = "Demonstration complete.";
    else if (lastMove)
      description = `${lastMove} — ${puzzle.describeMove(lastMove)}`;
    else
      description = flat
        ? "All six faces of the cube."
        : "Drag the cube to see it from another angle.";
    $("[data-description]").textContent = description;
    draw();
  }

  function finishAnimation() {
    if (frame != null) cancelAnimationFrame(frame);
    frame = null;
    if (animation) {
      const done = animation.done;
      animation = null;
      done();
    }
  }

  function pause() {
    playing = false;
    clearTimeout(playTimer);
    playTimer = null;
  }

  function changed() {
    update();
    options.onChange?.({ state, history: [...history], setup });
  }

  function perform(move, undo = false) {
    finishAnimation();
    const visualMove = undo ? puzzle.inverseMove(move) : move;
    const done = () => {
      if (undo) {
        history.pop();
        state = puzzle.apply(initial, history);
      } else {
        history.push(move);
        state = puzzle.applyMove(state, move);
      }
      lastMove = undo ? "" : move;
      changed();
    };
    const reduced = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (reduced || flat) {
      done();
      return;
    }
    const started = performance.now();
    const duration = 240;
    animation = { move: visualMove, progress: 0, done };
    const tick = (time) => {
      if (!animation || destroyed) return;
      const progress = Math.min(1, (time - started) / duration);
      animation.progress =
        progress < 0.5
          ? 2 * progress * progress
          : 1 - Math.pow(-2 * progress + 2, 2) / 2;
      if (progress >= 1) {
        frame = null;
        animation = null;
        done();
      } else {
        draw();
        frame = requestAnimationFrame(tick);
      }
    };
    frame = requestAnimationFrame(tick);
  }

  function setPosition(nextSetup, nextHistory = []) {
    finishAnimation();
    setup = nextSetup;
    initial = puzzle.apply(puzzle.solved(), setup);
    history = [...nextHistory];
    state = puzzle.apply(initial, history);
    lastMove = "";
    changed();
  }

  function schedulePlay() {
    clearTimeout(playTimer);
    playTimer = setTimeout(() => {
      if (!playing || destroyed) return;
      if (!guided() || history.length >= sequence.length) {
        pause();
        update();
        return;
      }
      perform(sequence[history.length]);
      schedulePlay();
    }, 520);
  }

  function next() {
    finishAnimation();
    if (!guided()) {
      pause();
      options.onMessage?.(
        "Reset the cube or undo your manual moves to continue the demonstration.",
      );
      return;
    }
    if (history.length < sequence.length) perform(sequence[history.length]);
  }

  container.addEventListener("click", onClick);

  function onClick(event) {
    const turn = event.target.closest("[data-turn]");
    const control = event.target.closest("[data-player]");
    if (turn && container.contains(turn)) {
      pause();
      perform(turn.dataset.turn);
      return;
    }
    if (!control || !container.contains(control)) return;
    const action = control.dataset.player;
    if (action === "play") {
      finishAnimation();
      if (playing) {
        pause();
        update();
        return;
      }
      if (!guided()) {
        options.onMessage?.(
          "Reset the cube or undo your manual moves to continue the demonstration.",
        );
        return;
      }
      if (history.length >= sequence.length) setPosition(setup);
      playing = true;
      perform(sequence[history.length]);
      schedulePlay();
      update();
      return;
    }
    if (["view-left", "view-right", "view-bottom", "flat"].includes(action)) {
      if (action === "view-left") azimuth -= 90;
      if (action === "view-right") azimuth += 90;
      if (action === "view-bottom") elevation = elevation < 0 ? 30 : -30;
      if (action === "flat") {
        finishAnimation();
        flat = !flat;
      }
      update();
      return;
    }
    pause();
    finishAnimation();
    if (action === "next") next();
    if (action === "previous" && guided() && history.length)
      perform(history[history.length - 1], true);
    if (action === "undo" && history.length)
      perform(history[history.length - 1], true);
    if (action === "reset") {
      if (options.resetSetup !== undefined) {
        options.setup = options.resetSetup;
        sequence = puzzle.parse(options.resetSequence || "");
      }
      setPosition(options.setup || "");
    }
    if (action === "scramble") {
      if (options.resetSetup !== undefined) sequence = [];
      setPosition(puzzle.scramble());
    }
    update();
  }

  let drag = null;
  visual.addEventListener("pointerdown", (event) => {
    if (flat || event.button !== 0) return;
    drag = {
      x: event.clientX,
      y: event.clientY,
      azimuth,
      elevation,
      id: event.pointerId,
    };
    visual.setPointerCapture?.(event.pointerId);
  });
  visual.addEventListener("pointermove", (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    azimuth = drag.azimuth - (event.clientX - drag.x) * 0.6;
    elevation = Math.max(
      -70,
      Math.min(75, drag.elevation + (event.clientY - drag.y) * 0.4),
    );
    draw();
  });
  const endDrag = () => {
    drag = null;
    update();
  };
  visual.addEventListener("pointerup", endDrag);
  visual.addEventListener("pointercancel", endDrag);

  update();

  return {
    get state() {
      finishAnimation();
      return state;
    },
    get history() {
      finishAnimation();
      return [...history];
    },
    get setup() {
      return setup;
    },
    load({
      setup: nextSetup = "",
      sequence: nextSequence = "",
      current = [],
    } = {}) {
      pause();
      finishAnimation();
      options.setup = nextSetup;
      sequence = puzzle.parse(nextSequence);
      setPosition(nextSetup, current);
    },
    reset() {
      pause();
      setPosition(options.setup || "");
    },
    destroy() {
      pause();
      finishAnimation();
      destroyed = true;
      container.removeEventListener("click", onClick);
    },
  };
}
