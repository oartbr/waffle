export {};

declare const chrome: any;

type Tag = {
  id: string;
  name: string;
  isDefault: boolean;
};

type Contact = {
  id: string;
  name: string;
  tags: string[];
  statusId: string | null;
  notes: string;
  lastUpdated: number;
};

type Status = {
  id: string;
  name: string;
  isDefault: boolean;
};

type Template = {
  id: string;
  name: string;
  message: string;
  createdAt: number;
};

type ChatContext = {
  id: string | null;
  name: string | null;
  isGroup: boolean;
};

type GroupParticipants = {
  groupName: string | null;
  participants: { id: string; name: string }[];
};

type Message =
  | { type: "getActiveChatContext" }
  | { type: "getGroupParticipants" }
  | { type: "getTypingText" }
  | { type: "setTypingText"; text: string }
  | { type: "listTags" }
  | { type: "listStatuses" }
  | { type: "createTag"; name: string }
  | {
      type: "createTemplate";
      name: string;
      message: string;
    }
  | { type: "listTemplates" }
  | { type: "deleteTemplate"; templateId: string }
  | { type: "getContact"; id: string }
  | { type: "upsertContact"; id: string; name: string }
  | { type: "updateContactTags"; id: string; tags: string[] }
  | { type: "updateContactNotes"; id: string; notes: string }
  | { type: "updateContactStatus"; id: string; statusId: string | null }
  | { type: "searchContactsByTag"; tagId: string }
  | { type: "applyTagToContacts"; tagId: string; contactIds: string[] }
  | { type: "upsertGroup"; id: string; name: string; memberIds: string[] };

type ExtensionResponse<T> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

const statusEl = document.getElementById("status") as HTMLDivElement;
const contactNameEl = document.getElementById("contact-name") as HTMLDivElement;
const contactIdEl = document.getElementById("contact-id") as HTMLParagraphElement;
const contactTagsEl = document.getElementById("contact-tags") as HTMLDivElement;
const tagSelectEl = document.getElementById("tag-select") as HTMLSelectElement;
const newTagNameEl = document.getElementById("new-tag-name") as HTMLInputElement;
const contactNotesEl = document.getElementById("contact-notes") as HTMLTextAreaElement;
const statusSelectEl = document.getElementById("status-select") as HTMLSelectElement;
const searchTagEl = document.getElementById("search-tag") as HTMLSelectElement;
const searchResultsEl = document.getElementById("search-results") as HTMLDivElement;
const groupInfoEl = document.getElementById("group-info") as HTMLDivElement;
const groupTagEl = document.getElementById("group-tag") as HTMLSelectElement;
const templateNameEl = document.getElementById("template-name") as HTMLInputElement;
const templateSelectEl = document.getElementById(
  "template-select"
) as HTMLSelectElement;

const refreshButton = document.getElementById("refresh-context") as HTMLButtonElement;
const addTagButton = document.getElementById("add-tag") as HTMLButtonElement;
const createTagButton = document.getElementById("create-tag") as HTMLButtonElement;
const saveNotesButton = document.getElementById("save-notes") as HTMLButtonElement;
const searchButton = document.getElementById("search-by-tag") as HTMLButtonElement;
const syncGroupButton = document.getElementById("sync-group") as HTMLButtonElement;
const applyGroupTagButton = document.getElementById(
  "apply-group-tag"
) as HTMLButtonElement;
const saveTemplateButton = document.getElementById(
  "save-template"
) as HTMLButtonElement;
const applyTemplateButton = document.getElementById(
  "apply-template"
) as HTMLButtonElement;
const deleteTemplateButton = document.getElementById(
  "delete-template"
) as HTMLButtonElement;

const state = {
  contactId: "",
  contactName: "",
  contact: null as Contact | null,
  tags: [] as Tag[],
  statuses: [] as Status[],
  templates: [] as Template[],
  groupMembers: [] as { id: string; name: string }[],
  groupName: "",
};

let refreshInFlight = false;

function normalizeId(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, "-");
}

function setStatus(message: string, isError = false) {
  statusEl.textContent = message;
  statusEl.style.color = isError ? "#ff8b8b" : "";
}

function renderContactName(name: string) {
  contactNameEl.classList.remove("scroll-5-lines");
  contactNameEl.innerHTML = "";

  const parts = name.split(",").map((part) => part.trim()).filter(Boolean);
  if (parts.length > 1) {
    contactNameEl.classList.add("scroll-5-lines");
    const list = document.createElement("ul");
    parts.forEach((part) => {
      const item = document.createElement("li");
      item.textContent = part;
      list.appendChild(item);
    });
    contactNameEl.appendChild(list);
    return;
  }

  contactNameEl.textContent = name;
}

function sendMessage<T>(message: Message): Promise<T> {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, (response: ExtensionResponse<T>) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      if (!response?.ok) {
        reject(new Error(response?.error ?? "Erro inesperado."));
        return;
      }
      resolve(response.data as T);
    });
  });
}

function getTagName(tagId: string) {
  return state.tags.find((tag) => tag.id === tagId)?.name ?? null;
}

function renderTagSelect(selectEl: HTMLSelectElement) {
  selectEl.innerHTML = "";
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Selecione uma tag";
  selectEl.appendChild(placeholder);

  state.tags.forEach((tag) => {
    const option = document.createElement("option");
    option.value = tag.id;
    option.textContent = tag.name;
    selectEl.appendChild(option);
  });
}

function renderStatusSelect() {
  statusSelectEl.innerHTML = "";
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Sem status";
  statusSelectEl.appendChild(placeholder);

  state.statuses.forEach((status) => {
    const option = document.createElement("option");
    option.value = status.id;
    option.textContent = status.name;
    statusSelectEl.appendChild(option);
  });
}

function renderTemplateSelect() {
  templateSelectEl.innerHTML = "";
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Selecione um template";
  templateSelectEl.appendChild(placeholder);

  state.templates.forEach((template) => {
    const option = document.createElement("option");
    option.value = template.id;
    option.textContent = template.name;
    templateSelectEl.appendChild(option);
  });
}

function renderContactTags() {
  contactTagsEl.innerHTML = "";
  if (!state.contact) {
    return;
  }
  if (state.contact.tags.length === 0) {
    contactTagsEl.textContent = "Nenhuma tag ainda.";
    return;
  }

  state.contact.tags.forEach((tagId) => {
    const label = getTagName(tagId);
    if (!label) {
      return;
    }
    const tagEl = document.createElement("div");
    tagEl.className = "tag";
    tagEl.textContent = label;

    const removeButton = document.createElement("button");
    removeButton.textContent = "x";
    removeButton.addEventListener("click", () => removeTag(tagId));

    tagEl.appendChild(removeButton);
    contactTagsEl.appendChild(tagEl);
  });
}

function renderSearchResults(results: Contact[]) {
  searchResultsEl.innerHTML = "";
  if (results.length === 0) {
    searchResultsEl.textContent = "Nenhum contato encontrado.";
    return;
  }
  results.forEach((contact) => {
    const item = document.createElement("div");
    const tags = contact.tags
      .map(getTagName)
      .filter((name): name is string => Boolean(name))
      .join(", ");
    item.textContent = `${contact.name} (${tags || "sem tags"})`;
    searchResultsEl.appendChild(item);
  });
}

function renderGroupInfo() {
  groupInfoEl.innerHTML = "";
  if (!state.groupName || state.groupMembers.length === 0) {
    groupInfoEl.textContent = "Nenhum grupo sincronizado.";
    return;
  }

  const title = document.createElement("div");
  title.textContent = `${state.groupName} (${state.groupMembers.length} membros)`;
  groupInfoEl.appendChild(title);
}

async function loadTags() {
  const tags = await sendMessage<Tag[]>({ type: "listTags" });
  const statusNames = new Set(
    state.statuses.map((status) => status.name.toLowerCase())
  );
  state.tags = tags.filter(
    (tag) => !statusNames.has(tag.name.toLowerCase())
  );
  renderTagSelect(tagSelectEl);
  renderTagSelect(searchTagEl);
  renderTagSelect(groupTagEl);
}

async function loadStatuses() {
  const statuses = await sendMessage<Status[]>({ type: "listStatuses" });
  state.statuses = statuses;
  renderStatusSelect();
}

async function loadTemplates() {
  const templates = await sendMessage<Template[]>({ type: "listTemplates" });
  state.templates = templates;
  renderTemplateSelect();
}

async function refreshContext(silent = false) {
  if (refreshInFlight) {
    return;
  }
  refreshInFlight = true;

  if (!silent) {
    setStatus("Sincronizando contexto...");
  }

  try {
    const context = await sendMessage<ChatContext>({
      type: "getActiveChatContext",
    });

    if (!context?.name) {
      if (!silent) {
        setStatus("Nenhum chat selecionado no WhatsApp Web.", true);
      }
      return;
    }

    const contactId = context.id || normalizeId(context.name);
    const contact = await sendMessage<Contact>({
      type: "upsertContact",
      id: contactId,
      name: context.name,
    });

    state.contactId = contactId;
    state.contactName = context.name;
    state.contact = contact;
    renderContactName(context.name);
    contactIdEl.textContent = contactId;
    contactNotesEl.value = contact.notes ?? "";
    statusSelectEl.value = contact.statusId ?? "";
    renderContactTags();

    if (!silent) {
      setStatus("Contato sincronizado.");
    }
  } catch (error) {
    if (!silent) {
      const message =
        error instanceof Error ? error.message : "Erro ao sincronizar.";
      setStatus(message, true);
    }
  } finally {
    refreshInFlight = false;
  }
}

async function addTag() {
  if (!state.contact) {
    setStatus("Sincronize um contato antes.", true);
    return;
  }
  const tagId = tagSelectEl.value;
  if (!tagId) {
    setStatus("Selecione uma tag.", true);
    return;
  }
  const nextTags = Array.from(new Set([...state.contact.tags, tagId]));
  const contact = await sendMessage<Contact>({
    type: "updateContactTags",
    id: state.contact.id,
    tags: nextTags,
  });
  state.contact = contact;
  renderContactTags();
  setStatus("Tag adicionada.");
}

async function removeTag(tagId: string) {
  if (!state.contact) {
    return;
  }
  const nextTags = state.contact.tags.filter((id) => id !== tagId);
  const contact = await sendMessage<Contact>({
    type: "updateContactTags",
    id: state.contact.id,
    tags: nextTags,
  });
  state.contact = contact;
  renderContactTags();
  setStatus("Tag removida.");
}

async function createTag() {
  const name = newTagNameEl.value.trim();
  if (!name) {
    setStatus("Digite o nome da tag.", true);
    return;
  }
  await sendMessage<Tag>({ type: "createTag", name });
  newTagNameEl.value = "";
  await loadTags();
  setStatus("Tag criada.");
}

async function saveNotes() {
  if (!state.contact) {
    setStatus("Sincronize um contato antes.", true);
    return;
  }
  const notes = contactNotesEl.value;
  const contact = await sendMessage<Contact>({
    type: "updateContactNotes",
    id: state.contact.id,
    notes,
  });
  state.contact = contact;
  setStatus("Notas salvas.");
}

async function searchByTag() {
  const tagId = searchTagEl.value;
  if (!tagId) {
    setStatus("Selecione uma tag para buscar.", true);
    return;
  }
  const contacts = await sendMessage<Contact[]>({
    type: "searchContactsByTag",
    tagId,
  });
  renderSearchResults(contacts);
  setStatus(`Encontrados ${contacts.length} contatos.`);
}

async function syncGroupParticipants() {
  setStatus("Sincronizando grupo...");
  const data = await sendMessage<GroupParticipants>({
    type: "getGroupParticipants",
  });

  if (!data?.groupName || data.participants.length === 0) {
    setStatus("Abra o info do grupo para sincronizar.", true);
    state.groupMembers = [];
    state.groupName = "";
    renderGroupInfo();
    return;
  }

  state.groupMembers = data.participants;
  state.groupName = data.groupName;
  renderGroupInfo();

  const groupId = normalizeId(data.groupName);
  await sendMessage({
    type: "upsertGroup",
    id: groupId,
    name: data.groupName,
    memberIds: data.participants.map((p) => p.id),
  });

  await Promise.all(
    data.participants.map((participant) =>
      sendMessage({
        type: "upsertContact",
        id: participant.id,
        name: participant.name,
      })
    )
  );

  setStatus("Grupo sincronizado.");
}

async function applyGroupTag() {
  const tagId = groupTagEl.value;
  if (!tagId) {
    setStatus("Selecione uma tag para aplicar.", true);
    return;
  }
  if (state.groupMembers.length === 0) {
    setStatus("Sincronize um grupo primeiro.", true);
    return;
  }
  await sendMessage({
    type: "applyTagToContacts",
    tagId,
    contactIds: state.groupMembers.map((m) => m.id),
  });
  setStatus("Tag aplicada no grupo.");
}

async function saveTemplate() {
  const name = templateNameEl.value.trim();
  if (!name) {
    setStatus("Digite o nome do template.", true);
    return;
  }
  const message = await sendMessage<string>({ type: "getTypingText" });
  console.log({ message });
  if (!message.trim()) {
    setStatus("Digite uma mensagem no WhatsApp antes.", true);
    return;
  }
  await sendMessage<Template>({
    type: "createTemplate",
    name,
    message,
  });
  templateNameEl.value = "";
  await loadTemplates();
  setStatus("Template salvo.");
}

async function applyTemplate() {
  const templateId = templateSelectEl.value;
  if (!templateId) {
    setStatus("Selecione um template.", true);
    return;
  }

  const template = state.templates.find((item) => item.id === templateId);
  if (!template) {
    setStatus("Template não encontrado.", true);
    return;
  }

  try {
    // Verifica se há conversa aberta (header com nome/título)
    const chatHeader = document.querySelector('[data-testid="conversation-panel-header"]') ||
                       document.querySelector('#main header') ||
                       document.querySelector('header span[title]') ||
                       document.querySelector('#main [title]');

    if (!chatHeader) {
      setStatus("Nenhuma conversa parece estar aberta (header não encontrado).", true);
      return;
    }

    console.log("Chat header encontrado → conversa parece aberta.");

    // Função auxiliar para buscar o input com vários critérios
    function findInput() {
      const candidates = [];

      // Seletor principal (mais comum em 2025/2026)
      const byLexical = document.querySelector('div[contenteditable="true"][data-lexical-editor="true"]');
      if (byLexical) candidates.push({ type: 'lexical', el: byLexical });

      // Com role textbox
      const byRole = document.querySelector('div[contenteditable="true"][role="textbox"]');
      if (byRole) candidates.push({ type: 'role', el: byRole });

      // No footer
      const byFooter = document.querySelector('footer div[contenteditable="true"]');
      if (byFooter) candidates.push({ type: 'footer', el: byFooter });

      // Com data-testid (se existir)
      const byTestId = document.querySelector('[data-testid="conversation-compose-box-input"] div[contenteditable]');
      if (byTestId) candidates.push({ type: 'testid', el: byTestId });

      // Todos contenteditable visíveis + heurísticas
      const allEditable = Array.from(document.querySelectorAll('div[contenteditable="true"]'))
        .filter(el => el.offsetParent !== null && el.offsetHeight > 0)  // visível
        .map(el => ({ type: 'all-visible', el }));

      candidates.push(...allEditable);

      // Log para depuração
      console.log("Candidatos a input encontrados:", candidates.map(c => ({
        type: c.type,
        classes: c.el.className,
        title: c.el.getAttribute('title') || 'sem title',
        ariaLabel: c.el.getAttribute('aria-label') || 'sem aria',
        height: c.el.offsetHeight
      })));

      // Prioriza: lexical > role > footer > primeiro visível
      return candidates.find(c => c.type === 'lexical')?.el ||
             candidates.find(c => c.type === 'role')?.el ||
             candidates.find(c => c.type === 'footer')?.el ||
             candidates.find(c => c.type === 'testid')?.el ||
             candidates.find(c => c.type === 'all-visible')?.el ||
             null;
    }

    let input = findInput();

    // Retry loop: tenta até 5 vezes com 800ms de intervalo
    let attempts = 0;
    while (!input && attempts < 5) {
      attempts++;
      console.log(`Tentativa ${attempts}/5: input não encontrado ainda. Aguardando...`);
      await new Promise(resolve => setTimeout(resolve, 800));
      input = findInput();
    }

    if (!input) {
      throw new Error("Campo de digitação NÃO encontrado após várias tentativas. Abra o console (F12) e veja os logs de 'Candidatos a input encontrados'. Me conte o que aparece lá para ajustar o seletor.");
    }

    console.log("Input encontrado com sucesso!", input);

    // Foque (essencial!)
    input.focus();
    input.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

    // Resto do código igual (currentText, finalText, paste event, etc.)
    const currentText = await sendMessage<string>({ type: "getTypingText" }) || "";

    const templateText = template.message;
    const finalText = currentText
      ? `${currentText}\n\n${templateText}\n\n`
      : `${templateText}\n\n`;

    const pasteEvent = new ClipboardEvent('paste', {
      bubbles: true,
      cancelable: true,
      clipboardData: new DataTransfer()
    });
    pasteEvent.clipboardData.setData('text/plain', finalText);
    input.dispatchEvent(pasteEvent);

    await new Promise(resolve => setTimeout(resolve, 120));

    document.execCommand('insertText', false, '\n');

    input.dispatchEvent(new InputEvent('input', { bubbles: true }));
    input.dispatchEvent(new InputEvent('change', { bubbles: true }));

    await sendMessage({
      type: "setTypingText",
      text: finalText + '\n'
    });

    setStatus("Template aplicado com sucesso (incluindo quebras de linha).");

  } catch (error) {
    const message = error instanceof Error ? error.message : "Falha ao aplicar template.";
    setStatus(message, true);
    console.error("Erro detalhado ao aplicar template:", error);
  }
}

async function deleteTemplate() {
  const templateId = templateSelectEl.value;
  if (!templateId) {
    setStatus("Selecione um template.", true);
    return;
  }
  await sendMessage({ type: "deleteTemplate", templateId });
  await loadTemplates();
  setStatus("Template removido.");
}

refreshButton.addEventListener("click", () => {
  void refreshContext();
});
addTagButton.addEventListener("click", () => {
  void addTag();
});
createTagButton.addEventListener("click", () => {
  void createTag();
});
statusSelectEl.addEventListener("change", () => {
  if (!state.contact) {
    return;
  }
  void sendMessage<Contact>({
    type: "updateContactStatus",
    id: state.contact.id,
    statusId: statusSelectEl.value || null,
  }).then((contact) => {
    state.contact = contact;
    setStatus("Status atualizado.");
  });
});
saveNotesButton.addEventListener("click", () => {
  void saveNotes();
});
searchButton.addEventListener("click", () => {
  void searchByTag();
});
syncGroupButton.addEventListener("click", () => {
  void syncGroupParticipants();
});
applyGroupTagButton.addEventListener("click", () => {
  void applyGroupTag();
});
saveTemplateButton.addEventListener("click", () => {
  void saveTemplate();
});
applyTemplateButton.addEventListener("click", () => {
  void applyTemplate();
});
deleteTemplateButton.addEventListener("click", () => {
  void deleteTemplate();
});

async function init() {
  try {
    await loadStatuses();
    await loadTags();
    await loadTemplates();
    await refreshContext();
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Erro ao iniciar.";
    setStatus(message, true);
  }
}

void init();

setInterval(() => {
  if (document.visibilityState === "visible") {
    void refreshContext(true);
  }
}, 3000);

window.addEventListener("focus", () => {
  void refreshContext(true);
});
