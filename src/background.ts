export {};

declare const chrome: any;

import {
  applyTagToContacts,
  addStatusChangeEvent,
  createTag,
  getTargets,
  ensureDefaultTags,
  ensureDefaultStatuses,
  createTemplate,
  updateTemplate,
  deleteTemplate,
  getContact,
  listTags,
  listStatuses,
  listTemplates,
  searchContactsByTag,
  updateContactNotes,
  updateContactStatus,
  updateContactTags,
  upsertContact,
  upsertGroup,
  applyTagToPersons,
  createPerson,
  getIdentity,
  getOrCreatePersonForIdentity,
  getPerson,
  linkIdentityToPerson,
  listArtifactsByPerson,
  listIdentitiesByPerson,
  searchPersonsByTag,
  listPersons,
  updatePersonFollowup,
  updatePersonNotes,
  updatePersonStatus,
  updatePersonTags,
  updateTargets,
  upsertArtifact,
  listStatusChangeEvents,
} from "./storage/db";

type Message =
  | { type: "getActiveContext" }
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
  | {
      type: "updateTemplate";
      templateId: string;
      name: string;
      message: string;
    }
  | { type: "getContact"; id: string }
  | { type: "upsertContact"; id: string; name: string }
  | { type: "updateContactTags"; id: string; tags: string[] }
  | { type: "updateContactNotes"; id: string; notes: string }
  | { type: "updateContactStatus"; id: string; statusId: string | null }
  | { type: "searchContactsByTag"; tagId: string }
  | { type: "applyTagToContacts"; tagId: string; contactIds: string[] }
  | { type: "upsertGroup"; id: string; name: string; memberIds: string[] }
  | {
      type: "getOrCreatePersonForIdentity";
      identity: {
        platform: "whatsapp" | "instagram";
        platformId: string;
        handle?: string | null;
        displayName?: string | null;
        phoneE164?: string | null;
        url?: string | null;
      };
      allowAutoLink?: boolean;
    }
  | { type: "getPerson"; personId: string }
  | { type: "createPerson"; displayName: string }
  | { type: "updatePersonTags"; personId: string; tags: string[] }
  | { type: "updatePersonNotes"; personId: string; notes: string }
  | { type: "updatePersonStatus"; personId: string; statusId: string | null }
  | {
      type: "updatePersonFollowup";
      personId: string;
      nextFollowupAt: number | null;
      followupNote: string;
    }
  | { type: "searchPersonsByTag"; tagId: string }
  | { type: "applyTagToPersons"; tagId: string; personIds: string[] }
  | { type: "listDueFollowups"; withinMs: number }
  | { type: "listLinks"; personId: string }
  | { type: "linkIdentityToPerson"; identityId: string; personId: string }
  | {
      type: "upsertArtifact";
      artifact: {
        id: string;
        type: "original_profile";
        canonicalUrl: string;
        profileIdOrSlug: string;
        title: string | null;
        personId: string;
        lastSeenAt: number;
      };
    }
  | { type: "googleConnect" }
  | { type: "googleDisconnect" }
  | { type: "googleCreateCalendarEvent"; personId: string }
  | { type: "getStatusChangeProgress" }
  | { type: "updateTargets"; dailyTarget: number; weeklyTarget: number };

type Response =
  | { ok: true; data?: unknown }
  | { ok: false; error: string };

async function getGoogleAuthToken(interactive: boolean) {
  return new Promise<string>((resolve, reject) => {
    chrome.identity.getAuthToken({ interactive }, (token: string) => {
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

async function removeGoogleAuthToken(token: string) {
  return new Promise<void>((resolve, reject) => {
    chrome.identity.removeCachedAuthToken({ token }, () => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      resolve();
    });
  });
}

async function revokeToken(token: string) {
  try {
    await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
    });
  } catch {
    // ignore
  }
}

function safeLine(value: string | null | undefined) {
  const trimmed = (value ?? "").trim();
  return trimmed ? trimmed : "-";
}

function parseGmtOffsetMinutes(value: string) {
  // Examples: "GMT-3", "GMT-03:00", "UTC-3"
  const match = value.match(/([+-])(\d{1,2})(?::?(\d{2}))?$/);
  if (!match) {
    return 0;
  }
  const sign = match[1] === "-" ? -1 : 1;
  const hours = Number(match[2] ?? "0");
  const minutes = Number(match[3] ?? "0");
  return sign * (hours * 60 + minutes);
}

function getTimeZoneOffsetMinutes(timeZone: string, utcMs: number) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    timeZoneName: "shortOffset",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date(utcMs));

  const tzName = parts.find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  return parseGmtOffsetMinutes(tzName.replace("UTC", "GMT"));
}

function getZonedParts(timeZone: string, utcMs: number) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
  }).formatToParts(new Date(utcMs));

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const year = Number(get("year"));
  const month = Number(get("month"));
  const day = Number(get("day"));
  const weekday = get("weekday"); // Mon/Tue/...
  return { year, month, day, weekday };
}

function zonedStartOfDayUtcMs(timeZone: string, utcMs: number) {
  const { year, month, day } = getZonedParts(timeZone, utcMs);
  let guessUtc = Date.UTC(year, month - 1, day, 0, 0, 0, 0);
  let offsetMin = getTimeZoneOffsetMinutes(timeZone, guessUtc);
  let result = guessUtc - offsetMin * 60_000;
  offsetMin = getTimeZoneOffsetMinutes(timeZone, result);
  result = guessUtc - offsetMin * 60_000;
  return result;
}

function zonedStartOfWeekUtcMs(timeZone: string, utcMs: number) {
  const dayStart = zonedStartOfDayUtcMs(timeZone, utcMs);
  const { weekday } = getZonedParts(timeZone, utcMs);
  const map: Record<string, number> = {
    Mon: 0,
    Tue: 1,
    Wed: 2,
    Thu: 3,
    Fri: 4,
    Sat: 5,
    Sun: 6,
  };
  const daysSinceMonday = map[weekday] ?? 0;
  return dayStart - daysSinceMonday * 24 * 60 * 60 * 1000;
}

async function computeStatusProgress() {
  const targets = await getTargets();
  const now = Date.now();
  const tz = targets.timezone;
  const dayStart = zonedStartOfDayUtcMs(tz, now);
  const weekStart = zonedStartOfWeekUtcMs(tz, now);

  const events = await listStatusChangeEvents();
  const dailySet = new Set<string>();
  const weeklySet = new Set<string>();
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
  const pct = (count: number, target: number) =>
    target > 0 ? Math.max(0, Math.min(100, Math.round((count / target) * 100))) : 0;

  return {
    timezone: tz,
    daily: {
      count: dailyCount,
      target: dailyTarget,
      percent: pct(dailyCount, dailyTarget),
    },
    weekly: {
      count: weeklyCount,
      target: weeklyTarget,
      percent: pct(weeklyCount, weeklyTarget),
    },
  };
}
async function getActiveSupportedTab() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const active = tabs.find((tab: any) => Boolean(tab?.active)) ?? tabs[0];
  if (!active?.url) {
    return undefined;
  }
  const url = String(active.url);
  const isSupported =
    url.includes("web.whatsapp.com") ||
    url.includes("instagram.com") ||
    url.includes("original.art.br");
  if (!isSupported) {
    return undefined;
  }
  return active;
}

async function sendToActiveTab<T>(payload: unknown): Promise<T> {
  const tab = await getActiveSupportedTab();
  if (!tab?.id) {
    throw new Error(
      "Abra WhatsApp Web, Instagram ou original.art.br para sincronizar."
    );
  }
  try {
    return await chrome.tabs.sendMessage(tab.id, payload);
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Erro ao falar com a aba ativa.";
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
    // Ignore if not supported
  });
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {
    // Ignore if not supported
  });
});

chrome.action.onClicked.addListener(async (tab: any) => {
  if (!tab.id) {
    return;
  }
  try {
    await chrome.sidePanel.setOptions({
      tabId: tab.id,
      path: "sidepanel/index.html",
      enabled: true,
    });
    await chrome.sidePanel.open({ tabId: tab.id });
  } catch (error) {
    console.warn("Failed to open side panel", error);
  }
});

chrome.runtime.onMessage.addListener(
  (message: Message, _sender: unknown, sendResponse: (response: Response) => void) => {
  const respond = (response: Response) => {
    sendResponse(response);
  };

  const handle = async () => {
    try {
      await ensureDefaultTags();
      await ensureDefaultStatuses();

      switch (message.type) {
        case "getActiveContext": {
          const data = await sendToActiveTab({
            type: "getActiveContext",
          });
          respond({ ok: true, data });
          break;
        }
        case "getGroupParticipants": {
          const data = await sendToActiveTab({
            type: "getGroupParticipants",
          });
          respond({ ok: true, data });
          break;
        }
        case "getTypingText": {
          const data = await sendToActiveTab({
            type: "getTypingText",
          });
          respond({ ok: true, data });
          break;
        }
        case "setTypingText": {
          const data = await sendToActiveTab({
            type: "setTypingText",
            text: message.text,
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
            allowAutoLink: message.allowAutoLink ?? true,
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
              atMs: Date.now(),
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
          const withinMs =
            typeof message.withinMs === "number" && message.withinMs > 0
              ? message.withinMs
              : 0;
          const persons = await listPersons();
          const due = persons
            .filter((p) => typeof p.nextFollowupAt === "number" && p.nextFollowupAt)
            .filter((p) => {
              const at = p.nextFollowupAt as number;
              return at <= now + withinMs;
            })
            .sort((a, b) => (a.nextFollowupAt ?? 0) - (b.nextFollowupAt ?? 0))
            .slice(0, 50);
          respond({ ok: true, data: due });
          break;
        }
        case "listLinks": {
          const [identities, artifacts] = await Promise.all([
            listIdentitiesByPerson(message.personId),
            listArtifactsByPerson(message.personId),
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
            artifacts: await listArtifactsByPerson(person.id),
          };

          const descriptionLines: string[] = [];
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
          const end = new Date(person.nextFollowupAt + 30 * 60 * 1000);
          const event = {
            summary: `Follow up: ${person.displayName}`,
            description: descriptionLines.join("\n"),
            start: { dateTime: start.toISOString() },
            end: { dateTime: end.toISOString() },
          };

          const res = await fetch(
            "https://www.googleapis.com/calendar/v3/calendars/primary/events",
            {
              method: "POST",
              headers: {
                Authorization: `Bearer ${token}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify(event),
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
            weeklyTarget: message.weeklyTarget,
          });
          respond({ ok: true, data: next });
          break;
        }
        default:
          respond({ ok: false, error: "Mensagem desconhecida." });
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Erro inesperado.";
      respond({ ok: false, error: message });
    }
  };

  void handle();
  return true;
});
