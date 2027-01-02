export function uid() {
  return (
    globalThis.crypto?.randomUUID?.() ??
    `id-${Date.now()}-${Math.random().toString(16).slice(2)}`
  );
}

export function escapeHtml(value = "") {
  return String(value).replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[char],
  );
}

export function plainText(html = "") {
  const node = document.createElement("div");
  node.innerHTML = html;
  return (node.textContent || "").replace(/\s+/g, " ").trim();
}

export function naturalCompare(a, b) {
  return String(a || "").localeCompare(String(b || ""), undefined, {
    numeric: true,
    sensitivity: "base",
  });
}

export function sortEntries(entries, mode = "manual") {
  const copy = [...entries];
  if (mode === "original")
    return copy.sort((a, b) => {
      const createdDiff =
        (Date.parse(a.createdAt || "") || 0) -
        (Date.parse(b.createdAt || "") || 0);
      return (
        createdDiff ||
        (a.originalOrder ?? a.sortOrder ?? 0) -
          (b.originalOrder ?? b.sortOrder ?? 0) ||
        naturalCompare(a.title, b.title)
      );
    });
  if (mode === "title-asc")
    return copy.sort((a, b) => naturalCompare(a.title, b.title));
  if (mode === "title-desc")
    return copy.sort((a, b) => naturalCompare(b.title, a.title));
  if (mode === "modified-newest")
    return copy.sort((a, b) =>
      (b.updatedAt || "").localeCompare(a.updatedAt || ""),
    );
  if (mode === "modified-oldest")
    return copy.sort((a, b) =>
      (a.updatedAt || "").localeCompare(b.updatedAt || ""),
    );
  return copy.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
}

export function formatDate(value) {
  if (!value) return "";
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.valueOf())
    ? ""
    : new Intl.DateTimeFormat(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      }).format(date);
}

export function formatDuration(seconds = 0) {
  const total = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  const remainder = total % 60;
  return minutes ? `${minutes}m ${remainder}s` : `${remainder}s`;
}

export function startOfDayStamp() {
  const d = new Date();
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
}

export function safeFilename(value = "learnium-2") {
  return (
    String(value)
      .normalize("NFKD")
      .replace(/[^a-z0-9-_]+/gi, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "learnium-2"
  );
}

export function sanitizeRichText(html = "") {
  const parser = new DOMParser();
  const doc = parser.parseFromString(String(html), "text/html");

  const allowed = new Set([
    "P",
    "BR",
    "STRONG",
    "B",
    "EM",
    "I",
    "U",
    "H2",
    "H3",
    "H4",
    "UL",
    "OL",
    "LI",
    "A",
    "BLOCKQUOTE",
    "IMG",
    "MARK",
    "PRE",
    "CODE",
    "TABLE",
    "THEAD",
    "TBODY",
    "TFOOT",
    "TR",
    "TH",
    "TD",
    "CAPTION",
    "SPAN",
    "DIV",
  ]);
  const highlightColours = new Set(["yellow", "green", "pink", "blue"]);
  const textColours = new Set(["ink", "navy", "green", "red", "muted"]);
  const textFonts = new Set(["serif", "sans", "mono"]);
  const alignments = new Set(["left", "center", "right", "justify"]);
  const imageWidths = new Set(["25", "50", "75", "100"]);
  const imageAlignments = new Set(["left", "center", "right"]);

    const flattenCode = (pre) => {
    pre.querySelectorAll("button, .code-copy-button, .reading-comment-icon, .reading-comment-plate").forEach((node) => node.remove());
    const walker = doc.createTreeWalker(pre, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    const parts = [];
    let node = walker.nextNode();
    while (node) {
      if (node.nodeType === Node.TEXT_NODE) parts.push(node.textContent || "");
      else if (node.tagName === "BR") parts.push("\n");
      else if (["P", "DIV", "LI"].includes(node.tagName) && parts.length && !String(parts.at(-1)).endsWith("\n")) parts.push("\n");
      node = walker.nextNode();
    }
    const code = doc.createElement("code");
    const lines = parts.join("").replace(/\n+$/g, "").split("\n");
    lines.forEach((line, index) => {
      if (index) code.append(doc.createElement("br"));
      code.append(doc.createTextNode(line));
    });
    pre.replaceChildren(code);
    [...pre.attributes].forEach((attr) => pre.removeAttribute(attr.name));
    pre.setAttribute("class", "rich-code");
  };

  const cleanNode = (node) => {
    [...node.childNodes].forEach((child) => {
      if (child.nodeType === Node.ELEMENT_NODE) {
        if (child.classList?.contains("reading-comment-icon") || child.classList?.contains("reading-comment-plate") || child.classList?.contains("code-copy-button") || child.classList?.contains("heading-number")) {
          child.remove();
          return;
        }
        if (child.classList?.contains("reading-comment-host")) {
          child.replaceWith(...child.childNodes);
          return;
        }
        if (!allowed.has(child.tagName)) {
          child.replaceWith(...child.childNodes);
          return;
        }

        if (child.tagName === "PRE") {
          flattenCode(child);
          return;
        }

        if (child.tagName === "CODE") {
          if (child.parentElement?.tagName !== "PRE") {
            const pre = doc.createElement("pre");
            child.replaceWith(pre);
            pre.append(child);
            flattenCode(pre);
            return;
          }
          [...child.attributes].forEach((attr) => child.removeAttribute(attr.name));
          cleanNode(child);
          return;
        }

        if (child.tagName === "MARK") {
          const colour = highlightColours.has(child.getAttribute("data-highlight"))
            ? child.getAttribute("data-highlight")
            : "yellow";
          const comment = String(child.getAttribute("data-comment") || "")
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 240);
          [...child.attributes].forEach((attr) => child.removeAttribute(attr.name));
          child.setAttribute("data-highlight", colour);
          if (comment) child.setAttribute("data-comment", comment);
          cleanNode(child);
          [...child.querySelectorAll("pre")].forEach((pre) => child.after(pre));
          return;
        }

        // Handle images separately
        if (child.tagName === "IMG") {
          const src = child.getAttribute("src") || "";

          const safeImage = /^data:image\/(png|jpeg|gif|webp);base64,/i.test(
            src,
          );

          if (!safeImage) {
            child.remove();
            return;
          }

          const alt = child.getAttribute("alt") || "";
          const width = child.getAttribute("data-width") || "";
          const align = child.getAttribute("data-align") || "";

          [...child.attributes].forEach((attr) => {
            child.removeAttribute(attr.name);
          });

          child.setAttribute("src", src);
          child.setAttribute("alt", alt);
          if (imageWidths.has(width)) child.setAttribute("data-width", width);
          if (imageAlignments.has(align)) child.setAttribute("data-align", align);

          return;
        }

        if (child.tagName === "DIV") {
          const columns = child.getAttribute("data-columns") === "2" || child.classList.contains("rich-columns");
          if (!columns) {
            child.replaceWith(...child.childNodes);
            return;
          }
          [...child.attributes].forEach((attr) => child.removeAttribute(attr.name));
          child.setAttribute("class", "rich-columns");
          child.setAttribute("data-columns", "2");
          cleanNode(child);
          return;
        }

        if (child.tagName === "SPAN") {
          const colour = textColours.has(child.getAttribute("data-colour")) ? child.getAttribute("data-colour") : "";
          const font = textFonts.has(child.getAttribute("data-font")) ? child.getAttribute("data-font") : "";
          if (!colour && !font) {
            child.replaceWith(...child.childNodes);
            return;
          }
          [...child.attributes].forEach((attr) => child.removeAttribute(attr.name));
          if (colour) child.setAttribute("data-colour", colour);
          if (font) child.setAttribute("data-font", font);
          cleanNode(child);
          return;
        }

        // Handle other elements
        const align = child.getAttribute("data-align") || "";
        const spacing = child.getAttribute("data-spacing") || "";
        const colspan = child.getAttribute("colspan") || "";
        const rowspan = child.getAttribute("rowspan") || "";
        [...child.attributes].forEach((attr) => {
          if (child.tagName === "A" && attr.name === "href") {
            try {
              const url = new URL(attr.value, window.location.href);

              if (!["http:", "https:", "mailto:"].includes(url.protocol)) {
                child.removeAttribute(attr.name);
              }
            } catch {
              child.removeAttribute(attr.name);
            }
          } else if (attr.name !== "href") {
            child.removeAttribute(attr.name);
          }
        });
        if (["P", "H2", "H3", "H4", "BLOCKQUOTE"].includes(child.tagName)) {
          if (alignments.has(align)) child.setAttribute("data-align", align);
          if (spacing === "open") child.setAttribute("data-spacing", "open");
        }
        if (child.tagName === "TABLE") child.setAttribute("class", "rich-table");
        if (["TD", "TH"].includes(child.tagName)) {
          if (/^[1-9]\d?$/.test(colspan)) child.setAttribute("colspan", colspan);
          if (/^[1-9]\d?$/.test(rowspan)) child.setAttribute("rowspan", rowspan);
        }

        if (child.tagName === "A") {
          child.setAttribute("target", "_blank");
          child.setAttribute("rel", "noopener noreferrer");
        }

        cleanNode(child);
      } else if (child.nodeType !== Node.TEXT_NODE) {
        child.remove();
      }
    });
  };

  cleanNode(doc.body);

  return doc.body.innerHTML;
}

export function countDirect(entries) {
  return {
    complete: entries.filter((entry) => entry.completed).length,
    total: entries.length,
  };
}

export function active(items) { return items.filter((item) => !item.deletedAt); }
export function dateNow() { return new Date().toISOString(); }
export function nextOrder(items, field) {
  return items.reduce((max, item, index) => Math.max(max, Number.isFinite(item[field]) ? item[field] : index), -1) + 1;
}

export function autoScrollDuringDrag(event) {
  const edge = 72;
  const y = event.clientY;
  const height = window.innerHeight;
  if (y < edge) window.scrollBy(0, -Math.max(7, Math.ceil((edge - y) / 3)));
  else if (y > height - edge) window.scrollBy(0, Math.max(7, Math.ceil((y - (height - edge)) / 3)));
}
