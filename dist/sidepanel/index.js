// src/sidepanel/index.ts
var statusEl = document.getElementById("status");
var activePlatformEl = document.getElementById(
  "active-platform"
);
var contactNameEl = document.getElementById("contact-name");
var contactIdEl = document.getElementById("contact-id");
var contactTagsEl = document.getElementById("contact-tags");
var contactTagsInlineEl = document.getElementById(
  "contact-tags-inline"
);
var tagSelectEl = document.getElementById("tag-select");
var newTagNameEl = document.getElementById("new-tag-name");
var contactNotesEl = document.getElementById("contact-notes");
var statusSelectEl = document.getElementById("status-select");
var searchTagEl = document.getElementById("search-tag");
var searchResultsEl = document.getElementById("search-results");
var groupInfoEl = document.getElementById("group-info");
var groupTagEl = document.getElementById("group-tag");
var templateNameEl = document.getElementById("template-name");
var templateMessageEl = document.getElementById(
  "template-message"
);
var templateSelectEl = document.getElementById(
  "template-select"
);
var templateSelectSettingsEl = document.getElementById(
  "template-select-settings"
);
var templatesHintEl = document.getElementById("templates-hint");
var linkedAccountsEl = document.getElementById("linked-accounts");
var manualLinkInputEl = document.getElementById(
  "manual-link-input"
);
var manualLinkButton = document.getElementById("manual-link");
var followupDatetimeEl = document.getElementById(
  "followup-datetime"
);
var followupNoteEl = document.getElementById("followup-note");
var saveFollowupButton = document.getElementById("save-followup");
var createCalendarEventButton = document.getElementById(
  "create-calendar-event"
);
var followupDueEl = document.getElementById("followup-due");
var progressDailyEl = document.getElementById("progress-daily");
var progressWeeklyEl = document.getElementById("progress-weekly");
var targetDailyEl = document.getElementById("target-daily");
var targetWeeklyEl = document.getElementById("target-weekly");
var saveTargetsButton = document.getElementById("save-targets");
var openSettingsButton = document.getElementById(
  "open-settings"
);
var closeSettingsButton = document.getElementById(
  "close-settings"
);
var mainViewEl = document.getElementById("main-view");
var settingsViewEl = document.getElementById("settings-view");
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
  activeContext: null,
  person: null,
  tags: [],
  statuses: [],
  templates: [],
  groupMembers: [],
  groupName: "",
  linkedIdentities: [],
  linkedArtifacts: [],
  targets: { dailyTarget: 25, weeklyTarget: 125, timezone: "America/Sao_Paulo" },
  progress: {
    daily: { count: 0, target: 25, percent: 0 },
    weekly: { count: 0, target: 125, percent: 0 }
  }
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
function renderTemplateSelect(selectEl) {
  selectEl.innerHTML = "";
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Selecione um template";
  selectEl.appendChild(placeholder);
  state.templates.forEach((template) => {
    const option = document.createElement("option");
    option.value = template.id;
    option.textContent = template.name;
    selectEl.appendChild(option);
  });
}
function renderContactTags() {
  contactTagsEl.innerHTML = "";
  contactTagsInlineEl.innerHTML = "";
  if (!state.person) {
    return;
  }
  if (state.person.tags.length === 0) {
    contactTagsEl.textContent = "Nenhuma tag ainda.";
    return;
  }
  state.person.tags.forEach((tagId) => {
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
    const inlineTag = document.createElement("div");
    inlineTag.className = "tag";
    inlineTag.textContent = label;
    contactTagsInlineEl.appendChild(inlineTag);
  });
}
function openSettings() {
  mainViewEl.classList.add("hidden");
  settingsViewEl.classList.remove("hidden");
}
function closeSettings() {
  settingsViewEl.classList.add("hidden");
  mainViewEl.classList.remove("hidden");
}
function renderSearchResults(results) {
  searchResultsEl.innerHTML = "";
  if (results.length === 0) {
    searchResultsEl.textContent = "Nenhum contato encontrado.";
    return;
  }
  results.forEach((person) => {
    const item = document.createElement("div");
    const tags = person.tags.map(getTagName).filter((name) => Boolean(name)).join(", ");
    item.textContent = `${person.displayName} (${tags || "sem tags"})`;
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
  renderTemplateSelect(templateSelectEl);
  renderTemplateSelect(templateSelectSettingsEl);
  const selectedId = templateSelectSettingsEl.value;
  const selected = state.templates.find((t) => t.id === selectedId);
  if (selected) {
    templateNameEl.value = selected.name;
    templateMessageEl.value = selected.message;
  }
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
    const context = await sendMessage({ type: "getActiveContext" });
    state.activeContext = context;
    if (!context) {
      activePlatformEl.textContent = "Sem contexto ativo";
      if (!silent) {
        setStatus(
          "Abra um chat no WhatsApp/Instagram ou um perfil no original.art.br.",
          true
        );
      }
      state.person = null;
      renderContactName("-");
      contactIdEl.textContent = "-";
      contactNotesEl.value = "";
      statusSelectEl.value = "";
      contactTagsEl.innerHTML = "";
      linkedAccountsEl.textContent = "";
      followupDueEl.textContent = "";
      return;
    }
    if (context.kind === "chat") {
      activePlatformEl.textContent = `Chat: ${context.platform}`;
      templatesHintEl.style.display = context.platform === "whatsapp" ? "none" : "";
      const data = await sendMessage({
        type: "getOrCreatePersonForIdentity",
        identity: {
          platform: context.platform,
          platformId: context.identity.platformId,
          handle: context.identity.handle,
          displayName: context.identity.displayName,
          phoneE164: context.identity.phoneE164,
          url: context.url
        }
      });
      state.person = data.person;
    } else {
      activePlatformEl.textContent = "P\xE1gina: original.art.br";
      templatesHintEl.style.display = "";
      const baseName = context.artifact.title ?? `original:${context.artifact.profileIdOrSlug}`;
      const person = await sendMessage({
        type: "createPerson",
        displayName: baseName
      });
      const artifact = {
        id: `original_profile:${context.artifact.profileIdOrSlug}`,
        type: "original_profile",
        canonicalUrl: context.artifact.canonicalUrl,
        profileIdOrSlug: context.artifact.profileIdOrSlug,
        title: context.artifact.title,
        personId: person.id,
        lastSeenAt: Date.now()
      };
      await sendMessage({ type: "upsertArtifact", artifact });
      state.person = person;
    }
    renderContactName(state.person.displayName);
    contactIdEl.textContent = state.person.id;
    contactNotesEl.value = state.person.notes ?? "";
    statusSelectEl.value = state.person.statusId ?? "";
    renderContactTags();
    await loadLinks();
    renderFollowup();
    await renderDueList();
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
async function refreshProgress(silent = true) {
  try {
    const progress = await sendMessage({ type: "getStatusChangeProgress" });
    state.progress = progress;
    progressDailyEl.style.setProperty("--fill", `${progress.daily.percent}%`);
    progressWeeklyEl.style.setProperty("--fill", `${progress.weekly.percent}%`);
    progressDailyEl.title = `Dia: ${progress.daily.count} / ${progress.daily.target} (${progress.daily.percent}%)`;
    progressWeeklyEl.title = `Semana: ${progress.weekly.count} / ${progress.weekly.target} (${progress.weekly.percent}%)`;
    targetDailyEl.value = String(progress.daily.target ?? "");
    targetWeeklyEl.value = String(progress.weekly.target ?? "");
  } catch (error) {
    if (!silent) {
      const msg = error instanceof Error ? error.message : "Erro ao carregar progresso.";
      setStatus(msg, true);
    }
  }
}
async function addTag() {
  if (!state.person) {
    setStatus("Sincronize um contato antes.", true);
    return;
  }
  const tagId = tagSelectEl.value;
  if (!tagId) {
    setStatus("Selecione uma tag.", true);
    return;
  }
  const nextTags = Array.from(/* @__PURE__ */ new Set([...state.person.tags, tagId]));
  const person = await sendMessage({
    type: "updatePersonTags",
    personId: state.person.id,
    tags: nextTags
  });
  state.person = person;
  renderContactTags();
  setStatus("Tag adicionada.");
}
async function removeTag(tagId) {
  if (!state.person) {
    return;
  }
  const nextTags = state.person.tags.filter((id) => id !== tagId);
  const person = await sendMessage({
    type: "updatePersonTags",
    personId: state.person.id,
    tags: nextTags
  });
  state.person = person;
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
  if (!state.person) {
    setStatus("Sincronize um contato antes.", true);
    return;
  }
  const notes = contactNotesEl.value;
  const person = await sendMessage({
    type: "updatePersonNotes",
    personId: state.person.id,
    notes
  });
  state.person = person;
  setStatus("Notas salvas.");
}
async function searchByTag() {
  const tagId = searchTagEl.value;
  if (!tagId) {
    setStatus("Selecione uma tag para buscar.", true);
    return;
  }
  const persons = await sendMessage({
    type: "searchPersonsByTag",
    tagId
  });
  renderSearchResults(persons);
  setStatus(`Encontrados ${persons.length} contatos.`);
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
        type: "createPerson",
        displayName: participant.name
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
    type: "applyTagToPersons",
    tagId,
    personIds: state.groupMembers.map((m) => `person:${m.id}`)
  });
  setStatus("Tag aplicada no grupo.");
}
function formatDatetimeLocal(valueMs) {
  const date = new Date(valueMs);
  const pad = (n) => String(n).padStart(2, "0");
  const yyyy = date.getFullYear();
  const mm = pad(date.getMonth() + 1);
  const dd = pad(date.getDate());
  const hh = pad(date.getHours());
  const mi = pad(date.getMinutes());
  return `${yyyy}-${mm}-${dd}T${hh}:${mi}`;
}
function renderLinks() {
  linkedAccountsEl.innerHTML = "";
  if (!state.person) {
    linkedAccountsEl.textContent = "-";
    return;
  }
  const items = [];
  state.linkedIdentities.forEach((idn) => {
    const label = idn.platform === "whatsapp" ? `WhatsApp: ${idn.phoneE164 ?? idn.platformId}` : `Instagram: ${idn.handle ? `@${idn.handle}` : idn.platformId}`;
    items.push(label);
  });
  state.linkedArtifacts.forEach((a) => {
    items.push(`original.art.br: ${a.profileIdOrSlug}`);
  });
  if (items.length === 0) {
    linkedAccountsEl.textContent = "Nenhuma conta vinculada ainda.";
    return;
  }
  const ul = document.createElement("ul");
  items.forEach((text) => {
    const li = document.createElement("li");
    li.textContent = text;
    ul.appendChild(li);
  });
  linkedAccountsEl.appendChild(ul);
}
async function loadLinks() {
  if (!state.person) {
    return;
  }
  const data = await sendMessage({
    type: "listLinks",
    personId: state.person.id
  });
  state.linkedIdentities = data.identities ?? [];
  state.linkedArtifacts = data.artifacts ?? [];
  renderLinks();
}
function renderFollowup() {
  if (!state.person) {
    followupDatetimeEl.value = "";
    followupNoteEl.value = "";
    followupDueEl.textContent = "";
    return;
  }
  followupDatetimeEl.value = state.person.nextFollowupAt ? formatDatetimeLocal(state.person.nextFollowupAt) : "";
  followupNoteEl.value = state.person.followupNote ?? "";
  const now = Date.now();
  if (state.person.nextFollowupAt && state.person.nextFollowupAt <= now) {
    followupDueEl.textContent = "Follow-up: vencido (due).";
  } else if (state.person.nextFollowupAt) {
    followupDueEl.textContent = `Follow-up agendado: ${new Date(
      state.person.nextFollowupAt
    ).toLocaleString()}`;
  } else {
    followupDueEl.textContent = "Nenhum follow-up agendado.";
  }
}
async function renderDueList() {
  const withinMs = 7 * 24 * 60 * 60 * 1e3;
  const due = await sendMessage({ type: "listDueFollowups", withinMs });
  if (!due.length) {
    return;
  }
  const wrapper = document.createElement("div");
  const title = document.createElement("div");
  title.textContent = "Proximos follow-ups (7 dias):";
  wrapper.appendChild(title);
  const ul = document.createElement("ul");
  due.slice(0, 10).forEach((p) => {
    const li = document.createElement("li");
    const when = p.nextFollowupAt ? new Date(p.nextFollowupAt).toLocaleString() : "-";
    li.textContent = `${p.displayName} \u2014 ${when}`;
    ul.appendChild(li);
  });
  wrapper.appendChild(ul);
  followupDueEl.appendChild(document.createElement("hr"));
  followupDueEl.appendChild(wrapper);
}
function parseManualLinkInput(value) {
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  const urlMatch = trimmed.match(/instagram\.com\/direct\/t\/([^/?#]+)/i);
  if (urlMatch) {
    return { platform: "instagram", platformId: urlMatch[1], handle: null };
  }
  const handleMatch = trimmed.match(/^@?([A-Za-z0-9._]{2,})$/);
  if (handleMatch) {
    return {
      platform: "instagram",
      platformId: handleMatch[1],
      handle: handleMatch[1]
    };
  }
  const phone = trimmed.replace(/[^\d+]/g, "");
  if (phone.length >= 8) {
    return { platform: "whatsapp", platformId: phone, phoneE164: phone };
  }
  return null;
}
async function saveTemplate() {
  const name = templateNameEl.value.trim();
  if (!name) {
    setStatus("Digite o nome do template.", true);
    return;
  }
  const message = templateMessageEl.value.trim();
  if (!message) {
    setStatus("Digite a mensagem do template.", true);
    return;
  }
  const selectedId = templateSelectSettingsEl.value;
  if (selectedId) {
    const updated = await sendMessage({
      type: "updateTemplate",
      templateId: selectedId,
      name,
      message
    });
    await loadTemplates();
    templateSelectSettingsEl.value = updated.id;
    templateNameEl.value = updated.name;
    templateMessageEl.value = updated.message;
    setStatus("Template atualizado.");
    return;
  }
  const created = await sendMessage({
    type: "createTemplate",
    name,
    message
  });
  await loadTemplates();
  templateSelectSettingsEl.value = created.id;
  templateNameEl.value = created.name;
  templateMessageEl.value = created.message;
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
    const nextText = `${base}\r
${clipboardText}\r
`;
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
  const templateId = templateSelectSettingsEl.value;
  if (!templateId) {
    setStatus("Selecione um template.", true);
    return;
  }
  await sendMessage({ type: "deleteTemplate", templateId });
  await loadTemplates();
  templateNameEl.value = "";
  templateMessageEl.value = "";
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
  if (!state.person) {
    return;
  }
  void sendMessage({
    type: "updatePersonStatus",
    personId: state.person.id,
    statusId: statusSelectEl.value || null
  }).then((person) => {
    state.person = person;
    setStatus("Status atualizado.");
    void refreshProgress();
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
templateSelectSettingsEl.addEventListener("change", () => {
  const templateId = templateSelectSettingsEl.value;
  if (!templateId) {
    templateNameEl.value = "";
    templateMessageEl.value = "";
    return;
  }
  const template = state.templates.find((item) => item.id === templateId);
  if (!template) {
    templateNameEl.value = "";
    templateMessageEl.value = "";
    return;
  }
  templateNameEl.value = template.name;
  templateMessageEl.value = template.message;
});
openSettingsButton.addEventListener("click", () => {
  openSettings();
});
closeSettingsButton.addEventListener("click", () => {
  closeSettings();
});
saveFollowupButton.addEventListener("click", () => {
  if (!state.person) {
    setStatus("Sincronize um contato antes.", true);
    return;
  }
  const dt = followupDatetimeEl.value;
  const nextFollowupAt = dt ? new Date(dt).getTime() : null;
  const followupNote = followupNoteEl.value ?? "";
  void sendMessage({
    type: "updatePersonFollowup",
    personId: state.person.id,
    nextFollowupAt,
    followupNote
  }).then((person) => {
    state.person = person;
    renderFollowup();
    setStatus("Follow-up salvo.");
  });
});
manualLinkButton.addEventListener("click", () => {
  if (!state.person) {
    setStatus("Sincronize um contato antes.", true);
    return;
  }
  const parsed = parseManualLinkInput(manualLinkInputEl.value);
  if (!parsed) {
    setStatus("Nao entendi. Cole um telefone, @handle, ou URL do Direct.", true);
    return;
  }
  void sendMessage({
    type: "getOrCreatePersonForIdentity",
    identity: {
      platform: parsed.platform,
      platformId: parsed.platformId,
      handle: parsed.handle ?? null,
      phoneE164: parsed.phoneE164 ?? null,
      displayName: null,
      url: null
    },
    allowAutoLink: false
  }).then(
    ({ identity }) => sendMessage({
      type: "linkIdentityToPerson",
      identityId: identity.id,
      personId: state.person.id
    })
  ).then(() => loadLinks()).then(() => {
    manualLinkInputEl.value = "";
    setStatus("Conta vinculada.");
  }).catch((error) => {
    const msg = error instanceof Error ? error.message : "Erro ao vincular.";
    setStatus(msg, true);
  });
});
createCalendarEventButton.addEventListener("click", () => {
  if (!state.person) {
    setStatus("Sincronize um contato antes.", true);
    return;
  }
  void sendMessage({ type: "googleCreateCalendarEvent", personId: state.person.id }).then(() => setStatus("Evento criado no Google Calendar.")).catch((error) => {
    const msg = error instanceof Error ? error.message : "Erro ao criar evento.";
    setStatus(msg, true);
  });
});
saveTargetsButton.addEventListener("click", () => {
  const dailyTarget = Number(targetDailyEl.value);
  const weeklyTarget = Number(targetWeeklyEl.value);
  if (!Number.isFinite(dailyTarget) || !Number.isFinite(weeklyTarget)) {
    setStatus("Metas invalidas.", true);
    return;
  }
  void sendMessage({
    type: "updateTargets",
    dailyTarget,
    weeklyTarget
  }).then(() => refreshProgress(false)).then(() => setStatus("Metas salvas.")).catch((error) => {
    const msg = error instanceof Error ? error.message : "Erro ao salvar metas.";
    setStatus(msg, true);
  });
});
async function init() {
  try {
    await refreshProgress();
    await loadStatuses();
    await loadTags();
    await loadTemplates();
    await refreshContext();
    closeSettings();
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
