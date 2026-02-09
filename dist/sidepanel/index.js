// src/sidepanel/index.ts
var statusEl = document.getElementById("status");
var contactNameEl = document.getElementById("contact-name");
var contactIdEl = document.getElementById("contact-id");
var contactTagsEl = document.getElementById("contact-tags");
var tagSelectEl = document.getElementById("tag-select");
var newTagNameEl = document.getElementById("new-tag-name");
var contactNotesEl = document.getElementById("contact-notes");
var statusSelectEl = document.getElementById("status-select");
var searchTagEl = document.getElementById("search-tag");
var searchResultsEl = document.getElementById("search-results");
var groupInfoEl = document.getElementById("group-info");
var groupTagEl = document.getElementById("group-tag");
var templateNameEl = document.getElementById("template-name");
var templateSelectEl = document.getElementById(
  "template-select"
);
var refreshButton = document.getElementById("refresh-context");
var addTagButton = document.getElementById("add-tag");
var createTagButton = document.getElementById("create-tag");
var saveNotesButton = document.getElementById("save-notes");
var searchButton = document.getElementById("search-by-tag");
var syncGroupButton = document.getElementById("sync-group");
var applyGroupTagButton = document.getElementById(
  "apply-group-tag"
);
var saveTemplateButton = document.getElementById(
  "save-template"
);
var applyTemplateButton = document.getElementById(
  "apply-template"
);
var deleteTemplateButton = document.getElementById(
  "delete-template"
);
var state = {
  contactId: "",
  contactName: "",
  contact: null,
  tags: [],
  statuses: [],
  templates: [],
  groupMembers: [],
  groupName: ""
};
var refreshInFlight = false;
function normalizeId(value) {
  return value.trim().toLowerCase().replace(/\s+/g, "-");
}
function setStatus(message, isError = false) {
  statusEl.textContent = message;
  statusEl.style.color = isError ? "#ff8b8b" : "";
}
function renderContactName(name) {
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
function sendMessage(message) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      if (!response?.ok) {
        reject(new Error(response?.error ?? "Erro inesperado."));
        return;
      }
      resolve(response.data);
    });
  });
}
function getTagName(tagId) {
  return state.tags.find((tag) => tag.id === tagId)?.name ?? null;
}
function renderTagSelect(selectEl) {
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
function renderSearchResults(results) {
  searchResultsEl.innerHTML = "";
  if (results.length === 0) {
    searchResultsEl.textContent = "Nenhum contato encontrado.";
    return;
  }
  results.forEach((contact) => {
    const item = document.createElement("div");
    const tags = contact.tags.map(getTagName).filter((name) => Boolean(name)).join(", ");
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
  const tags = await sendMessage({ type: "listTags" });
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
  const statuses = await sendMessage({ type: "listStatuses" });
  state.statuses = statuses;
  renderStatusSelect();
}
async function loadTemplates() {
  const templates = await sendMessage({ type: "listTemplates" });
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
    const context = await sendMessage({
      type: "getActiveChatContext"
    });
    if (!context?.name) {
      if (!silent) {
        setStatus("Nenhum chat selecionado no WhatsApp Web.", true);
      }
      return;
    }
    const contactId = context.id || normalizeId(context.name);
    const contact = await sendMessage({
      type: "upsertContact",
      id: contactId,
      name: context.name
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
      const message = error instanceof Error ? error.message : "Erro ao sincronizar.";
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
  const nextTags = Array.from(/* @__PURE__ */ new Set([...state.contact.tags, tagId]));
  const contact = await sendMessage({
    type: "updateContactTags",
    id: state.contact.id,
    tags: nextTags
  });
  state.contact = contact;
  renderContactTags();
  setStatus("Tag adicionada.");
}
async function removeTag(tagId) {
  if (!state.contact) {
    return;
  }
  const nextTags = state.contact.tags.filter((id) => id !== tagId);
  const contact = await sendMessage({
    type: "updateContactTags",
    id: state.contact.id,
    tags: nextTags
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
  await sendMessage({ type: "createTag", name });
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
  const contact = await sendMessage({
    type: "updateContactNotes",
    id: state.contact.id,
    notes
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
  const contacts = await sendMessage({
    type: "searchContactsByTag",
    tagId
  });
  renderSearchResults(contacts);
  setStatus(`Encontrados ${contacts.length} contatos.`);
}
async function syncGroupParticipants() {
  setStatus("Sincronizando grupo...");
  const data = await sendMessage({
    type: "getGroupParticipants"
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
    memberIds: data.participants.map((p) => p.id)
  });
  await Promise.all(
    data.participants.map(
      (participant) => sendMessage({
        type: "upsertContact",
        id: participant.id,
        name: participant.name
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
    contactIds: state.groupMembers.map((m) => m.id)
  });
  setStatus("Tag aplicada no grupo.");
}
async function saveTemplate() {
  const name = templateNameEl.value.trim();
  if (!name) {
    setStatus("Digite o nome do template.", true);
    return;
  }
  const message = await sendMessage({ type: "getTypingText" });
  console.log({ message });
  if (!message.trim()) {
    setStatus("Digite uma mensagem no WhatsApp antes.", true);
    return;
  }
  await sendMessage({
    type: "createTemplate",
    name,
    message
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
    setStatus("Template nao encontrado.", true);
    return;
  }
  try {
    await navigator.clipboard.writeText(template.message);
    const clipboardText = await navigator.clipboard.readText();
    const currentText = await sendMessage({ type: "getTypingText" });
    const base = currentText ? `${currentText}
` : "";
    const nextText = `${base}

${clipboardText}

${clipboardText}`;
    await sendMessage({
      type: "setTypingText",
      text: nextText
    });
    setStatus("Template anexado via area de transferencia.");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Falha ao copiar.";
    setStatus(message, true);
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
  void sendMessage({
    type: "updateContactStatus",
    id: state.contact.id,
    statusId: statusSelectEl.value || null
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
    const message = error instanceof Error ? error.message : "Erro ao iniciar.";
    setStatus(message, true);
  }
}
void init();
setInterval(() => {
  if (document.visibilityState === "visible") {
    void refreshContext(true);
  }
}, 3e3);
window.addEventListener("focus", () => {
  void refreshContext(true);
});
//# sourceMappingURL=index.js.map
