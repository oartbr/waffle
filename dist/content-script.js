// src/content-script.ts
function normalizeId(value) {
  return value.trim().toLowerCase().replace(/\s+/g, "-");
}
var INVALID_NAMES = /* @__PURE__ */ new Set([
  "business account",
  "business account info",
  "click here for contact info",
  "clique aqui para info de contato"
]);
function isValidName(value) {
  if (!value) {
    return false;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return false;
  }
  if (INVALID_NAMES.has(trimmed.toLowerCase())) {
    return false;
  }
  if (/^\(\d+\)$/.test(trimmed)) {
    return false;
  }
  return true;
}
function isLikelyParticipantsList(value) {
  if (!value) {
    return false;
  }
  const lower = value.toLowerCase();
  return lower.includes("you") || lower.includes("voce") || value.includes(",");
}
function extractParticipantId(element) {
  const container = element.closest("[data-id]") || element.closest("[data-userjid]") || element.closest("[data-participant-id]");
  if (container instanceof HTMLElement) {
    return container.getAttribute("data-userjid") || container.getAttribute("data-participant-id") || container.getAttribute("data-id");
  }
  return null;
}
function getHeaderTitle() {
  const headerTitle = document.querySelector("header span[title]") || document.querySelector('header [data-testid="conversation-info-header"] span[title]');
  if (headerTitle instanceof HTMLSpanElement) {
    const title2 = headerTitle.getAttribute("title")?.trim() ?? null;
    return isValidName(title2) ? title2 : null;
  }
  const title = document.title.replace("WhatsApp", "").trim();
  return isValidName(title) ? title : null;
}
function getSelectedChatElement() {
  return document.querySelector('[aria-selected="true"][data-id]') || document.querySelector('[aria-selected="true"][data-userjid]') || document.querySelector('[aria-selected="true"][data-participant-id]') || document.querySelector('[aria-selected="true"]');
}
function getSelectedChatId() {
  const selected = getSelectedChatElement();
  if (!(selected instanceof HTMLElement)) {
    return null;
  }
  const container = selected.closest("[data-userjid]") || selected.closest("[data-participant-id]") || selected.closest("[data-id]") || selected;
  if (!(container instanceof HTMLElement)) {
    return null;
  }
  return container.getAttribute("data-userjid") || container.getAttribute("data-participant-id") || container.getAttribute("data-id");
}
function getSelectedChatName() {
  const selected = getSelectedChatElement();
  if (!(selected instanceof HTMLElement)) {
    return null;
  }
  const candidate = selected.querySelector("span[title]") || selected.querySelector("[aria-label]");
  if (candidate instanceof HTMLElement) {
    const title = candidate.getAttribute("title") || candidate.getAttribute("aria-label");
    if (isValidName(title)) {
      return title?.trim() ?? null;
    }
  }
  return null;
}
function getChatContext() {
  const headerName = getHeaderTitle();
  const selectedName = getSelectedChatName();
  const name = headerName || selectedName || null;
  const selectedId = getSelectedChatId();
  const id = selectedId || (name && !isLikelyParticipantsList(name) ? normalizeId(name) : null);
  const isGroup = Boolean(
    document.querySelector('[data-testid="default-group"]') || document.querySelector('[data-testid="group"]') || document.querySelector('[data-testid="group-info-drawer"]')
  );
  const debug = {
    headerName,
    selectedName,
    name,
    id,
    isGroup,
    documentTitle: document.title,
    selectedChatId: getSelectedChatId()
  };
  console.log("Waffle chat context:", debug);
  return { id, name, isGroup };
}
function getComposeInput() {
  return document.querySelector(
    '[data-testid="conversation-compose-box-input"] [contenteditable="true"]'
  ) || document.querySelector('footer [contenteditable="true"][data-tab]') || document.querySelector('footer [contenteditable="true"]');
}
function getTypingText() {
  const input = getComposeInput();
  const _ln = "\n";
  if (!(input instanceof HTMLElement)) {
    return "";
  }
  const html = input.innerHTML || "";
  if (html) {
    const withBreaks = html.replace(/<br\s*\/?>/gi, _ln).replace(/<\/div>\s*<div>/gi, _ln).replace(/<\/p>\s*<p>/gi, _ln).replace(/<\/span>\s*<span[^>]*>/gi, _ln).replace(/<[^>]+>/g, "");
    return withBreaks.trim();
  }
  return input.innerText?.trim() ?? "";
}
function setTypingText(text) {
  const input = getComposeInput();
  if (!(input instanceof HTMLElement)) {
    return { ok: false, error: "Campo de digitacao nao encontrado." };
  }
  input.focus();
  const selection = window.getSelection();
  if (selection) {
    selection.removeAllRanges();
    const range = document.createRange();
    range.selectNodeContents(input);
    selection.addRange(range);
    document.execCommand("delete");
  }
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  let inserted = true;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (!document.execCommand("insertText", false, line)) {
      inserted = false;
      break;
    }
    if (index < lines.length - 1) {
      if (!document.execCommand("insertLineBreak")) {
        document.execCommand("insertParagraph");
      }
    }
  }
  if (!inserted) {
    const escaped = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\r\n/g, "\n").replace(/\n/g, "<br>");
    if (!document.execCommand("insertHTML", false, escaped)) {
      input.innerHTML = escaped;
      input.dispatchEvent(new InputEvent("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }
  const current = input.textContent?.replace(/\r\n/g, "\n").trim() ?? "";
  if (current !== text.replace(/\r\n/g, "\n").trim()) {
    return { ok: false, error: "Nao foi possivel aplicar o template." };
  }
  return { ok: true };
}
function getGroupParticipants() {
  const groupName = getHeaderTitle();
  const panel = document.querySelector('[data-testid="group-info-drawer"]') || document.querySelector('div[role="dialog"]');
  const participantsById = /* @__PURE__ */ new Map();
  if (panel) {
    const titleSpans = panel.querySelectorAll("span[title]");
    titleSpans.forEach((span) => {
      if (span instanceof HTMLSpanElement) {
        const name = span.getAttribute("title")?.trim();
        if (isValidName(name)) {
          const rawId = extractParticipantId(span);
          const id = rawId ? rawId.trim() : normalizeId(name ?? "");
          participantsById.set(id, name ?? "");
        }
      }
    });
  }
  const participants = Array.from(participantsById.entries()).filter(([, name]) => name !== groupName).map(([id, name]) => ({ id, name }));
  return { groupName, participants };
}
chrome.runtime.onMessage.addListener(
  (message, _sender, sendResponse) => {
    if (message?.type === "getChatContext") {
      sendResponse(getChatContext());
      return true;
    }
    if (message?.type === "getGroupParticipants") {
      sendResponse(getGroupParticipants());
      return true;
    }
    if (message?.type === "getTypingText") {
      sendResponse(getTypingText());
      return true;
    }
    if (message?.type === "setTypingText") {
      sendResponse(setTypingText(message.text ?? ""));
      return true;
    }
    return false;
  }
);
//# sourceMappingURL=content-script.js.map
