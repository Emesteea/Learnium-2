import { dateNow, escapeHtml as esc, uid } from "../../../core/utils.js";
import { getPuzzle } from "../puzzles/index.js";
import {
  average,
  best,
  effectiveTime,
  formatTime,
  mean,
  parseTime,
  solvesFor,
} from "../data/stats.js";
import { save } from "./persistence.js";

export function timerHtml(entry) {
  return `<div class="rc-timer-layout">
    <section class="rc-panel rc-timer-panel">
      <div class="rc-scramble-box">
        <div class="rc-section-heading"><h2>Scramble</h2>
          <div class="rc-controls">
            <button type="button" class="button button-quiet button-small" data-copy-scramble>Copy</button>
            ${entry.cube.scrambleMode === "random" ? '<button type="button" class="button button-secondary button-small" data-new-scramble>New scramble</button>' : ""}
          </div>
        </div>
        <p class="rc-scramble" data-scramble></p>
        <details data-scramble-view><summary>Show scramble on cube</summary><div class="rc-mini-view" data-scramble-cube></div></details>
      </div>
      <div class="rc-timer-pad" data-timer-pad data-state="idle" tabindex="0" role="button" aria-label="Solve timer. Hold Space or touch and hold, then release to start.">
        <span class="rc-time" data-time>0.00</span>
        <span class="rc-timer-status" data-timer-status></span>
      </div>
      <div class="rc-controls rc-center"><button type="button" class="button button-quiet button-small" data-cancel-solve hidden>Cancel attempt</button></div>
      <div data-save-error></div>
      <div data-last-solve></div>
    </section>
    <section class="rc-panel">
      <div class="rc-section-heading"><h2>Solve history</h2><span class="small-muted">${esc(getPuzzle(entry.cube.puzzle).name)}${entry.cube.method ? ` · ${esc(entry.cube.method)}` : ""}</span></div>
      <div class="rc-stats" data-stats></div>
      <div data-chart></div>
      <div class="rc-history" data-history></div>
      <div data-undo-delete></div>
      <details class="rc-extra"><summary>Add a time manually</summary>
        <form data-manual-form class="rc-inline-form">
          <label class="field"><span>Time</span><input name="time" required placeholder="24.53 or 1:24.53" autocomplete="off"></label>
          <label class="field"><span>Note (optional)</span><input name="note"></label>
          <p class="form-error" data-manual-error role="alert"></p>
          <button class="button button-secondary" type="submit">Save time</button>
        </form>
      </details>
      <details class="rc-extra"><summary>Import previous solve times</summary>
        <p class="small-muted">Choose a CSV file with the columns <strong>Time, Penalty, Scramble, Note</strong>. Only Time is required. Use +2 or DNF for penalties.</p>
        <div class="rc-controls">
          <button type="button" class="button button-quiet button-small" data-history-template>Download CSV template</button>
          <label class="button button-secondary button-small file-button">Choose CSV file<input type="file" accept=".csv,text/csv" data-history-file></label>
        </div>
        <div data-history-import></div>
      </details>
    </section>
  </div>`;
}

export function parseCSV(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  const input = String(text).replace(/^\uFEFF/, "");
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (quoted) {
      if (c === '"' && input[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && input[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((v) => v.trim())) rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (quoted)
    throw new Error("The CSV file contains an unclosed quotation mark.");
  row.push(cell);
  if (row.some((v) => v.trim())) rows.push(row);
  return rows;
}

function editable(target) {
  return Boolean(
    target?.closest?.(
      'input, textarea, select, [contenteditable="true"], [contenteditable=""]',
    ),
  );
}

export function mountTimer(root, entry, api) {
  const cube = entry.cube;
  const puzzle = getPuzzle(cube.puzzle);
  const $ = (s) => root.querySelector(s);
  const pad = $("[data-timer-pad]");
  const timeEl = $("[data-time]");
  const statusEl = $("[data-timer-status]");
  const controller = new AbortController();
  const listen = (target, type, handler, options = {}) =>
    target.addEventListener(type, handler, {
      ...options,
      signal: controller.signal,
    });

  let phase = "idle";
  let previousPhase = "idle";
  let heldAt = 0;
  let ready = false;
  let readyTimer = null;
  let startedAt = 0;
  let startedDate = "";
  let inspectionAt = 0;
  let inspectionMs = 0;
  let frame = null;
  let inputSource = null;
  let interrupted = false;
  let destroyed = false;
  let lastId = null;
  let deleted = null;
  let visibleCount = 20;
  let unsaved = [];
  let scramble = "";

  const records = () => solvesFor([entry], api.sessions);
  const active = () =>
    ["running", "inspecting"].includes(phase) ||
    (phase === "preparing" && previousPhase === "inspecting");

  function newScramble() {
    scramble =
      cube.scrambleMode === "random"
        ? puzzle.scramble()
        : cube.scrambleMode === "fixed"
          ? cube.setup
          : "";
    renderScramble();
  }

  function renderScramble() {
    $("[data-scramble]").textContent =
      scramble || "Use your own scramble or start with a solved cube.";
    $("[data-copy-scramble]").hidden = !scramble;
    $("[data-scramble-view]").hidden = !scramble;
    $("[data-scramble-cube]").innerHTML = scramble
      ? puzzle.render(puzzle.apply(puzzle.solved(), scramble))
      : "";
  }

  function setPhase(next) {
    phase = next;
    pad.dataset.state = next === "preparing" && ready ? "ready" : next;
    root
      .querySelector(".rc-timer-panel")
      .classList.toggle("is-running", next === "running");
    $("[data-cancel-solve]").hidden = !(
      next === "running" ||
      next === "inspecting" ||
      (next === "preparing" && previousPhase === "inspecting")
    );
    for (const control of root.querySelectorAll("[data-new-scramble]"))
      control.disabled = next !== "idle";
    if (next === "idle") {
      statusEl.textContent = cube.inspection
        ? "Press and release Space or tap here to start inspection"
        : "Hold Space or press and hold here until green, then release";
    } else if (next === "preparing") {
      statusEl.textContent = ready ? "Release to start" : "Keep holding…";
    } else if (next === "inspecting") {
      statusEl.textContent = "Inspection — hold and release to start solving";
    } else if (next === "running") {
      statusEl.textContent = "Press Space or tap here to stop";
    }
  }

  function stopLoop() {
    if (frame != null) cancelAnimationFrame(frame);
    frame = null;
  }

  function tick() {
    frame = null;
    if (destroyed) return;
    const now = performance.now();
    if (phase === "running") {
      timeEl.textContent = formatTime(now - startedAt);
    } else if (
      phase === "inspecting" ||
      (phase === "preparing" && previousPhase === "inspecting")
    ) {
      const elapsed = (now - inspectionAt) / 1000;
      timeEl.textContent =
        elapsed >= 17
          ? "DNF"
          : elapsed >= 15
            ? "+2"
            : String(Math.floor(elapsed));
    }
    if (
      phase === "running" ||
      phase === "inspecting" ||
      (phase === "preparing" && previousPhase === "inspecting")
    ) {
      frame = requestAnimationFrame(tick);
    }
  }

  function ensureLoop() {
    if (frame == null) frame = requestAnimationFrame(tick);
  }

  function showLastTime() {
    const last = records().at(-1);
    timeEl.textContent = last ? formatTime(effectiveTime(last)) : "0.00";
  }

  function press(source) {
    if (phase === "running") {
      stop();
      return;
    }
    if (phase === "preparing") return;
    previousPhase = phase;
    inputSource = source;
    heldAt = performance.now();
    ready = false;
    setPhase("preparing");
    clearTimeout(readyTimer);
    readyTimer = setTimeout(() => {
      if (phase !== "preparing") return;
      ready = true;
      setPhase("preparing");
    }, 300);
  }

  function release(source) {
    if (phase !== "preparing" || inputSource !== source) return;
    clearTimeout(readyTimer);
    inputSource = null;
    const now = performance.now();
    if (ready || now - heldAt >= 300) {
      inspectionMs = previousPhase === "inspecting" ? now - inspectionAt : 0;
      startedAt = now;
      startedDate = dateNow();
      interrupted = false;
      timeEl.textContent = "0.00";
      setPhase("running");
      ensureLoop();
    } else if (previousPhase === "inspecting") {
      setPhase("inspecting");
      ensureLoop();
    } else if (cube.inspection) {
      inspectionAt = now;
      timeEl.textContent = "0";
      setPhase("inspecting");
      ensureLoop();
    } else {
      setPhase("idle");
    }
  }

  function cancelPreparation() {
    if (phase !== "preparing") return;
    clearTimeout(readyTimer);
    inputSource = null;
    setPhase(previousPhase === "inspecting" ? "inspecting" : "idle");
  }

  function cancel() {
    clearTimeout(readyTimer);
    stopLoop();
    inputSource = null;
    setPhase("idle");
    showLastTime();
  }

  function makeSession(durationMs, fields = {}) {
    const now = dateNow();
    return {
      id: uid(),
      challengeId: entry.challengeId,
      moduleId: "rubiks-cube",
      systemId: "rubiks-cube",
      entryId: entry.id,
      kind: "cube-solve",
      puzzle: puzzle.id,
      method: cube.method || "",
      scrambleMode: cube.scrambleMode,
      startedAt: now,
      completedAt: now,
      status: "completed",
      durationMs,
      durationSeconds: durationMs / 1000,
      penalty: "",
      scramble: "",
      note: "",
      source: "timer",
      ...fields,
    };
  }

  async function persistSolves(list) {
    try {
      await save(api, { sessions: list });
      unsaved = unsaved.filter((s) => !list.some((saved) => saved.id === s.id));
    } catch (error) {
      for (const s of list)
        if (!unsaved.some((u) => u.id === s.id)) unsaved.push(s);
      api.context.ui.showToast(
        error.message || "Could not save the solve.",
        "error",
      );
    }
    if (!destroyed) renderHistory();
  }

  function stop() {
    if (phase !== "running") return;
    const durationMs = Math.max(1, Math.round(performance.now() - startedAt));
    stopLoop();
    inputSource = null;
    const penalty =
      inspectionMs >= 17000 ? "DNF" : inspectionMs >= 15000 ? "+2" : "";
    const session = makeSession(durationMs, {
      startedAt: startedDate,
      scramble,
      penalty,
      inspectionMs: Math.round(inspectionMs),
      interrupted,
    });
    lastId = session.id;
    timeEl.textContent = formatTime(effectiveTime(session));
    setPhase("idle");
    newScramble();
    persistSolves([session]);
  }

  function penaltySelect(s) {
    return `<select data-penalty="${esc(s.id)}" aria-label="Penalty">${[
      ["", "No penalty"],
      ["+2", "+2 seconds"],
      ["DNF", "DNF"],
    ]
      .map(
        ([value, label]) =>
          `<option value="${value}" ${(s.penalty || "") === value ? "selected" : ""}>${label}</option>`,
      )
      .join("")}</select>`;
  }

  function chart(list) {
    const recent = list.slice(-20);
    if (recent.length < 2) return "";
    const finite = recent.map(effectiveTime).filter(Number.isFinite);
    if (!finite.length) return "";
    const max = Math.max(...finite);
    const min = Math.min(...finite);
    const range = Math.max(1, max - min);
    let segments = [];
    let current = [];
    recent.forEach((s, i) => {
      const value = effectiveTime(s);
      if (!Number.isFinite(value)) {
        if (current.length) segments.push(current);
        current = [];
        return;
      }
      current.push([
        12 + (i * 376) / (recent.length - 1),
        88 - ((value - min) / range) * 72,
        s,
      ]);
    });
    if (current.length) segments.push(current);
    return `<div class="rc-chart"><div class="small-muted">Recent solve times</div><svg viewBox="0 0 400 100" role="img" aria-label="Chart of recent solve times">
      ${segments.map((seg) => `<polyline points="${seg.map(([x, y]) => `${x},${y}`).join(" ")}" fill="none" stroke="currentColor" stroke-width="2"/>${seg.map(([x, y, s]) => `<circle cx="${x}" cy="${y}" r="3" fill="currentColor"><title>${formatTime(effectiveTime(s))}</title></circle>`).join("")}`).join("")}
    </svg></div>`;
  }

  function renderHistory() {
    if (destroyed) return;
    const list = records();
    $("[data-stats]").innerHTML = [
      ["Solves", list.length],
      ["Best", formatTime(best(list))],
      ["Average of 5", formatTime(average(list, 5))],
      ["Average of 12", formatTime(average(list, 12))],
      ["Mean", formatTime(mean(list))],
    ]
      .map(
        ([label, value]) =>
          `<div><span>${label}</span><strong>${value}</strong></div>`,
      )
      .join("");
    $("[data-chart]").innerHTML = chart(list);

    const last = list.find((s) => s.id === lastId);
    $("[data-last-solve]").innerHTML = last
      ? `<div class="rc-last"><strong>Last solve: ${formatTime(effectiveTime(last))}</strong>${last.interrupted ? '<span class="small-muted">Interrupted</span>' : ""}
          ${penaltySelect(last)}
          <button type="button" class="button button-quiet button-small" data-note="${esc(last.id)}">${last.note ? "Edit note" : "Add note"}</button>
          <button type="button" class="button button-quiet button-small" data-delete-solve="${esc(last.id)}">Delete</button>
          ${last.note ? `<p class="rc-last-note">${esc(last.note)}</p>` : ""}
        </div>`
      : "";

    const reversed = list.map((s, i) => ({ s, number: i + 1 })).reverse();
    $("[data-history]").innerHTML = list.length
      ? `<ol class="rc-history-list">${reversed
          .slice(0, visibleCount)
          .map(
            ({ s, number }) => `<li><details>
              <summary><span class="small-muted">#${number}</span><strong>${formatTime(effectiveTime(s))}</strong><span class="rc-history-note">${esc(s.note || (s.interrupted ? "Interrupted" : ""))}</span></summary>
              <div class="rc-history-detail">
                <p class="small-muted">${esc(new Date(s.completedAt).toLocaleString())}${s.source === "manual" ? " · Manual entry" : s.source === "import" ? " · Imported" : ""}</p>
                <p><strong>Scramble:</strong> <span class="rc-mono">${esc(s.scramble || "None recorded")}</span></p>
                ${s.note ? `<p class="rc-text">${esc(s.note)}</p>` : ""}
                <div class="rc-controls">${penaltySelect(s)}
                  <button type="button" class="button button-quiet button-small" data-note="${esc(s.id)}">${s.note ? "Edit note" : "Add note"}</button>
                  <button type="button" class="button button-quiet button-small" data-delete-solve="${esc(s.id)}">Delete</button>
                </div>
              </div>
            </details></li>`,
          )
          .join(
            "",
          )}</ol>${list.length > visibleCount ? '<button type="button" class="button button-secondary button-small" data-more>Show more solves</button>' : ""}`
      : '<p class="small-muted">Your completed solves will be saved here automatically.</p>';

    $("[data-undo-delete]").innerHTML = deleted
      ? '<div class="rc-undo">Solve deleted. <button type="button" class="button button-quiet button-small" data-restore-solve>Undo</button></div>'
      : "";
    $("[data-save-error]").innerHTML = unsaved.length
      ? `<div class="form-error" role="alert">Some solves could not be saved. <button type="button" class="button button-secondary button-small" data-retry-save>Retry saving</button></div>`
      : "";
  }

  async function updateSolve(id, changes) {
    const session = api.sessions.find((s) => s.id === id);
    if (!session) return;
    await save(api, { sessions: [{ ...session, ...changes }] });
    if (!destroyed) {
      renderHistory();
      if (phase === "idle") showLastTime();
    }
  }

  function editNote(id) {
    const session = api.sessions.find((s) => s.id === id);
    if (!session) return;
    const ui = api.context.ui;
    const body = ui.openDialog({
      title: "Solve note",
      body: `<form class="challenge-form"><label class="field"><span>Note</span><textarea name="note" rows="4">${esc(session.note || "")}</textarea></label><div class="form-error" data-error></div><div class="dialog-actions"><button type="button" class="button button-quiet" data-cancel>Cancel</button><button class="button button-primary" type="submit">Save note</button></div></form>`,
    });
    body.classList.add("general-learning");
    body.querySelector("[data-cancel]").onclick = ui.closeDialog;
    body.querySelector("form").onsubmit = async (event) => {
      event.preventDefault();
      try {
        await updateSolve(id, {
          note: event.currentTarget.elements.note.value.trim(),
        });
        ui.closeDialog();
      } catch (error) {
        body.querySelector("[data-error]").textContent = error.message;
      }
    };
  }

  listen(document, "keydown", (event) => {
    if (destroyed || !root.isConnected) return;
    if (document.querySelector("#modal-root .dialog, .floating-menu")) return;
    if (event.key === "Escape" && phase !== "idle") {
      event.preventDefault();
      cancel();
      return;
    }
    if (event.code !== "Space" && event.key !== " ") return;
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    if (phase !== "running") {
      if (editable(event.target)) return;
      const control = event.target.closest?.(
        'button, a, summary, [role="button"]',
      );
      if (control && control !== pad) return;
    } else if (editable(event.target)) return;
    event.preventDefault();
    if (event.repeat) return;
    press("keyboard");
  });

  listen(document, "keyup", (event) => {
    if (event.code !== "Space" && event.key !== " ") return;
    if (inputSource === "keyboard") {
      event.preventDefault();
      release("keyboard");
    }
  });

  listen(pad, "pointerdown", (event) => {
    if (event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    pad.focus({ preventScroll: true });
    pad.setPointerCapture?.(event.pointerId);
    press("pointer");
  });
  listen(pad, "pointerup", (event) => {
    event.preventDefault();
    release("pointer");
  });
  listen(pad, "pointercancel", cancelPreparation);
  listen(pad, "contextmenu", (event) => event.preventDefault());

  listen(window, "blur", cancelPreparation);
  listen(document, "visibilitychange", () => {
    if (document.visibilityState !== "hidden") return;
    cancelPreparation();
    if (phase === "running") interrupted = true;
  });
  listen(window, "beforeunload", (event) => {
    if (active() || unsaved.length) {
      event.preventDefault();
      event.returnValue = "";
    }
  });

  listen(root, "change", async (event) => {
    const select = event.target.closest("[data-penalty]");
    if (!select) return;
    try {
      await updateSolve(select.dataset.penalty, { penalty: select.value });
      select.blur();
    } catch (error) {
      api.context.ui.showToast(error.message, "error");
      renderHistory();
    }
  });

  listen(root, "click", async (event) => {
    const target = event.target.closest("button");
    if (!target) return;
    try {
      if (target.matches("[data-new-scramble]")) {
        if (phase === "idle") newScramble();
      } else if (target.matches("[data-copy-scramble]")) {
        await navigator.clipboard.writeText(scramble);
        api.context.ui.showToast("Scramble copied.");
      } else if (target.matches("[data-cancel-solve]")) {
        cancel();
      } else if (target.matches("[data-note]")) {
        editNote(target.dataset.note);
      } else if (target.matches("[data-delete-solve]")) {
        const session = api.sessions.find(
          (s) => s.id === target.dataset.deleteSolve,
        );
        if (!session) return;
        await save(api, {}, { sessions: [session.id] });
        deleted = session;
        renderHistory();
        if (phase === "idle") showLastTime();
      } else if (target.matches("[data-restore-solve]")) {
        if (deleted) {
          await save(api, { sessions: [deleted] });
          deleted = null;
          renderHistory();
          if (phase === "idle") showLastTime();
        }
      } else if (target.matches("[data-more]")) {
        visibleCount += 20;
        renderHistory();
      } else if (target.matches("[data-retry-save]")) {
        await persistSolves([...unsaved]);
      } else if (target.matches("[data-history-template]")) {
        const blob = new Blob(["Time,Penalty,Scramble,Note\r\n"], {
          type: "text/csv",
        });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = "rubiks-cube-solve-times.csv";
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch (error) {
      api.context.ui.showToast(
        error.message || "Could not complete this action.",
        "error",
      );
    }
  });

  listen($("[data-manual-form]"), "submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const error = $("[data-manual-error]");
    error.textContent = "";
    try {
      const durationMs = parseTime(form.elements.time.value);
      const session = makeSession(durationMs, {
        source: "manual",
        note: form.elements.note.value.trim(),
      });
      await save(api, { sessions: [session] });
      lastId = session.id;
      form.reset();
      renderHistory();
      if (phase === "idle") showLastTime();
      api.context.ui.showToast("Time saved.");
    } catch (err) {
      error.textContent = err.message;
    }
  });

  listen($("[data-history-file]"), "change", async (event) => {
    const input = event.currentTarget;
    const preview = $("[data-history-import]");
    preview.innerHTML = "";
    try {
      const file = input.files[0];
      if (!file) return;
      if (file.size > 5 * 1024 * 1024)
        throw new Error("Choose a CSV file smaller than 5 MB.");
      const rows = parseCSV(await file.text());
      if (rows.length < 2)
        throw new Error("The CSV file contains no solve times.");
      const headers = rows[0].map((h) => h.trim().toLowerCase());
      if (!headers.includes("time"))
        throw new Error("The first row must include a Time column.");
      if (rows.length > 10001)
        throw new Error("Import at most 10,000 solve times at once.");
      const base = Date.now();
      const sessions = rows.slice(1).map((row, i) => {
        const get = (name) => String(row[headers.indexOf(name)] ?? "").trim();
        try {
          const durationMs = parseTime(get("time"));
          const penalty = get("penalty").toUpperCase();
          if (!["", "+2", "DNF"].includes(penalty))
            throw new Error("Penalty must be +2, DNF, or empty.");
          const importedScramble = puzzle.normalize(get("scramble"));
          const date = new Date(base + i).toISOString();
          return makeSession(durationMs, {
            startedAt: date,
            completedAt: date,
            penalty,
            scramble: importedScramble,
            note: get("note"),
            source: "import",
          });
        } catch (error) {
          throw new Error(`Row ${i + 2}: ${error.message}`);
        }
      });
      preview.innerHTML = `<p>${sessions.length} solve time${sessions.length === 1 ? "" : "s"} ready to import.</p>
        <p class="small-muted">${sessions
          .slice(0, 10)
          .map((s) => formatTime(effectiveTime(s)))
          .join(" · ")}${sessions.length > 10 ? " …" : ""}</p>
        <button type="button" class="button button-primary button-small" data-commit-history>Import solve times</button>`;
      preview.querySelector("[data-commit-history]").onclick = async (e) => {
        const button = e.currentTarget;
        button.disabled = true;
        try {
          await save(api, { sessions });
          lastId = sessions.at(-1).id;
          preview.innerHTML = "";
          input.value = "";
          renderHistory();
          if (phase === "idle") showLastTime();
          api.context.ui.showToast(`${sessions.length} solve times imported.`);
        } catch (error) {
          button.disabled = false;
          api.context.ui.showToast(error.message, "error");
        }
      };
    } catch (error) {
      preview.innerHTML = `<p class="form-error" role="alert">${esc(error.message)}</p>`;
    }
  });

  newScramble();
  setPhase("idle");
  showLastTime();
  renderHistory();

  return {
    isActive: active,
    cancel,
    hasUnsaved: () => unsaved.length > 0,
    destroy() {
      destroyed = true;
      clearTimeout(readyTimer);
      stopLoop();
      controller.abort();
    },
  };
}
