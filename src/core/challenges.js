import { closeDialog, openDialog, showToast } from "./dom.js";
import { inputField, textArea, selectField } from "./form-fields.js";
import { bindCategoryField, challengeClassificationFields } from "./challenge-filters.js";
import { CATEGORY_LIMIT, categoryKey, findCategory } from "./categories.js";
import { listDisciplines, listModules, getModule, unavailableDisciplineMessage } from "./modules.js";

// `imported` pre-fills the form: { values, notice, contents }.
export function showCreateChallengeForm(onSave, categories = [], imported = null) {
  const values = imported?.values || {};
  const disciplines = listDisciplines();
  const defaultId = getModule("general-learning") ? "general-learning" : listModules()[0]?.id || disciplines[0].id;
  const startId = values.moduleId || defaultId;
  const body = openDialog({
    title: "Create a challenge",
    wide: Boolean(imported),
    body: `<form class="challenge-form">${imported?.notice || ""}
    <div class="form-grid">
      ${selectField("Discipline", "moduleId", startId, disciplines.map((discipline) => [discipline.id, discipline.available ? discipline.name : `${discipline.name} (under development)`]))}
      ${inputField("Challenge name", "title", values.title || "", { required: true, placeholder: "For example, Learning Challenge 2027" })}
      ${inputField("Main objective", "objective", values.objective || "", { placeholder: "Optional" })}
      ${inputField("Start date", "startDate", values.startDate || "", { type: "date" })}
      ${inputField("Target date", "targetDate", values.targetDate || "", { type: "date" })}
      ${challengeClassificationFields(values, categories)}
      <div class="full-width">${textArea("Description", "description", values.description || "", { rows: imported ? 2 : 3 })}</div>
    </div>${imported?.contents || ""}<div class="form-error" data-form-error role="alert"></div>
    <div class="dialog-actions"><button type="button" class="button button-quiet" data-cancel>Cancel</button><button type="submit" class="button button-primary"${imported ? " data-import-save" : ""}>Create challenge</button></div>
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
  if (imported) {
    discipline.disabled = true;
    const category = String(values.category || "").trim().slice(0, CATEGORY_LIMIT);
    if (category && categoryKey(category) !== "uncategorised" && !findCategory(categories, category)) {
      form.elements.categoryChoice.value = "new";
      form.querySelector("[data-new-category]").hidden = false;
      form.elements.newCategory.required = true;
      form.elements.newCategory.value = category;
    }
  }
  body.querySelector("[data-cancel]").addEventListener("click", closeDialog);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = new FormData(form);
    const payload = Object.fromEntries(data.entries());
    if (imported) payload.moduleId = startId;
    const submit = form.querySelector("[type=submit]");
    if (submit.disabled) return;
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
      submit.disabled = true;
      await onSave({ ...payload, category: readCategory(), title: payload.title.trim() });
      closeDialog();
    } catch (error) {
      submit.disabled = false;
      errorBox.textContent = error.message;
    }
  });
}
