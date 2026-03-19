export type Tag = {
  id: string;
  name: string;
  isDefault: boolean;
};

export type LegacyContact = {
  id: string;
  name: string;
  tags: string[];
  statusId: string | null;
  notes: string;
  lastUpdated: number;
};

// Backwards-compatible alias while we migrate sidepanel/background message shapes.
export type Contact = LegacyContact;

export type Person = {
  id: string;
  displayName: string;
  tags: string[];
  statusId: string | null;
  notes: string;
  nextFollowupAt: number | null;
  followupNote: string;
  lastUpdated: number;
};

export type IdentityPlatform = "whatsapp" | "instagram";

export type Identity = {
  id: string; // `${platform}:${platformId}`
  platform: IdentityPlatform;
  platformId: string;
  handle: string | null;
  displayName: string | null;
  phoneE164: string | null;
  url: string | null;
  personId: string;
  lastSeenAt: number;
};

export type ArtifactType = "original_profile";

export type Artifact = {
  id: string; // `${type}:${profileIdOrSlug}`
  type: ArtifactType;
  canonicalUrl: string;
  profileIdOrSlug: string;
  title: string | null;
  personId: string;
  lastSeenAt: number;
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

export type StatusChangeEvent = {
  id: string;
  personId: string;
  fromStatusId: string | null;
  toStatusId: string | null;
  atMs: number;
};

export type TargetsSettings = {
  id: "targets";
  dailyTarget: number;
  weeklyTarget: number;
  timezone: "America/Sao_Paulo";
};

const DB_NAME = "waffle";
const DB_VERSION = 5;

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

      // Migrate legacy WhatsApp contacts -> persons + identities (best-effort).
      // Only runs during DB upgrade and leaves the legacy `contacts` store intact.
      try {
        const contactsStore = tx.objectStore("contacts");
        const personsStore = tx.objectStore("persons");
        const identitiesStore = tx.objectStore("identities");

        const readAll = contactsStore.getAll();
        readAll.onsuccess = () => {
          const contacts = (readAll.result ?? []) as LegacyContact[];
          const now = Date.now();
          for (const contact of contacts) {
            const person: Person = {
              id: `person:${contact.id}`,
              displayName: contact.name,
              tags: contact.tags ?? [],
              statusId: contact.statusId ?? null,
              notes: contact.notes ?? "",
              nextFollowupAt: null,
              followupNote: "",
              lastUpdated: contact.lastUpdated ?? now,
            };
            personsStore.put(person);

            const identity: Identity = {
              id: `whatsapp:${contact.id}`,
              platform: "whatsapp",
              platformId: contact.id,
              handle: null,
              displayName: contact.name ?? null,
              phoneE164: null,
              url: null,
              personId: person.id,
              lastSeenAt: now,
            };
            identitiesStore.put(identity);
          }
        };
      } catch {
        // Ignore migration errors to avoid bricking the extension on upgrade.
      }
    };

    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });

  return dbPromise;
}

function transaction<T>(
  storeName:
    | "tags"
    | "contacts"
    | "groups"
    | "statuses"
    | "templates"
    | "persons"
    | "identities"
    | "artifacts"
    | "statusChangeEvents"
    | "settings",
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

const DEFAULT_TARGETS: TargetsSettings = {
  id: "targets",
  dailyTarget: 25,
  weeklyTarget: 125,
  timezone: "America/Sao_Paulo",
};

export async function getTargets(): Promise<TargetsSettings> {
  const existing = (await transaction("settings", "readonly", (store) =>
    store.get("targets")
  )) as TargetsSettings | undefined;
  if (existing?.dailyTarget && existing?.weeklyTarget) {
    return { ...DEFAULT_TARGETS, ...existing, id: "targets" };
  }
  await transaction("settings", "readwrite", (store) => store.put(DEFAULT_TARGETS));
  return DEFAULT_TARGETS;
}

export async function updateTargets(input: {
  dailyTarget: number;
  weeklyTarget: number;
}): Promise<TargetsSettings> {
  const dailyTarget = Number.isFinite(input.dailyTarget)
    ? Math.max(0, Math.floor(input.dailyTarget))
    : DEFAULT_TARGETS.dailyTarget;
  const weeklyTarget = Number.isFinite(input.weeklyTarget)
    ? Math.max(0, Math.floor(input.weeklyTarget))
    : DEFAULT_TARGETS.weeklyTarget;
  const next: TargetsSettings = {
    id: "targets",
    dailyTarget,
    weeklyTarget,
    timezone: "America/Sao_Paulo",
  };
  await transaction("settings", "readwrite", (store) => store.put(next));
  return next;
}

export async function addStatusChangeEvent(input: Omit<StatusChangeEvent, "id">) {
  const event: StatusChangeEvent = { ...input, id: generateId() };
  await transaction("statusChangeEvents", "readwrite", (store) => store.add(event));
  return event;
}

export async function listStatusChangeEvents(): Promise<StatusChangeEvent[]> {
  return transaction("statusChangeEvents", "readonly", (store) => store.getAll());
}

function normalizeStrongPhoneE164(value: string) {
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  const asDigitsPlus = trimmed.replace(/[^\d+]/g, "");
  if (!asDigitsPlus) {
    return null;
  }
  if (asDigitsPlus.startsWith("+")) {
    const digits = asDigitsPlus.slice(1).replace(/\D/g, "");
    return digits ? `+${digits}` : null;
  }
  const digits = asDigitsPlus.replace(/\D/g, "");
  return digits ? `+${digits}` : null;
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

export async function getPerson(id: string): Promise<Person | undefined> {
  return transaction("persons", "readonly", (store) => store.get(id));
}

export async function putPerson(person: Person): Promise<Person> {
  await transaction("persons", "readwrite", (store) => store.put(person));
  return person;
}

export async function updatePersonDisplayName(
  id: string,
  displayName: string
): Promise<Person> {
  const person = await getPerson(id);
  if (!person) {
    throw new Error("Person not found.");
  }
  const next = displayName.trim();
  if (!next) {
    return person;
  }
  const updated: Person = { ...person, displayName: next, lastUpdated: Date.now() };
  return putPerson(updated);
}

export async function updatePersonTags(id: string, tags: string[]): Promise<Person> {
  const person = await getPerson(id);
  if (!person) {
    throw new Error("Person not found.");
  }
  const updated: Person = {
    ...person,
    tags: Array.from(new Set(tags)),
    lastUpdated: Date.now(),
  };
  return putPerson(updated);
}

export async function updatePersonNotes(id: string, notes: string): Promise<Person> {
  const person = await getPerson(id);
  if (!person) {
    throw new Error("Person not found.");
  }
  const updated: Person = { ...person, notes, lastUpdated: Date.now() };
  return putPerson(updated);
}

export async function updatePersonStatus(
  id: string,
  statusId: string | null
): Promise<Person> {
  const person = await getPerson(id);
  if (!person) {
    throw new Error("Person not found.");
  }
  const updated: Person = { ...person, statusId, lastUpdated: Date.now() };
  return putPerson(updated);
}

export async function updatePersonFollowup(
  id: string,
  nextFollowupAt: number | null,
  followupNote: string
): Promise<Person> {
  const person = await getPerson(id);
  if (!person) {
    throw new Error("Person not found.");
  }
  const updated: Person = {
    ...person,
    nextFollowupAt,
    followupNote,
    lastUpdated: Date.now(),
  };
  return putPerson(updated);
}

export async function listPersons(): Promise<Person[]> {
  return transaction("persons", "readonly", (store) => store.getAll());
}

export async function searchPersonsByTag(tagId: string): Promise<Person[]> {
  const persons = await listPersons();
  return persons.filter((person) => person.tags.includes(tagId));
}

export async function applyTagToPersons(
  tagId: string,
  personIds: string[]
): Promise<Person[]> {
  const updated: Person[] = [];
  for (const id of personIds) {
    const person = await getPerson(id);
    if (!person) {
      continue;
    }
    const tags = Array.from(new Set([...(person.tags ?? []), tagId]));
    updated.push(await updatePersonTags(id, tags));
  }
  return updated;
}

export async function upsertIdentity(
  identityInput: Omit<Identity, "id" | "lastSeenAt"> & { lastSeenAt?: number }
): Promise<Identity> {
  const now = Date.now();
  const id = `${identityInput.platform}:${identityInput.platformId}`;
  const identity: Identity = {
    ...identityInput,
    id,
    lastSeenAt: identityInput.lastSeenAt ?? now,
  };
  await transaction("identities", "readwrite", (store) => store.put(identity));
  return identity;
}

export async function getIdentity(id: string): Promise<Identity | undefined> {
  return transaction("identities", "readonly", (store) => store.get(id));
}

export async function listIdentities(): Promise<Identity[]> {
  return transaction("identities", "readonly", (store) => store.getAll());
}

export async function listIdentitiesByPerson(personId: string): Promise<Identity[]> {
  const identities = await listIdentities();
  return identities.filter((identity) => identity.personId === personId);
}

export async function upsertArtifact(artifact: Artifact): Promise<Artifact> {
  await transaction("artifacts", "readwrite", (store) => store.put(artifact));
  return artifact;
}

export async function listArtifacts(): Promise<Artifact[]> {
  return transaction("artifacts", "readonly", (store) => store.getAll());
}

export async function listArtifactsByPerson(personId: string): Promise<Artifact[]> {
  const artifacts = await listArtifacts();
  return artifacts.filter((artifact) => artifact.personId === personId);
}

export async function createPerson(displayName: string): Promise<Person> {
  const now = Date.now();
  const person: Person = {
    id: `person:${generateId()}`,
    displayName: displayName.trim() || "Unknown",
    tags: [],
    statusId: null,
    notes: "",
    nextFollowupAt: null,
    followupNote: "",
    lastUpdated: now,
  };
  await putPerson(person);
  return person;
}

export async function findPersonByStrongIdentifier(input: {
  phoneE164?: string | null;
  handle?: string | null;
}): Promise<Person | undefined> {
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
    return undefined;
  }
  return getPerson(match.personId);
}

export async function getOrCreatePersonForIdentity(input: {
  platform: IdentityPlatform;
  platformId: string;
  handle?: string | null;
  displayName?: string | null;
  phoneE164?: string | null;
  url?: string | null;
  allowAutoLink?: boolean;
}): Promise<{ person: Person; identity: Identity; autoLinked: boolean }> {
  const id = `${input.platform}:${input.platformId}`;
  const existing = await getIdentity(id);
  const now = Date.now();

  if (existing) {
    const incomingDisplayName = input.displayName?.trim() || null;
    const identity: Identity = {
      ...existing,
      handle: input.handle ?? existing.handle ?? null,
      displayName: incomingDisplayName ?? existing.displayName ?? null,
      phoneE164:
        normalizeStrongPhoneE164(input.phoneE164 ?? existing.phoneE164 ?? "") ??
        existing.phoneE164 ??
        null,
      url: input.url ?? existing.url ?? null,
      lastSeenAt: now,
    };
    await transaction("identities", "readwrite", (store) => store.put(identity));
    const person = await getPerson(identity.personId);
    if (!person) {
      const created = await createPerson(identity.displayName ?? "Unknown");
      const repaired = { ...identity, personId: created.id };
      await transaction("identities", "readwrite", (store) => store.put(repaired));
      return { person: created, identity: repaired, autoLinked: false };
    }
    // If we discover a better display name during refresh, sync Person name only
    // when it looks auto-generated (avoid overwriting user-curated names).
    if (incomingDisplayName) {
      const current = person.displayName?.trim() ?? "";
      const looksAuto =
        !current ||
        current.toLowerCase() === "unknown" ||
        current.startsWith("original:") ||
        current === existing.displayName ||
        current === existing.handle;
      if (looksAuto && current !== incomingDisplayName) {
        const updatedPerson = await updatePersonDisplayName(person.id, incomingDisplayName);
        return { person: updatedPerson, identity, autoLinked: false };
      }
    }
    return { person, identity, autoLinked: false };
  }

  const allowAutoLink = input.allowAutoLink ?? true;
  const strongMatch =
    allowAutoLink && (input.phoneE164 || input.handle)
      ? await findPersonByStrongIdentifier({
          phoneE164: input.phoneE164 ?? null,
          handle: input.handle ?? null,
        })
      : undefined;

  const person =
    strongMatch ?? (await createPerson(input.displayName ?? input.handle ?? "Unknown"));

  const identity: Identity = {
    id,
    platform: input.platform,
    platformId: input.platformId,
    handle: input.handle ?? null,
    displayName: input.displayName ?? null,
    phoneE164: normalizeStrongPhoneE164(input.phoneE164 ?? "") ?? null,
    url: input.url ?? null,
    personId: person.id,
    lastSeenAt: now,
  };
  await transaction("identities", "readwrite", (store) => store.put(identity));
  return { person, identity, autoLinked: Boolean(strongMatch) };
}

export async function linkIdentityToPerson(
  identityId: string,
  personId: string
): Promise<Identity> {
  const identity = await getIdentity(identityId);
  if (!identity) {
    throw new Error("Identity not found.");
  }
  const person = await getPerson(personId);
  if (!person) {
    throw new Error("Person not found.");
  }
  const updated: Identity = { ...identity, personId, lastSeenAt: Date.now() };
  await transaction("identities", "readwrite", (store) => store.put(updated));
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

export async function updateTemplate(
  templateId: string,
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

  const existing = await transaction("templates", "readonly", (store) =>
    store.get(templateId)
  );
  if (!existing) {
    throw new Error("Template not found.");
  }

  const next: Template = {
    id: templateId,
    name: trimmed,
    message,
    createdAt: existing.createdAt,
  };

  await transaction("templates", "readwrite", (store) => store.put(next));
  return next;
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
