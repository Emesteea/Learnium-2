import { closeDialog, openDialog, showToast } from "./dom.js";
import { inputField, textArea, selectField } from "./form-fields.js";
import { bindCategoryField, challengeClassificationFields } from "./challenge-filters.js";
import { listDisciplines, listModules, getModule, unavailableDisciplineMessage } from "./modules.js";

export function showCreateChallengeForm(onSave, categories = []) {
  const disciplines = listDisciplines();
  const defaultId = getModule("general-learning") ? "general-learning" : listModules()[0]?.id || disciplines[0].id;
  const body = openDialog({
    title: "Create a challenge",
    body: `<form class="challenge-form">
    <div class="form-grid">
      ${selectField("Discipline", "moduleId", defaultId, disciplines.map((discipline) => [discipline.id, discipline.available ? discipline.name : `${discipline.name} (under development)`]))}
      ${inputField("Challenge name", "title", "", { required: true, placeholder: "For example, Learning Challenge 2027" })}
      ${inputField("Main objective", "objective", "", { placeholder: "Optional" })}
      ${inputField("Start date", "startDate", "", { type: "date" })}
      ${inputField("Target date", "targetDate", "", { type: "date" })}
      ${challengeClassificationFields({}, categories)}
      <div class="full-width">${textArea("Description", "description", "", { rows: 3 })}</div>
    </div><div class="form-error" data-form-error role="alert"></div>
    <div class="dialog-actions"><button type="button" class="button button-quiet" data-cancel>Cancel</button><button type="submit" class="button button-primary">Create challenge</button></div>
  </form>`,
  });
  const form = body.querySelector("form");
  const readCategory = bindCategoryField(form, categories);
  const discipline = form.elements.moduleId;
  const errorBox = body.querySelector("[data-form-error]");
  const updateAvailability = () => {
    // Let unavailable disciplines reach the submit handler even when the title is empty.
    form.noValidate = !getModule(discipline.value);
    errorBox.textContent = "";
  };
  discipline.addEventListener("change", updateAvailability);
  updateAvailability();
  body.querySelector("[data-cancel]").addEventListener("click", closeDialog);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = new FormData(form);
    const payload = Object.fromEntries(data.entries());
    if (!getModule(payload.moduleId)) {
      const message = unavailableDisciplineMessage(payload.moduleId);
      errorBox.textContent = message;
      showToast(message, "info");
      return;
    }
    if (!String(payload.title || "").trim()) {
      errorBox.textContent = "Challenge name is required.";
      return;
    }
    try {
      await onSave({ ...payload, category: readCategory(), title: payload.title.trim() });
      closeDialog();
    } catch (error) {
      errorBox.textContent = error.message;
    }
  });
}
