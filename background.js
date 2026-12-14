// Page Lens — background service worker (Manifest V3).
// All asynchronous message responses use a synchronous listener + return true.

const STORAGE_KEY = "domainNotes";

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message.type !== "string") return;

  if (message.type === "GET_DOMAIN_NOTE") {
    (async () => {
      try {
        const hostname = String(message.payload?.hostname || "").trim();
        if (!hostname) throw new Error("Не указан домен");
        const stored = await chrome.storage.local.get({ [STORAGE_KEY]: {} });
        const entry = stored[STORAGE_KEY][hostname];
        sendResponse({ ok: true, note: entry?.note || "", updatedAt: entry?.updatedAt || null });
      } catch (error) {
        sendResponse({ ok: false, error: error.message });
      }
    })();
    return true;
  }

  if (message.type === "SAVE_DOMAIN_NOTE") {
    (async () => {
      try {
        const hostname = String(message.payload?.hostname || "").trim();
        const note = String(message.payload?.note || "").trim();
        if (!hostname) throw new Error("Не указан домен");

        const stored = await chrome.storage.local.get({ [STORAGE_KEY]: {} });
        const domainNotes = { ...stored[STORAGE_KEY] };

        if (note) {
          domainNotes[hostname] = { note, updatedAt: new Date().toISOString() };
        } else {
          delete domainNotes[hostname];
        }

        await chrome.storage.local.set({ [STORAGE_KEY]: domainNotes });
        sendResponse({ ok: true, hostname, note, deleted: !note });
      } catch (error) {
        sendResponse({ ok: false, error: error.message });
      }
    })();
    return true;
  }

  if (message.type === "GET_ALL_NOTES") {
    (async () => {
      try {
        const stored = await chrome.storage.local.get({ [STORAGE_KEY]: {} });
        const notes = Object.entries(stored[STORAGE_KEY])
          .map(([hostname, entry]) => ({
            hostname,
            note: typeof entry === "string" ? entry : (entry?.note || ""),
            updatedAt: typeof entry === "string" ? null : (entry?.updatedAt || null)
          }))
          .filter((entry) => entry.note);
        sendResponse({ ok: true, notes });
      } catch (error) {
        sendResponse({ ok: false, error: error.message });
      }
    })();
    return true;
  }
});