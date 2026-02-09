// src/storage/db.ts
var DB_NAME = "waffle";
var DB_VERSION = 3;
var DEFAULT_TAGS = [];
var DEFAULT_STATUSES = [
  "contato inicial",
  "interessado",
  "agendando",
  "cadastrado",
  "onboarding",
  "follow up",
  "success"
];
var dbPromise = null;
function openDb() {
  if (dbPromise) {
    return dbPromise;
  }
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("tags")) {
        db.createObjectStore("tags", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("statuses")) {
        db.createObjectStore("statuses", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("templates")) {
        db.createObjectStore("templates", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("contacts")) {
        db.createObjectStore("contacts", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("groups")) {
        db.createObjectStore("groups", { keyPath: "id" });
      }
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
  return dbPromise;
}
function transaction(storeName, mode, handler) {
  return openDb().then(
    (db) => new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      const request = handler(store);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    })
  );
}
function generateId() {
  if (crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}
async function ensureDefaultTags() {
  const count = await transaction(
    "tags",
    "readonly",
    (store) => store.count()
  );
  if (count > 0) {
    return;
  }
  if (DEFAULT_TAGS.length === 0) {
    return;
  }
  await Promise.all(
    DEFAULT_TAGS.map((name) => {
      const tag = { id: generateId(), name, isDefault: true };
      return transaction("tags", "readwrite", (store) => store.add(tag));
    })
  );
}
async function ensureDefaultStatuses() {
  const count = await transaction(
    "statuses",
    "readonly",
    (store) => store.count()
  );
  if (count === 0) {
    await Promise.all(
      DEFAULT_STATUSES.map((name, index) => {
        const status = {
          id: generateId(),
          name,
          isDefault: true,
          order: index
        };
        return transaction("statuses", "readwrite", (store) => store.add(status));
      })
    );
  }
  await ensureStatusOrder();
}
async function listTags() {
  return transaction("tags", "readonly", (store) => store.getAll());
}
async function listStatuses() {
  const statuses = await transaction(
    "statuses",
    "readonly",
    (store) => store.getAll()
  );
  return [...statuses].sort((a, b) => {
    const orderA = typeof a.order === "number" ? a.order : DEFAULT_STATUSES.findIndex(
      (name) => name.toLowerCase() === a.name.toLowerCase()
    );
    const orderB = typeof b.order === "number" ? b.order : DEFAULT_STATUSES.findIndex(
      (name) => name.toLowerCase() === b.name.toLowerCase()
    );
    const safeA = orderA >= 0 ? orderA : 999;
    const safeB = orderB >= 0 ? orderB : 999;
    if (safeA !== safeB) {
      return safeA - safeB;
    }
    return a.name.localeCompare(b.name);
  });
}
async function createTag(name) {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error("Tag name is required.");
  }
  const existing = await listTags();
  const found = existing.find(
    (tag2) => tag2.name.toLowerCase() === trimmed.toLowerCase()
  );
  if (found) {
    return found;
  }
  const tag = { id: generateId(), name: trimmed, isDefault: false };
  await transaction("tags", "readwrite", (store) => store.add(tag));
  return tag;
}
async function getContact(id) {
  return transaction("contacts", "readonly", (store) => store.get(id));
}
async function upsertContact(id, name) {
  const existing = await getContact(id);
  const now = Date.now();
  const contact = existing ? { ...existing, name, lastUpdated: now } : { id, name, tags: [], statusId: null, notes: "", lastUpdated: now };
  await transaction("contacts", "readwrite", (store) => store.put(contact));
  return contact;
}
async function updateContactTags(id, tags) {
  const contact = await getContact(id);
  if (!contact) {
    throw new Error("Contact not found.");
  }
  const updated = {
    ...contact,
    tags: Array.from(new Set(tags)),
    lastUpdated: Date.now()
  };
  await transaction("contacts", "readwrite", (store) => store.put(updated));
  return updated;
}
async function updateContactNotes(id, notes) {
  const contact = await getContact(id);
  if (!contact) {
    throw new Error("Contact not found.");
  }
  const updated = { ...contact, notes, lastUpdated: Date.now() };
  await transaction("contacts", "readwrite", (store) => store.put(updated));
  return updated;
}
async function updateContactStatus(id, statusId) {
  const contact = await getContact(id);
  if (!contact) {
    throw new Error("Contact not found.");
  }
  const updated = { ...contact, statusId, lastUpdated: Date.now() };
  await transaction("contacts", "readwrite", (store) => store.put(updated));
  return updated;
}
async function searchContactsByTag(tagId) {
  const contacts = await transaction(
    "contacts",
    "readonly",
    (store) => store.getAll()
  );
  return contacts.filter((contact) => contact.tags.includes(tagId));
}
async function applyTagToContacts(tagId, contactIds) {
  const updated = [];
  for (const id of contactIds) {
    const contact = await getContact(id);
    if (!contact) {
      continue;
    }
    const tags = Array.from(/* @__PURE__ */ new Set([...contact.tags, tagId]));
    const nextContact = {
      ...contact,
      tags,
      lastUpdated: Date.now()
    };
    await transaction("contacts", "readwrite", (store) => store.put(nextContact));
    updated.push(nextContact);
  }
  return updated;
}
async function upsertGroup(id, name, memberIds) {
  const now = Date.now();
  const group = {
    id,
    name,
    memberIds,
    lastUpdated: now
  };
  await transaction("groups", "readwrite", (store) => store.put(group));
  return group;
}
async function listTemplates() {
  return transaction("templates", "readonly", (store) => store.getAll());
}
async function createTemplate(name, message) {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error("Template name is required.");
  }
  if (!message.trim()) {
    throw new Error("Template message is required.");
  }
  const template = {
    id: generateId(),
    name: trimmed,
    message,
    createdAt: Date.now()
  };
  await transaction("templates", "readwrite", (store) => store.add(template));
  return template;
}
async function deleteTemplate(id) {
  await transaction("templates", "readwrite", (store) => store.delete(id));
}
async function ensureStatusOrder() {
  const statuses = await transaction(
    "statuses",
    "readonly",
    (store) => store.getAll()
  );
  const updates = statuses.filter((status) => typeof status.order !== "number").map((status) => {
    const order = DEFAULT_STATUSES.findIndex(
      (name) => name.toLowerCase() === status.name.toLowerCase()
    );
    return {
      ...status,
      order: order >= 0 ? order : 999
    };
  });
  await Promise.all(
    updates.map(
      (status) => transaction("statuses", "readwrite", (store) => store.put(status))
    )
  );
}

// src/background.ts
async function getActiveWhatsAppTab() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  return tabs.find((tab) => tab.url?.includes("web.whatsapp.com"));
}
async function sendToActiveTab(payload) {
  const tab = await getActiveWhatsAppTab();
  if (!tab?.id) {
    throw new Error("Abra o WhatsApp Web para sincronizar.");
  }
  try {
    return await chrome.tabs.sendMessage(tab.id, payload);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erro ao falar com o WhatsApp Web.";
    if (message.includes("Receiving end does not exist")) {
      throw new Error(
        "Recarregue a aba do WhatsApp Web para ativar a extensao."
      );
    }
    throw new Error(message);
  }
}
chrome.runtime.onInstalled.addListener(() => {
  void ensureDefaultTags();
  void ensureDefaultStatuses();
});
chrome.runtime.onStartup.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {
  });
});
chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {
  });
});
chrome.action.onClicked.addListener(async (tab) => {
  if (!tab.id) {
    return;
  }
  try {
    await chrome.sidePanel.setOptions({
      tabId: tab.id,
      path: "sidepanel/index.html",
      enabled: true
    });
    await chrome.sidePanel.open({ tabId: tab.id });
  } catch (error) {
    console.warn("Failed to open side panel", error);
  }
});
chrome.runtime.onMessage.addListener(
  (message, _sender, sendResponse) => {
    const respond = (response) => {
      sendResponse(response);
    };
    const handle = async () => {
      try {
        await ensureDefaultTags();
        await ensureDefaultStatuses();
        switch (message.type) {
          case "getActiveChatContext": {
            const data = await sendToActiveTab({
              type: "getChatContext"
            });
            respond({ ok: true, data });
            break;
          }
          case "getGroupParticipants": {
            const data = await sendToActiveTab({
              type: "getGroupParticipants"
            });
            respond({ ok: true, data });
            break;
          }
          case "getTypingText": {
            const data = await sendToActiveTab({
              type: "getTypingText"
            });
            respond({ ok: true, data });
            break;
          }
          case "setTypingText": {
            const data = await sendToActiveTab({
              type: "setTypingText",
              text: message.text
            });
            respond({ ok: true, data });
            break;
          }
          case "listTags": {
            const tags = await listTags();
            respond({ ok: true, data: tags });
            break;
          }
          case "listStatuses": {
            const statuses = await listStatuses();
            respond({ ok: true, data: statuses });
            break;
          }
          case "createTag": {
            const tag = await createTag(message.name);
            respond({ ok: true, data: tag });
            break;
          }
          case "createTemplate": {
            const template = await createTemplate(message.name, message.message);
            respond({ ok: true, data: template });
            break;
          }
          case "listTemplates": {
            const templates = await listTemplates();
            respond({ ok: true, data: templates });
            break;
          }
          case "deleteTemplate": {
            await deleteTemplate(message.templateId);
            respond({ ok: true });
            break;
          }
          case "getContact": {
            const contact = await getContact(message.id);
            respond({ ok: true, data: contact });
            break;
          }
          case "upsertContact": {
            const contact = await upsertContact(message.id, message.name);
            respond({ ok: true, data: contact });
            break;
          }
          case "updateContactTags": {
            const contact = await updateContactTags(message.id, message.tags);
            respond({ ok: true, data: contact });
            break;
          }
          case "updateContactNotes": {
            const contact = await updateContactNotes(message.id, message.notes);
            respond({ ok: true, data: contact });
            break;
          }
          case "updateContactStatus": {
            const contact = await updateContactStatus(
              message.id,
              message.statusId
            );
            respond({ ok: true, data: contact });
            break;
          }
          case "searchContactsByTag": {
            const contacts = await searchContactsByTag(message.tagId);
            respond({ ok: true, data: contacts });
            break;
          }
          case "applyTagToContacts": {
            const contacts = await applyTagToContacts(
              message.tagId,
              message.contactIds
            );
            respond({ ok: true, data: contacts });
            break;
          }
          case "upsertGroup": {
            const group = await upsertGroup(
              message.id,
              message.name,
              message.memberIds
            );
            respond({ ok: true, data: group });
            break;
          }
          default:
            respond({ ok: false, error: "Mensagem desconhecida." });
        }
      } catch (error) {
        const message2 = error instanceof Error ? error.message : "Erro inesperado.";
        respond({ ok: false, error: message2 });
      }
    };
    void handle();
    return true;
  }
);
//# sourceMappingURL=background.js.map
