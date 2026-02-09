export type Tag = {
  id: string;
  name: string;
  isDefault: boolean;
};

export type Contact = {
  id: string;
  name: string;
  tags: string[];
  statusId: string | null;
  notes: string;
  lastUpdated: number;
};

export type Status = {
  id: string;
  name: string;
  isDefault: boolean;
  order: number;
};

export type Template = {
  id: string;
  name: string;
  message: string;
  createdAt: number;
};

export type Group = {
  id: string;
  name: string;
  memberIds: string[];
  lastUpdated: number;
};

const DB_NAME = "waffle";
const DB_VERSION = 3;

const DEFAULT_TAGS: string[] = [];

const DEFAULT_STATUSES = [
  "contato inicial",
  "interessado",
  "agendando",
  "cadastrado",
  "onboarding",
  "follow up",
  "success",
];

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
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

function transaction<T>(
  storeName: "tags" | "contacts" | "groups" | "statuses" | "templates",
  mode: IDBTransactionMode,
  handler: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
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

export async function ensureDefaultTags() {
  const count = await transaction("tags", "readonly", (store) =>
    store.count()
  );
  if (count > 0) {
    return;
  }
  if (DEFAULT_TAGS.length === 0) {
    return;
  }
  await Promise.all(
    DEFAULT_TAGS.map((name) => {
      const tag: Tag = { id: generateId(), name, isDefault: true };
      return transaction("tags", "readwrite", (store) => store.add(tag));
    })
  );
}

export async function ensureDefaultStatuses() {
  const count = await transaction("statuses", "readonly", (store) =>
    store.count()
  );
  if (count === 0) {
    await Promise.all(
      DEFAULT_STATUSES.map((name, index) => {
        const status: Status = {
          id: generateId(),
          name,
          isDefault: true,
          order: index,
        };
        return transaction("statuses", "readwrite", (store) => store.add(status));
      })
    );
  }
  await ensureStatusOrder();
}

export async function listTags(): Promise<Tag[]> {
  return transaction("tags", "readonly", (store) => store.getAll());
}

export async function listStatuses(): Promise<Status[]> {
  const statuses = await transaction("statuses", "readonly", (store) =>
    store.getAll()
  );
  return [...statuses].sort((a, b) => {
    const orderA =
      typeof a.order === "number"
        ? a.order
        : DEFAULT_STATUSES.findIndex(
            (name) => name.toLowerCase() === a.name.toLowerCase()
          );
    const orderB =
      typeof b.order === "number"
        ? b.order
        : DEFAULT_STATUSES.findIndex(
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

export async function createTag(name: string): Promise<Tag> {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error("Tag name is required.");
  }

  const existing = await listTags();
  const found = existing.find(
    (tag) => tag.name.toLowerCase() === trimmed.toLowerCase()
  );
  if (found) {
    return found;
  }

  const tag: Tag = { id: generateId(), name: trimmed, isDefault: false };
  await transaction("tags", "readwrite", (store) => store.add(tag));
  return tag;
}

export async function getContact(id: string): Promise<Contact | undefined> {
  return transaction("contacts", "readonly", (store) => store.get(id));
}

export async function upsertContact(
  id: string,
  name: string
): Promise<Contact> {
  const existing = await getContact(id);
  const now = Date.now();
  const contact: Contact = existing
    ? { ...existing, name, lastUpdated: now }
    : { id, name, tags: [], statusId: null, notes: "", lastUpdated: now };
  await transaction("contacts", "readwrite", (store) => store.put(contact));
  return contact;
}

export async function updateContactTags(
  id: string,
  tags: string[]
): Promise<Contact> {
  const contact = await getContact(id);
  if (!contact) {
    throw new Error("Contact not found.");
  }
  const updated = {
    ...contact,
    tags: Array.from(new Set(tags)),
    lastUpdated: Date.now(),
  };
  await transaction("contacts", "readwrite", (store) => store.put(updated));
  return updated;
}

export async function updateContactNotes(
  id: string,
  notes: string
): Promise<Contact> {
  const contact = await getContact(id);
  if (!contact) {
    throw new Error("Contact not found.");
  }
  const updated = { ...contact, notes, lastUpdated: Date.now() };
  await transaction("contacts", "readwrite", (store) => store.put(updated));
  return updated;
}

export async function updateContactStatus(
  id: string,
  statusId: string | null
): Promise<Contact> {
  const contact = await getContact(id);
  if (!contact) {
    throw new Error("Contact not found.");
  }
  const updated = { ...contact, statusId, lastUpdated: Date.now() };
  await transaction("contacts", "readwrite", (store) => store.put(updated));
  return updated;
}

export async function searchContactsByTag(tagId: string): Promise<Contact[]> {
  const contacts = await transaction("contacts", "readonly", (store) =>
    store.getAll()
  );
  return contacts.filter((contact) => contact.tags.includes(tagId));
}

export async function applyTagToContacts(
  tagId: string,
  contactIds: string[]
): Promise<Contact[]> {
  const updated: Contact[] = [];
  for (const id of contactIds) {
    const contact = await getContact(id);
    if (!contact) {
      continue;
    }
    const tags = Array.from(new Set([...contact.tags, tagId]));
    const nextContact = {
      ...contact,
      tags,
      lastUpdated: Date.now(),
    };
    await transaction("contacts", "readwrite", (store) => store.put(nextContact));
    updated.push(nextContact);
  }
  return updated;
}

export async function upsertGroup(
  id: string,
  name: string,
  memberIds: string[]
): Promise<Group> {
  const now = Date.now();
  const group: Group = {
    id,
    name,
    memberIds,
    lastUpdated: now,
  };
  await transaction("groups", "readwrite", (store) => store.put(group));
  return group;
}

export async function listTemplates(): Promise<Template[]> {
  return transaction("templates", "readonly", (store) => store.getAll());
}

export async function createTemplate(
  name: string,
  message: string
): Promise<Template> {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error("Template name is required.");
  }
  if (!message.trim()) {
    throw new Error("Template message is required.");
  }
  const template: Template = {
    id: generateId(),
    name: trimmed,
    message,
    createdAt: Date.now(),
  };
  await transaction("templates", "readwrite", (store) => store.add(template));
  return template;
}

export async function deleteTemplate(id: string): Promise<void> {
  await transaction("templates", "readwrite", (store) => store.delete(id));
}

async function ensureStatusOrder() {
  const statuses = await transaction("statuses", "readonly", (store) =>
    store.getAll()
  );
  const updates = statuses
    .filter((status) => typeof status.order !== "number")
    .map((status) => {
      const order = DEFAULT_STATUSES.findIndex(
        (name) => name.toLowerCase() === status.name.toLowerCase()
      );
      return {
        ...status,
        order: order >= 0 ? order : 999,
      };
    });

  await Promise.all(
    updates.map((status) =>
      transaction("statuses", "readwrite", (store) => store.put(status))
    )
  );
}
