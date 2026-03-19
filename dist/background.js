// src/storage/db.ts
var DB_NAME = "waffle";
var DB_VERSION = 5;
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
      const tx = request.transaction;
      if (!tx) {
        return;
      }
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
      if (!db.objectStoreNames.contains("persons")) {
        db.createObjectStore("persons", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("identities")) {
        db.createObjectStore("identities", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("artifacts")) {
        db.createObjectStore("artifacts", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("statusChangeEvents")) {
        db.createObjectStore("statusChangeEvents", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("settings")) {
        db.createObjectStore("settings", { keyPath: "id" });
      }
      try {
        const contactsStore = tx.objectStore("contacts");
        const personsStore = tx.objectStore("persons");
        const identitiesStore = tx.objectStore("identities");
        const readAll = contactsStore.getAll();
        readAll.onsuccess = () => {
          const contacts = readAll.result ?? [];
          const now = Date.now();
          for (const contact of contacts) {
            const person = {
              id: `person:${contact.id}`,
              displayName: contact.name,
              tags: contact.tags ?? [],
              statusId: contact.statusId ?? null,
              notes: contact.notes ?? "",
              nextFollowupAt: null,
              followupNote: "",
              lastUpdated: contact.lastUpdated ?? now
            };
            personsStore.put(person);
            const identity = {
              id: `whatsapp:${contact.id}`,
              platform: "whatsapp",
              platformId: contact.id,
              handle: null,
              displayName: contact.name ?? null,
              phoneE164: null,
              url: null,
              personId: person.id,
              lastSeenAt: now
            };
            identitiesStore.put(identity);
          }
        };
      } catch {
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
var DEFAULT_TARGETS = {
  id: "targets",
  dailyTarget: 25,
  weeklyTarget: 125,
  timezone: "America/Sao_Paulo"
};
async function getTargets() {
  const existing = await transaction(
    "settings",
    "readonly",
    (store) => store.get("targets")
  );
  if (existing?.dailyTarget && existing?.weeklyTarget) {
    return { ...DEFAULT_TARGETS, ...existing, id: "targets" };
  }
  await transaction("settings", "readwrite", (store) => store.put(DEFAULT_TARGETS));
  return DEFAULT_TARGETS;
}
async function updateTargets(input) {
  const dailyTarget = Number.isFinite(input.dailyTarget) ? Math.max(0, Math.floor(input.dailyTarget)) : DEFAULT_TARGETS.dailyTarget;
  const weeklyTarget = Number.isFinite(input.weeklyTarget) ? Math.max(0, Math.floor(input.weeklyTarget)) : DEFAULT_TARGETS.weeklyTarget;
  const next = {
    id: "targets",
    dailyTarget,
    weeklyTarget,
    timezone: "America/Sao_Paulo"
  };
  await transaction("settings", "readwrite", (store) => store.put(next));
  return next;
}
async function addStatusChangeEvent(input) {
  const event = { ...input, id: generateId() };
  await transaction("statusChangeEvents", "readwrite", (store) => store.add(event));
  return event;
}
async function listStatusChangeEvents() {
  return transaction("statusChangeEvents", "readonly", (store) => store.getAll());
}
function normalizeStrongPhoneE164(value) {
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  const asDigitsPlus = trimmed.replace(/[^\d+]/g, "");
  if (!asDigitsPlus) {
    return null;
  }
  if (asDigitsPlus.startsWith("+")) {
    const digits2 = asDigitsPlus.slice(1).replace(/\D/g, "");
    return digits2 ? `+${digits2}` : null;
  }
  const digits = asDigitsPlus.replace(/\D/g, "");
  return digits ? `+${digits}` : null;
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
async function getPerson(id) {
  return transaction("persons", "readonly", (store) => store.get(id));
}
async function putPerson(person) {
  await transaction("persons", "readwrite", (store) => store.put(person));
  return person;
}
async function updatePersonDisplayName(id, displayName) {
  const person = await getPerson(id);
  if (!person) {
    throw new Error("Person not found.");
  }
  const next = displayName.trim();
  if (!next) {
    return person;
  }
  const updated = { ...person, displayName: next, lastUpdated: Date.now() };
  return putPerson(updated);
}
async function updatePersonTags(id, tags) {
  const person = await getPerson(id);
  if (!person) {
    throw new Error("Person not found.");
  }
  const updated = {
    ...person,
    tags: Array.from(new Set(tags)),
    lastUpdated: Date.now()
  };
  return putPerson(updated);
}
async function updatePersonNotes(id, notes) {
  const person = await getPerson(id);
  if (!person) {
    throw new Error("Person not found.");
  }
  const updated = { ...person, notes, lastUpdated: Date.now() };
  return putPerson(updated);
}
async function updatePersonStatus(id, statusId) {
  const person = await getPerson(id);
  if (!person) {
    throw new Error("Person not found.");
  }
  const updated = { ...person, statusId, lastUpdated: Date.now() };
  return putPerson(updated);
}
async function updatePersonFollowup(id, nextFollowupAt, followupNote) {
  const person = await getPerson(id);
  if (!person) {
    throw new Error("Person not found.");
  }
  const updated = {
    ...person,
    nextFollowupAt,
    followupNote,
    lastUpdated: Date.now()
  };
  return putPerson(updated);
}
async function listPersons() {
  return transaction("persons", "readonly", (store) => store.getAll());
}
async function searchPersonsByTag(tagId) {
  const persons = await listPersons();
  return persons.filter((person) => person.tags.includes(tagId));
}
async function applyTagToPersons(tagId, personIds) {
  const updated = [];
  for (const id of personIds) {
    const person = await getPerson(id);
    if (!person) {
      continue;
    }
    const tags = Array.from(/* @__PURE__ */ new Set([...person.tags ?? [], tagId]));
    updated.push(await updatePersonTags(id, tags));
  }
  return updated;
}
async function getIdentity(id) {
  return transaction("identities", "readonly", (store) => store.get(id));
}
async function listIdentities() {
  return transaction("identities", "readonly", (store) => store.getAll());
}
async function listIdentitiesByPerson(personId) {
  const identities = await listIdentities();
  return identities.filter((identity) => identity.personId === personId);
}
async function upsertArtifact(artifact) {
  await transaction("artifacts", "readwrite", (store) => store.put(artifact));
  return artifact;
}
async function listArtifacts() {
  return transaction("artifacts", "readonly", (store) => store.getAll());
}
async function listArtifactsByPerson(personId) {
  const artifacts = await listArtifacts();
  return artifacts.filter((artifact) => artifact.personId === personId);
}
async function createPerson(displayName) {
  const now = Date.now();
  const person = {
    id: `person:${generateId()}`,
    displayName: displayName.trim() || "Unknown",
    tags: [],
    statusId: null,
    notes: "",
    nextFollowupAt: null,
    followupNote: "",
    lastUpdated: now
  };
  await putPerson(person);
  return person;
}
async function findPersonByStrongIdentifier(input) {
  const phoneE164 = input.phoneE164 ? normalizeStrongPhoneE164(input.phoneE164) : null;
  const handle = input.handle?.trim().toLowerCase() ?? null;
  const identities = await listIdentities();
  const match = identities.find((identity) => {
    if (phoneE164 && identity.phoneE164 && identity.phoneE164 === phoneE164) {
      return true;
    }
    if (handle && identity.handle && identity.handle.trim().toLowerCase() === handle) {
      return true;
    }
    return false;
  });
  if (!match) {
    return void 0;
  }
  return getPerson(match.personId);
}
async function getOrCreatePersonForIdentity(input) {
  const id = `${input.platform}:${input.platformId}`;
  const existing = await getIdentity(id);
  const now = Date.now();
  if (existing) {
    const incomingDisplayName = input.displayName?.trim() || null;
    const identity2 = {
      ...existing,
      handle: input.handle ?? existing.handle ?? null,
      displayName: incomingDisplayName ?? existing.displayName ?? null,
      phoneE164: normalizeStrongPhoneE164(input.phoneE164 ?? existing.phoneE164 ?? "") ?? existing.phoneE164 ?? null,
      url: input.url ?? existing.url ?? null,
      lastSeenAt: now
    };
    await transaction("identities", "readwrite", (store) => store.put(identity2));
    const person2 = await getPerson(identity2.personId);
    if (!person2) {
      const created = await createPerson(identity2.displayName ?? "Unknown");
      const repaired = { ...identity2, personId: created.id };
      await transaction("identities", "readwrite", (store) => store.put(repaired));
      return { person: created, identity: repaired, autoLinked: false };
    }
    if (incomingDisplayName) {
      const current = person2.displayName?.trim() ?? "";
      const looksAuto = !current || current.toLowerCase() === "unknown" || current.startsWith("original:") || current === existing.displayName || current === existing.handle;
      if (looksAuto && current !== incomingDisplayName) {
        const updatedPerson = await updatePersonDisplayName(person2.id, incomingDisplayName);
        return { person: updatedPerson, identity: identity2, autoLinked: false };
      }
    }
    return { person: person2, identity: identity2, autoLinked: false };
  }
  const allowAutoLink = input.allowAutoLink ?? true;
  const strongMatch = allowAutoLink && (input.phoneE164 || input.handle) ? await findPersonByStrongIdentifier({
    phoneE164: input.phoneE164 ?? null,
    handle: input.handle ?? null
  }) : void 0;
  const person = strongMatch ?? await createPerson(input.displayName ?? input.handle ?? "Unknown");
  const identity = {
    id,
    platform: input.platform,
    platformId: input.platformId,
    handle: input.handle ?? null,
    displayName: input.displayName ?? null,
    phoneE164: normalizeStrongPhoneE164(input.phoneE164 ?? "") ?? null,
    url: input.url ?? null,
    personId: person.id,
    lastSeenAt: now
  };
  await transaction("identities", "readwrite", (store) => store.put(identity));
  return { person, identity, autoLinked: Boolean(strongMatch) };
}
async function linkIdentityToPerson(identityId, personId) {
  const identity = await getIdentity(identityId);
  if (!identity) {
    throw new Error("Identity not found.");
  }
  const person = await getPerson(personId);
  if (!person) {
    throw new Error("Person not found.");
  }
  const updated = { ...identity, personId, lastSeenAt: Date.now() };
  await transaction("identities", "readwrite", (store) => store.put(updated));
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
async function updateTemplate(templateId, name, message) {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error("Template name is required.");
  }
  if (!message.trim()) {
    throw new Error("Template message is required.");
  }
  const existing = await transaction(
    "templates",
    "readonly",
    (store) => store.get(templateId)
  );
  if (!existing) {
    throw new Error("Template not found.");
  }
  const next = {
    id: templateId,
    name: trimmed,
    message,
    createdAt: existing.createdAt
  };
  await transaction("templates", "readwrite", (store) => store.put(next));
  return next;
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
async function getGoogleAuthToken(interactive) {
  return new Promise((resolve, reject) => {
    chrome.identity.getAuthToken({ interactive }, (token) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      if (!token) {
        reject(new Error("Token nao encontrado."));
        return;
      }
      resolve(token);
    });
  });
}
async function removeGoogleAuthToken(token) {
  return new Promise((resolve, reject) => {
    chrome.identity.removeCachedAuthToken({ token }, () => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      resolve();
    });
  });
}
async function revokeToken(token) {
  try {
    await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" }
    });
  } catch {
  }
}
function safeLine(value) {
  const trimmed = (value ?? "").trim();
  return trimmed ? trimmed : "-";
}
function parseGmtOffsetMinutes(value) {
  const match = value.match(/([+-])(\d{1,2})(?::?(\d{2}))?$/);
  if (!match) {
    return 0;
  }
  const sign = match[1] === "-" ? -1 : 1;
  const hours = Number(match[2] ?? "0");
  const minutes = Number(match[3] ?? "0");
  return sign * (hours * 60 + minutes);
}
function getTimeZoneOffsetMinutes(timeZone, utcMs) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    timeZoneName: "shortOffset",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).formatToParts(new Date(utcMs));
  const tzName = parts.find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  return parseGmtOffsetMinutes(tzName.replace("UTC", "GMT"));
}
function getZonedParts(timeZone, utcMs) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short"
  }).formatToParts(new Date(utcMs));
  const get = (type) => parts.find((p) => p.type === type)?.value ?? "";
  const year = Number(get("year"));
  const month = Number(get("month"));
  const day = Number(get("day"));
  const weekday = get("weekday");
  return { year, month, day, weekday };
}
function zonedStartOfDayUtcMs(timeZone, utcMs) {
  const { year, month, day } = getZonedParts(timeZone, utcMs);
  let guessUtc = Date.UTC(year, month - 1, day, 0, 0, 0, 0);
  let offsetMin = getTimeZoneOffsetMinutes(timeZone, guessUtc);
  let result = guessUtc - offsetMin * 6e4;
  offsetMin = getTimeZoneOffsetMinutes(timeZone, result);
  result = guessUtc - offsetMin * 6e4;
  return result;
}
function zonedStartOfWeekUtcMs(timeZone, utcMs) {
  const dayStart = zonedStartOfDayUtcMs(timeZone, utcMs);
  const { weekday } = getZonedParts(timeZone, utcMs);
  const map = {
    Mon: 0,
    Tue: 1,
    Wed: 2,
    Thu: 3,
    Fri: 4,
    Sat: 5,
    Sun: 6
  };
  const daysSinceMonday = map[weekday] ?? 0;
  return dayStart - daysSinceMonday * 24 * 60 * 60 * 1e3;
}
async function computeStatusProgress() {
  const targets = await getTargets();
  const now = Date.now();
  const tz = targets.timezone;
  const dayStart = zonedStartOfDayUtcMs(tz, now);
  const weekStart = zonedStartOfWeekUtcMs(tz, now);
  const events = await listStatusChangeEvents();
  const dailySet = /* @__PURE__ */ new Set();
  const weeklySet = /* @__PURE__ */ new Set();
  for (const ev of events) {
    if (ev.atMs >= weekStart && ev.atMs <= now) {
      weeklySet.add(ev.personId);
      if (ev.atMs >= dayStart) {
        dailySet.add(ev.personId);
      }
    }
  }
  const dailyCount = dailySet.size;
  const weeklyCount = weeklySet.size;
  const dailyTarget = targets.dailyTarget || 0;
  const weeklyTarget = targets.weeklyTarget || 0;
  const pct = (count, target) => target > 0 ? Math.max(0, Math.min(100, Math.round(count / target * 100))) : 0;
  return {
    timezone: tz,
    daily: {
      count: dailyCount,
      target: dailyTarget,
      percent: pct(dailyCount, dailyTarget)
    },
    weekly: {
      count: weeklyCount,
      target: weeklyTarget,
      percent: pct(weeklyCount, weeklyTarget)
    }
  };
}
async function getActiveSupportedTab() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const active = tabs.find((tab) => Boolean(tab?.active)) ?? tabs[0];
  if (!active?.url) {
    return void 0;
  }
  const url = String(active.url);
  const isSupported = url.includes("web.whatsapp.com") || url.includes("instagram.com") || url.includes("original.art.br");
  if (!isSupported) {
    return void 0;
  }
  return active;
}
async function sendToActiveTab(payload) {
  const tab = await getActiveSupportedTab();
  if (!tab?.id) {
    throw new Error(
      "Abra WhatsApp Web, Instagram ou original.art.br para sincronizar."
    );
  }
  try {
    return await chrome.tabs.sendMessage(tab.id, payload);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erro ao falar com a aba ativa.";
    if (message.includes("Receiving end does not exist")) {
      throw new Error(
        "Recarregue a aba para ativar a extensao."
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
          case "getActiveContext": {
            const data = await sendToActiveTab({
              type: "getActiveContext"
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
          case "updateTemplate": {
            const template = await updateTemplate(
              message.templateId,
              message.name,
              message.message
            );
            respond({ ok: true, data: template });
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
          case "getOrCreatePersonForIdentity": {
            const data = await getOrCreatePersonForIdentity({
              ...message.identity,
              allowAutoLink: message.allowAutoLink ?? true
            });
            respond({ ok: true, data });
            break;
          }
          case "getPerson": {
            const person = await getPerson(message.personId);
            respond({ ok: true, data: person });
            break;
          }
          case "createPerson": {
            const person = await createPerson(message.displayName);
            respond({ ok: true, data: person });
            break;
          }
          case "updatePersonTags": {
            const person = await updatePersonTags(message.personId, message.tags);
            respond({ ok: true, data: person });
            break;
          }
          case "updatePersonNotes": {
            const person = await updatePersonNotes(message.personId, message.notes);
            respond({ ok: true, data: person });
            break;
          }
          case "updatePersonStatus": {
            const before = await getPerson(message.personId);
            const beforeStatus = before?.statusId ?? null;
            const nextStatus = message.statusId ?? null;
            if (before && beforeStatus !== nextStatus) {
              await addStatusChangeEvent({
                personId: before.id,
                fromStatusId: beforeStatus,
                toStatusId: nextStatus,
                atMs: Date.now()
              });
            }
            const person = await updatePersonStatus(message.personId, nextStatus);
            respond({ ok: true, data: person });
            break;
          }
          case "updatePersonFollowup": {
            const person = await updatePersonFollowup(
              message.personId,
              message.nextFollowupAt,
              message.followupNote
            );
            respond({ ok: true, data: person });
            break;
          }
          case "searchPersonsByTag": {
            const persons = await searchPersonsByTag(message.tagId);
            respond({ ok: true, data: persons });
            break;
          }
          case "applyTagToPersons": {
            const persons = await applyTagToPersons(message.tagId, message.personIds);
            respond({ ok: true, data: persons });
            break;
          }
          case "listDueFollowups": {
            const now = Date.now();
            const withinMs = typeof message.withinMs === "number" && message.withinMs > 0 ? message.withinMs : 0;
            const persons = await listPersons();
            const due = persons.filter((p) => typeof p.nextFollowupAt === "number" && p.nextFollowupAt).filter((p) => {
              const at = p.nextFollowupAt;
              return at <= now + withinMs;
            }).sort((a, b) => (a.nextFollowupAt ?? 0) - (b.nextFollowupAt ?? 0)).slice(0, 50);
            respond({ ok: true, data: due });
            break;
          }
          case "listLinks": {
            const [identities, artifacts] = await Promise.all([
              listIdentitiesByPerson(message.personId),
              listArtifactsByPerson(message.personId)
            ]);
            respond({ ok: true, data: { identities, artifacts } });
            break;
          }
          case "linkIdentityToPerson": {
            const identity = await linkIdentityToPerson(
              message.identityId,
              message.personId
            );
            respond({ ok: true, data: identity });
            break;
          }
          case "upsertArtifact": {
            const artifact = await upsertArtifact(message.artifact);
            respond({ ok: true, data: artifact });
            break;
          }
          case "googleConnect": {
            const token = await getGoogleAuthToken(true);
            respond({ ok: true, data: { connected: Boolean(token) } });
            break;
          }
          case "googleDisconnect": {
            const token = await getGoogleAuthToken(false);
            await removeGoogleAuthToken(token);
            await revokeToken(token);
            respond({ ok: true, data: { connected: false } });
            break;
          }
          case "googleCreateCalendarEvent": {
            const person = await getPerson(message.personId);
            if (!person) {
              throw new Error("Person not found.");
            }
            if (!person.nextFollowupAt) {
              throw new Error("Defina uma data/hora de follow-up primeiro.");
            }
            const { identities, artifacts } = {
              identities: await listIdentitiesByPerson(person.id),
              artifacts: await listArtifactsByPerson(person.id)
            };
            const descriptionLines = [];
            descriptionLines.push(`Status: ${safeLine(person.statusId)}`);
            descriptionLines.push(`Tags: ${(person.tags ?? []).join(", ") || "-"}`);
            descriptionLines.push("");
            descriptionLines.push("Notas:");
            descriptionLines.push(safeLine(person.notes));
            descriptionLines.push("");
            descriptionLines.push("Links:");
            identities.forEach((i) => {
              if (i.platform === "instagram") {
                descriptionLines.push(
                  `Instagram: ${i.handle ? `@${i.handle}` : i.platformId} ${i.url ? `(${i.url})` : ""}`
                );
              } else {
                descriptionLines.push(
                  `WhatsApp: ${i.phoneE164 ?? i.platformId} ${i.url ? `(${i.url})` : ""}`
                );
              }
            });
            artifacts.forEach((a) => {
              descriptionLines.push(`original.art.br: ${a.canonicalUrl}`);
            });
            const token = await getGoogleAuthToken(true);
            const start = new Date(person.nextFollowupAt);
            const end = new Date(person.nextFollowupAt + 30 * 60 * 1e3);
            const event = {
              summary: `Follow up: ${person.displayName}`,
              description: descriptionLines.join("\n"),
              start: { dateTime: start.toISOString() },
              end: { dateTime: end.toISOString() }
            };
            const res = await fetch(
              "https://www.googleapis.com/calendar/v3/calendars/primary/events",
              {
                method: "POST",
                headers: {
                  Authorization: `Bearer ${token}`,
                  "Content-Type": "application/json"
                },
                body: JSON.stringify(event)
              }
            );
            if (!res.ok) {
              const text = await res.text().catch(() => "");
              throw new Error(`Google Calendar erro: ${res.status} ${text}`.trim());
            }
            const created = await res.json();
            respond({ ok: true, data: created });
            break;
          }
          case "getStatusChangeProgress": {
            const progress = await computeStatusProgress();
            respond({ ok: true, data: progress });
            break;
          }
          case "updateTargets": {
            const next = await updateTargets({
              dailyTarget: message.dailyTarget,
              weeklyTarget: message.weeklyTarget
            });
            respond({ ok: true, data: next });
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
