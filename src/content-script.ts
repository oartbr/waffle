export {};

declare const chrome: any;

type WhatsAppChatContext = {
  id: string | null;
  name: string | null;
  isGroup: boolean;
};

type ActiveContext =
  | {
      kind: "chat";
      platform: "whatsapp" | "instagram";
      url: string;
      isGroup: boolean;
      identity: {
        platformId: string;
        displayName: string | null;
        handle: string | null;
        phoneE164: string | null;
      };
    }
  | {
      kind: "artifact";
      platform: "original";
      url: string;
      artifact: {
        type: "original_profile";
        canonicalUrl: string;
        profileIdOrSlug: string;
        title: string | null;
      };
    }
  | null;

type GroupParticipants = {
  groupName: string | null;
  participants: { id: string; name: string }[];
};

function normalizeId(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, "-");
}

const INVALID_NAMES = new Set([
  "business account",
  "business account info",
  "click here for contact info",
  "clique aqui para info de contato",
]);

function isValidName(value: string | null | undefined) {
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

function isLikelyParticipantsList(value: string | null | undefined) {
  if (!value) {
    return false;
  }
  const lower = value.toLowerCase();
  return lower.includes("you") || lower.includes("voce") || value.includes(",");
}

function extractParticipantId(element: Element) {
  const container =
    element.closest("[data-id]") ||
    element.closest("[data-userjid]") ||
    element.closest("[data-participant-id]");
  if (container instanceof HTMLElement) {
    return (
      container.getAttribute("data-userjid") ||
      container.getAttribute("data-participant-id") ||
      container.getAttribute("data-id")
    );
  }
  return null;
}

function getHeaderTitle() {
  const headerTitle =
    document.querySelector("header span[title]") ||
    document.querySelector('header [data-testid="conversation-info-header"] span[title]');

  if (headerTitle instanceof HTMLSpanElement) {
    const title = headerTitle.getAttribute("title")?.trim() ?? null;
    return isValidName(title) ? title : null;
  }

  const title = document.title.replace("WhatsApp", "").trim();
  return isValidName(title) ? title : null;
}

function getSelectedChatElement() {
  return (
    document.querySelector('[aria-selected="true"][data-id]') ||
    document.querySelector('[aria-selected="true"][data-userjid]') ||
    document.querySelector('[aria-selected="true"][data-participant-id]') ||
    document.querySelector('[aria-selected="true"]')
  );
}

function getSelectedChatId() {
  const selected = getSelectedChatElement();
  if (!(selected instanceof HTMLElement)) {
    return null;
  }

  const container =
    selected.closest("[data-userjid]") ||
    selected.closest("[data-participant-id]") ||
    selected.closest("[data-id]") ||
    selected;

  if (!(container instanceof HTMLElement)) {
    return null;
  }

  return (
    container.getAttribute("data-userjid") ||
    container.getAttribute("data-participant-id") ||
    container.getAttribute("data-id")
  );
}

function getSelectedChatName() {
  const selected = getSelectedChatElement();
  if (!(selected instanceof HTMLElement)) {
    return null;
  }
  const candidate =
    selected.querySelector("span[title]") ||
    selected.querySelector("[aria-label]");
  if (candidate instanceof HTMLElement) {
    const title =
      candidate.getAttribute("title") || candidate.getAttribute("aria-label");
    if (isValidName(title)) {
      return title?.trim() ?? null;
    }
  }
  return null;
}

function getChatContext(): WhatsAppChatContext {
  const headerName = getHeaderTitle();
  const selectedName = getSelectedChatName();
  const name = headerName || selectedName || null;
  const selectedId = getSelectedChatId();
  const id =
    selectedId ||
    (name && !isLikelyParticipantsList(name) ? normalizeId(name) : null);
  const isGroup = Boolean(
    document.querySelector('[data-testid="default-group"]') ||
      document.querySelector('[data-testid="group"]') ||
      document.querySelector('[data-testid="group-info-drawer"]')
  );

  const debug = {
    headerName,
    selectedName,
    name,
    id,
    isGroup,
    documentTitle: document.title,
    selectedChatId: getSelectedChatId(),
  };

  // console.log("Waffle chat context:", debug);

  return { id, name, isGroup };
}

function getInstagramThreadIdFromUrl() {
  const match = window.location.pathname.match(/\/direct\/t\/([^/]+)\/?/i);
  return match?.[1] ?? null;
}

function getInstagramHeaderCandidate() {
  // Instagram frequently changes DOM; keep this heuristic broad but deterministic.
  // Observed: on /direct/t/<id>/ the display name is often in the 2nd <h2>.
  const allH2 = Array.from(document.querySelectorAll("h2")).filter(
    (el): el is HTMLHeadingElement => el instanceof HTMLHeadingElement
  );
  const secondH2 = allH2[1];
  const secondH2Text = secondH2?.textContent?.trim() ?? "";
  if (secondH2 && secondH2Text.length > 1 && secondH2Text.length < 120) {
    return secondH2;
  }

  const candidates = [
    'header a[href^="/"]',
    "header h2",
    "header h1",
    "header span",
    '[role="banner"] a[href^="/"]',
    '[role="banner"] h2',
    '[role="banner"] h1',
  ];
  for (const selector of candidates) {
    const el = document.querySelector(selector);
    if (el instanceof HTMLElement) {
      const text = el.textContent?.trim();
      if (text && text.length > 1 && text.length < 120) {
        return el;
      }
    }
  }

  // Fallback: first reasonable h2.
  const firstReasonableH2 = allH2.find((h2) => {
    const text = h2.textContent?.trim() ?? "";
    return text.length > 1 && text.length < 120;
  });
  return firstReasonableH2 ?? null;
}

function extractInstagramHandleFromLink(el: HTMLElement | null) {
  if (!el) {
    return null;
  }
  const link = el.closest("a[href^='/']") as HTMLAnchorElement | null;
  const href = link?.getAttribute("href") ?? null;
  if (!href) {
    return null;
  }
  const match = href.match(/^\/([A-Za-z0-9._]+)\/?$/);
  return match?.[1] ?? null;
}

function getActiveContextInstagram(): ActiveContext {
  const threadId = getInstagramThreadIdFromUrl();
  if (!threadId) {
    return null;
  }
  const headerEl = getInstagramHeaderCandidate();
  const displayName = headerEl?.textContent?.trim() ?? null;
  const handle = extractInstagramHandleFromLink(headerEl);
  return {
    kind: "chat",
    platform: "instagram",
    url: window.location.href,
    isGroup: false,
    identity: {
      platformId: threadId,
      displayName,
      handle,
      phoneE164: null,
    },
  };
}

function getActiveContextWhatsApp(): ActiveContext {
  const ctx = getChatContext();
  if (!ctx?.name || !ctx.id) {
    return null;
  }
  const digits = ctx.id.replace(/[^\d]/g, "");
  const phoneE164 = digits.length >= 8 ? `+${digits}` : null;
  return {
    kind: "chat",
    platform: "whatsapp",
    url: window.location.href,
    isGroup: ctx.isGroup,
    identity: {
      platformId: ctx.id,
      displayName: ctx.name,
      handle: null,
      phoneE164,
    },
  };
}

function getActiveContextOriginalProfile(): ActiveContext {
  const host = window.location.host.toLowerCase();
  if (!host.includes("original.art.br")) {
    return null;
  }
  const canonicalUrl = `${window.location.origin}${window.location.pathname}`;
  const parts = window.location.pathname.split("/").filter(Boolean);
  if (parts.length === 0) {
    return null;
  }
  const profileIdOrSlug = parts[parts.length - 1];

  const titleEl =
    document.querySelector("h1") ||
    document.querySelector('meta[property="og:title"]') ||
    document.querySelector("title");
  let title: string | null = null;
  if (titleEl instanceof HTMLMetaElement) {
    title = titleEl.getAttribute("content")?.trim() ?? null;
  } else if (titleEl instanceof HTMLTitleElement) {
    title = titleEl.textContent?.trim() ?? null;
  } else if (titleEl instanceof HTMLElement) {
    title = titleEl.textContent?.trim() ?? null;
  }

  return {
    kind: "artifact",
    platform: "original",
    url: window.location.href,
    artifact: {
      type: "original_profile",
      canonicalUrl,
      profileIdOrSlug,
      title,
    },
  };
}

function getActiveContext(): ActiveContext {
  const host = window.location.host.toLowerCase();
  if (host.includes("web.whatsapp.com")) {
    return getActiveContextWhatsApp();
  }
  if (host.includes("instagram.com")) {
    return getActiveContextInstagram();
  }
  if (host.includes("original.art.br")) {
    return getActiveContextOriginalProfile();
  }
  return null;
}

abstract class BaseChannelAdapter {
  abstract matchesHost(host: string): boolean;
  abstract getActiveContext(): ActiveContext;

  getGroupParticipants(): GroupParticipants {
    return { groupName: null, participants: [] };
  }

  getTypingText(): string {
    return "";
  }

  setTypingText(_text: string): { ok: boolean; error?: string } {
    return {
      ok: false,
      error: "Templates so funcionam no WhatsApp Web.",
    };
  }
}

class WhatsAppAdapter extends BaseChannelAdapter {
  matchesHost(host: string): boolean {
    return host.includes("web.whatsapp.com");
  }

  getActiveContext(): ActiveContext {
    return getActiveContextWhatsApp();
  }

  getGroupParticipants(): GroupParticipants {
    return getGroupParticipants();
  }

  getTypingText(): string {
    return getTypingText();
  }

  setTypingText(text: string): { ok: boolean; error?: string } {
    return setTypingText(text);
  }
}

class InstagramAdapter extends BaseChannelAdapter {
  matchesHost(host: string): boolean {
    return host.includes("instagram.com");
  }

  getActiveContext(): ActiveContext {
    return getActiveContextInstagram();
  }

  getTypingText(): string {
    return getInstagramTypingText();
  }

  setTypingText(text: string): { ok: boolean; error?: string } {
    return setInstagramTypingText(text);
  }
}

class OriginalArtAdapter extends BaseChannelAdapter {
  matchesHost(host: string): boolean {
    return host.includes("original.art.br");
  }

  getActiveContext(): ActiveContext {
    return getActiveContextOriginalProfile();
  }
}

class UnknownAdapter extends BaseChannelAdapter {
  matchesHost(_host: string): boolean {
    return true;
  }

  getActiveContext(): ActiveContext {
    return null;
  }
}

function getAdapterForPage(): BaseChannelAdapter {
  const host = window.location.host.toLowerCase();
  const adapters: BaseChannelAdapter[] = [
    new WhatsAppAdapter(),
    new InstagramAdapter(),
    new OriginalArtAdapter(),
  ];
  return adapters.find((a) => a.matchesHost(host)) ?? new UnknownAdapter();
}

function getComposeInput() {
  return (
    document.querySelector(
      '[data-testid="conversation-compose-box-input"] [contenteditable="true"]'
    ) ||
    document.querySelector('footer [contenteditable="true"][data-tab]') ||
    document.querySelector('footer [contenteditable="true"]')
  );
}

function getTypingText() {
  const input = getComposeInput();
  const _ln = "\n";
  if (!(input instanceof HTMLElement)) {
    return "";
  }
  const html = input.innerHTML || "";
  if (html) {
    const withBreaks = html
      .replace(/<br\s*\/?>/gi, _ln)
      .replace(/<\/div>\s*<div>/gi, _ln)
      .replace(/<\/p>\s*<p>/gi, _ln)
      .replace(/<\/span>\s*<span[^>]*>/gi, _ln)
      .replace(/<[^>]+>/g, "");
    return withBreaks.trim();
  }
  return input.innerText?.trim() ?? "";
}

function setTypingText(text: string) {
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
    const escaped = text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\r\n/g, "\n")
      .replace(/\n/g, "<br>");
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

function getInstagramComposeInput(): HTMLElement | HTMLTextAreaElement | HTMLInputElement | null {
  const candidates: Array<HTMLElement | HTMLTextAreaElement | HTMLInputElement> = [];

  // Primary candidate: a single textbox for the message composer (works in both
  // DM thread and profile modal composer in most cases).
  const contenteditableTextboxes = document.querySelectorAll<
    HTMLElement
  >('div[contenteditable="true"][role="textbox"], div[contenteditable="true"][aria-label]');

  for (const el of Array.from(contenteditableTextboxes)) {
    candidates.push(el);
  }

  // Fallbacks: textarea/input.
  const textareas = document.querySelectorAll<HTMLTextAreaElement>("textarea");
  for (const el of Array.from(textareas)) {
    candidates.push(el);
  }

  const inputs = document.querySelectorAll<HTMLInputElement>('input[type="text"], input[contenteditable="true"]');
  for (const el of Array.from(inputs)) {
    candidates.push(el);
  }

  const visibleCandidates = candidates
    .filter((el) => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return false;
      if (rect.bottom < 0) return false;
      const style = window.getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") return false;
      return true;
    })
    .sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom);

  return visibleCandidates[0] ?? null;
}

function getInstagramTypingText() {
  const input = getInstagramComposeInput();
  const _ln = "\n";

  if (!input) {
    return "";
  }

  if (input instanceof HTMLTextAreaElement || input instanceof HTMLInputElement) {
    return input.value?.trim() ?? "";
  }

  const html = input.innerHTML || "";
  if (html) {
    const withBreaks = html
      .replace(/<br\s*\/?>/gi, _ln)
      .replace(/<\/div>\s*<div>/gi, _ln)
      .replace(/<\/p>\s*<p>/gi, _ln)
      .replace(/<\/span>\s*<span[^>]*>/gi, _ln)
      .replace(/<[^>]+>/g, "");
    return withBreaks.trim();
  }

  return input.innerText?.trim() ?? "";
}

function setInstagramTypingText(text: string): { ok: boolean; error?: string } {
  const input = getInstagramComposeInput();
  if (!input) {
    return { ok: false, error: "Campo de digitacao nao encontrado no Instagram." };
  }

  if (input instanceof HTMLTextAreaElement || input instanceof HTMLInputElement) {
    input.focus();
    input.value = text;
    input.dispatchEvent(new InputEvent("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    const current = input.value?.replace(/\r\n/g, "\n").trim() ?? "";
    if (current !== text.replace(/\r\n/g, "\n").trim()) {
      return { ok: false, error: "Nao foi possivel aplicar o template (input)." };
    }
    return { ok: true };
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
    const escaped = text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\r\n/g, "\n")
      .replace(/\n/g, "<br>");
    if (!document.execCommand("insertHTML", false, escaped)) {
      input.innerHTML = escaped;
      input.dispatchEvent(new InputEvent("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }

  const current = input.textContent?.replace(/\r\n/g, "\n").trim() ?? "";
  if (current !== text.replace(/\r\n/g, "\n").trim()) {
    return { ok: false, error: "Nao foi possivel aplicar o template (contenteditable)." };
  }

  return { ok: true };
}

function getGroupParticipants(): GroupParticipants {
  const groupName = getHeaderTitle();
  const panel =
    document.querySelector('[data-testid="group-info-drawer"]') ||
    document.querySelector('div[role="dialog"]');

  const participantsById = new Map<string, string>();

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

  const participants = Array.from(participantsById.entries())
    .filter(([, name]) => name !== groupName)
    .map(([id, name]) => ({ id, name }));

  return { groupName, participants };
}

chrome.runtime.onMessage.addListener(
  (
    message: { type?: string; text?: string },
    _sender: unknown,
    sendResponse: (response: unknown) => void
  ) => {
    const adapter = getAdapterForPage();

    if (message?.type === "getActiveContext") {
      sendResponse(adapter.getActiveContext());
      return true;
    }

    if (message?.type === "getGroupParticipants") {
      sendResponse(adapter.getGroupParticipants());
      return true;
    }

    if (message?.type === "getTypingText") {
      sendResponse(adapter.getTypingText());
      return true;
    }

    if (message?.type === "setTypingText") {
      sendResponse(adapter.setTypingText(message.text ?? ""));
      return true;
    }

    return false;
  }
);
