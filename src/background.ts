export {};

declare const chrome: any;

import {
  applyTagToContacts,
  createTag,
  ensureDefaultTags,
  ensureDefaultStatuses,
  createTemplate,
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
} from "./storage/db";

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

type Response =
  | { ok: true; data?: unknown }
  | { ok: false; error: string };

async function getActiveWhatsAppTab() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  return tabs.find((tab: any) => tab.url?.includes("web.whatsapp.com"));
}

async function sendToActiveTab<T>(payload: unknown): Promise<T> {
  const tab = await getActiveWhatsAppTab();
  if (!tab?.id) {
    throw new Error("Abra o WhatsApp Web para sincronizar.");
  }
  try {
    return await chrome.tabs.sendMessage(tab.id, payload);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Erro ao falar com o WhatsApp Web.";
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
        case "getActiveChatContext": {
          const data = await sendToActiveTab({
            type: "getChatContext",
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
      const message =
        error instanceof Error ? error.message : "Erro inesperado.";
      respond({ ok: false, error: message });
    }
  };

  void handle();
  return true;
});
