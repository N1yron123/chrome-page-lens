const $ = (selector) => document.querySelector(selector);
let activeTab = null;
let currentHostname = "";
let contentAvailable = false;

async function sendToActiveTab(message) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) throw new Error("Активная вкладка не найдена");
  activeTab = tab;
  return chrome.tabs.sendMessage(tab.id, message);
}

function showUnavailable() {
  $("#availability").textContent = "На этой странице инспектор недоступен. Откройте обычный сайт (http/https), чтобы использовать Page Lens.";
  $("#availability").className = "notice error";
  $("#pageSection").hidden = true;
  contentAvailable = false;
}

function renderStats(stats) {
  $("#hostname").textContent = stats.hostname;
  const items = [
    ["Слов", stats.wordCount],
    ["Чтение", stats.readingTimeMin + " мин."],
    ["Заголовки H1–H3", stats.headingsCount],
    ["Все ссылки", stats.linksCount],
    ["Внешние ссылки", stats.externalLinksCount],
    ["Картинки без alt", stats.imagesWithoutAlt]
  ];
  const container = $("#stats");
  container.replaceChildren();
  items.forEach(([label, value]) => {
    const card = document.createElement("div");
    card.className = "stat";
    const caption = document.createElement("span");
    caption.textContent = label;
    const number = document.createElement("strong");
    number.textContent = String(value);
    card.append(caption, number);
    container.append(card);
  });
}

async function loadPageState() {
  try {
    const response = await sendToActiveTab({ type: "GET_STATS" });
    if (!response?.ok) throw new Error("Content Script не ответил");
    contentAvailable = true;
    currentHostname = response.stats.hostname;
    $("#availability").textContent = "Инспектор подключён к текущей странице.";
    $("#availability").className = "notice success";
    $("#pageSection").hidden = false;
    renderStats(response.stats);
    $("#headingsToggle").checked = response.state.headings;
    $("#imagesToggle").checked = response.state.images;
    $("#widgetButton").textContent = response.state.widgetVisible ? "Скрыть виджет" : "Показать виджет";
  } catch (error) {
    showUnavailable();
  }
}

async function loadNotes() {
  const container = $("#notes");
  try {
    const response = await chrome.runtime.sendMessage({ type: "GET_ALL_NOTES" });
    if (!response?.ok) throw new Error(response?.error || "Не удалось получить заметки");
    container.replaceChildren();
    if (!response.notes.length) {
      container.append(Object.assign(document.createElement("p"), {
        className: "muted",
        textContent: "Пока нет сохранённых заметок."
      }));
      return;
    }

    response.notes.forEach((entry) => {
      const item = document.createElement("div");
      item.className = "note";
      const info = document.createElement("div");
      const domain = document.createElement("div");
      domain.className = "note-domain";
      domain.textContent = entry.hostname;
      const noteText = document.createElement("span");
      noteText.className = "note-text";
      noteText.textContent = entry.note;
      info.append(domain, noteText);

      const openButton = document.createElement("button");
      openButton.type = "button";
      openButton.textContent = "Открыть";
      openButton.title = "Открыть сайт в новой вкладке";
      openButton.addEventListener("click", () => {
        chrome.tabs.create({ url: "https://" + entry.hostname });
      });

      const deleteButton = document.createElement("button");
      deleteButton.type = "button";
      deleteButton.className = "delete";
      deleteButton.textContent = "Удалить";
      deleteButton.addEventListener("click", async () => {
        try {
          const result = await chrome.runtime.sendMessage({
            type: "SAVE_DOMAIN_NOTE",
            payload: { hostname: entry.hostname, note: "" }
          });
          if (!result?.ok) throw new Error(result?.error || "Не удалось удалить заметку");
          if (contentAvailable && entry.hostname === currentHostname && activeTab?.id) {
            try {
              await chrome.tabs.sendMessage(activeTab.id, {
                type: "SYNC_NOTE",
                payload: { hostname: entry.hostname }
              });
            } catch (_) { /* Вкладка могла закрыться. */ }
          }
          await loadNotes();
        } catch (error) {
          container.textContent = "Ошибка удаления заметки.";
        }
      });

      item.append(info, openButton, deleteButton);
      container.append(item);
    });
  } catch (error) {
    container.textContent = "Не удалось загрузить список заметок.";
  }
}

async function setHighlight(kind, enabled) {
  try {
    const response = await sendToActiveTab({
      type: "SET_HIGHLIGHT",
      payload: { kind, enabled }
    });
    if (!response?.ok) throw new Error("Не удалось изменить подсветку");
  } catch (error) {
    await loadPageState();
  }
}

$("#widgetButton").addEventListener("click", async () => {
  try {
    const shouldShow = $("#widgetButton").textContent.includes("Показать");
    const response = await sendToActiveTab({
      type: "TOGGLE_WIDGET",
      payload: { visible: shouldShow }
    });
    $("#widgetButton").textContent = response.widgetVisible ? "Скрыть виджет" : "Показать виджет";
  } catch (error) {
    showUnavailable();
  }
});

$("#headingsToggle").addEventListener("change", (event) => {
  setHighlight("headings", event.target.checked);
});
$("#imagesToggle").addEventListener("change", (event) => {
  setHighlight("images", event.target.checked);
});
$("#reloadNotes").addEventListener("click", loadNotes);

(async function init() {
  await loadPageState();
  await loadNotes();
})();