import { escapeHtml } from "./utils.js";

export function inputField(
  label,
  name,
  value = "",
  { type = "text", required = false, hint = "", placeholder = "" } = {},
) {
  return `<label class="field"><span>${escapeHtml(label)}${required ? ' <b class="required-mark">*</b>' : ""}</span><input name="${name}" type="${type}" value="${escapeHtml(value)}" ${required ? "required" : ""} placeholder="${escapeHtml(placeholder)}">${hint ? `<small>${escapeHtml(hint)}</small>` : ""}</label>`;
}

export function textArea(
  label,
  name,
  value = "",
  { required = false, rows = 5, hint = "", placeholder = "" } = {},
) {
  return `<label class="field"><span>${escapeHtml(label)}${required ? ' <b class="required-mark">*</b>' : ""}</span><textarea name="${name}" rows="${rows}" ${required ? "required" : ""} placeholder="${escapeHtml(placeholder)}">${escapeHtml(value)}</textarea>${hint ? `<small>${escapeHtml(hint)}</small>` : ""}</label>`;
}

export function selectField(
  label,
  name,
  value = "white",
  options = [
    ["white", "White"],
    ["black", "Black"],
  ],
  hint = "",
) {
  return `<label class="field"><span>${escapeHtml(label)}</span><select name="${name}">${options.map(([key, title]) => `<option value="${key}" ${String(value).toLowerCase() === key ? "selected" : ""}>${escapeHtml(title)}</option>`).join("")}</select>${hint ? `<small>${escapeHtml(hint)}</small>` : ""}</label>`;
}
