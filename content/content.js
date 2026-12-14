(() => {
  "use strict";

  const HOST_ID = "page-lens-host";
  const state = {
    widgetVisible: true,
    headings: false,
    images: false,
    collapsed: false,
    shadow: null,
    noteField: null,
    status: null,
    statsBox: null,
    headingToggle: null,
    imageToggle: null
  };

  const originalOutlines = new WeakMap();

  function collectPageStats() {
    const bodyText = document.body?.innerText || "";
    const words = bodyText.trim().replace(/\s+/g, " ").split(" ").filter(Boolean);
    const links = Array.from(document.querySelectorAll("a[href]"));
    const externalLinksCount = links.filter((link) => {
      try {
        return new URL(link.href, location.href).hostname !== location.hostname;
      } catch {
        return false;
      }
    }).length;

    return {
      title: document.title,
      hostname: location.hostname,
      wordCount: words.length,
      readingTimeMin: Math.max(1, Math.ceil(words.length / 200)),
      headingsCount: document.querySelectorAll("h1, h2, h3").length,
      linksCount: links.length,
      externalLinksCount,
      imagesWithoutAlt: Array.from(document.images).filter((img) =>
        !img.hasAttribute("alt") || img.getAttribute("alt").trim() === ""
      ).length
    };
  }

  function setOutline(element, enabled, color, width) {
    if (enabled) {
      if (!originalOutlines.has(element)) {
        originalOutlines.set(element, {
          value: element.style.getPropertyValue("outline"),
          priority: element.style.getPropertyPriority("outline")
        });
      }
      element.style.setProperty("outline", width + " solid " + color, "important");
    } else if (originalOutlines.has(element)) {
      const original = originalOutlines.get(element);
      if (original.value) {
        element.style.setProperty("outline", original.value, original.priority);
      } else {
        element.style.removeProperty("outline");
      }
      originalOutlines.delete(element);
    }
  }

  function applyHighlight(kind, enabled) {
    const isHeading = kind === "headings";
    const elements = isHeading
      ? document.querySelectorAll("h1, h2, h3")
      : document.querySelectorAll('img:not([alt]), img[alt=""]');

    elements.forEach((element) => {
      setOutline(element, enabled, isHeading ? "#2563eb" : "#dc2626", isHeading ? "2px" : "3px");
    });

    state[isHeading ? "headings" : "images"] = enabled;
    syncControls();
  }

  function syncControls() {
    if (state.headingToggle) state.headingToggle.checked = state.headings;
    if (state.imageToggle) state.imageToggle.checked = state.images;
  }

  function updateStats() {
    const stats = collectPageStats();
    if (!state.statsBox) return stats;

    const rows = [
      ["Слов", stats.wordCount],
      ["Время чтения", stats.readingTimeMin + " мин."],
      ["Заголовков H1–H3", stats.headingsCount],
      ["Внешних ссылок", stats.externalLinksCount],
      ["Картинок без alt", stats.imagesWithoutAlt]
    ];
    state.statsBox.replaceChildren();
    rows.forEach(([label, value]) => {
      const row = document.createElement("div");
      row.className = "stat-row";
      const name = document.createElement("span");
      name.textContent = label;
      const number = document.createElement("strong");
      number.textContent = String(value);
      row.append(name, number);
      state.statsBox.append(row);
    });
    return stats;
  }

  function setStatus(message, isError = false) {
    if (!state.status) return;
    state.status.textContent = message;
    state.status.dataset.error = isError ? "true" : "false";
  }

  function sendBackground(message) {
    return chrome.runtime.sendMessage(message);
  }

  async function loadNote() {
    try {
      const response = await sendBackground({
        type: "GET_DOMAIN_NOTE",
        payload: { hostname: location.hostname }
      });
      if (response?.ok && state.noteField) state.noteField.value = response.note || "";
    } catch (error) {
      setStatus("Не удалось загрузить заметку", true);
    }
  }

  function makeElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function mountWidget() {
    if (document.getElementById(HOST_ID) || !document.body) return;

    const host = document.createElement("div");
    host.id = HOST_ID;
    document.body.appendChild(host);
    const shadow = host.attachShadow({ mode: "open" });
    state.shadow = shadow;

    const style = document.createElement("style");
    style.textContent = `
      :host {
        all: initial;
        position: fixed;
        right: 16px;
        bottom: 16px;
        z-index: 2147483647;
        color: #172033;
        font: 13px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        color-scheme: light;
      }
      * { box-sizing: border-box; }
      .panel {
        width: 292px; max-width: calc(100vw - 32px);
        background: #fff; color: #172033; border: 1px solid #d8deea;
        border-radius: 12px; box-shadow: 0 12px 36px rgba(15,23,42,.22);
        overflow: hidden;
      }
      .header {
        display:flex; align-items:center; justify-content:space-between;
        padding: 11px 12px; background:#f3f6fb; border-bottom:1px solid #e3e8f0;
        font-weight:700;
      }
      .brand { display:flex; align-items:center; gap:8px; }
      .logo { width:22px; height:22px; border-radius:7px; background:#2563eb;
        color:white; display:grid; place-items:center; font-size:12px; }
      button {
        border:0; border-radius:7px; padding:7px 10px; cursor:pointer;
        background:#2563eb; color:#fff; font:inherit; font-size:12px; font-weight:600;
      }
      button.secondary { background:#e9eef8; color:#24324a; }
      button.icon { padding:5px 8px; background:transparent; color:#334155; font-size:16px; }
      .body { padding:12px; display:grid; gap:11px; }
      .section-title { margin:0 0 6px; font-size:12px; font-weight:700; color:#526078; }
      .stats { display:grid; gap:5px; }
      .stat-row { display:flex; justify-content:space-between; gap:12px; }
      .stat-row span { color:#64748b; }
      .stat-row strong { color:#172033; }
      .actions { display:flex; justify-content:flex-end; }
      .toggle { display:flex; align-items:center; gap:8px; margin:6px 0; cursor:pointer; }
      .toggle input { accent-color:#2563eb; }
      textarea {
        display:block; width:100%; min-height:68px; resize:vertical; padding:8px;
        border:1px solid #cbd5e1; border-radius:8px; background:#fff; color:#172033;
        font:inherit; font-size:12px; line-height:1.4;
      }
      .note-actions { display:flex; align-items:center; justify-content:space-between; gap:8px; margin-top:6px; }
      .status { min-height:16px; color:#15803d; font-size:11px; }
      .status[data-error="true"] { color:#dc2626; }
      .collapsed .body { display:none; }
      .collapsed .panel { width:auto; }
      .collapsed .header { border:0; }
    `;

    const panel = makeElement("section", "panel");
    const header = makeElement("div", "header");
    const brand = makeElement("div", "brand");
    brand.append(makeElement("span", "logo", "PL"), makeElement("span", "", "Page Lens"));
    const collapseButton = makeElement("button", "icon", "−");
    collapseButton.type = "button";
    collapseButton.title = "Свернуть / развернуть";
    collapseButton.addEventListener("click", () => {
      state.collapsed = !state.collapsed;
      panel.classList.toggle("collapsed", state.collapsed);
      collapseButton.textContent = state.collapsed ? "+" : "−";
    });
    header.append(brand, collapseButton);

    const body = makeElement("div", "body");
    const statsSection = makeElement("section");
    statsSection.append(makeElement("p", "section-title", "Статистика страницы"));
    state.statsBox = makeElement("div", "stats");
    const refresh = makeElement("button", "secondary", "Обновить");
    refresh.type = "button";
    refresh.addEventListener("click", () => { updateStats(); setStatus("Статистика обновлена"); });
    const refreshRow = makeElement("div", "actions");
    refreshRow.append(refresh);
    statsSection.append(state.statsBox, refreshRow);

    const highlightSection = makeElement("section");
    highlightSection.append(makeElement("p", "section-title", "Подсветка DOM"));
    const headingLabel = makeElement("label", "toggle");
    state.headingToggle = document.createElement("input");
    state.headingToggle.type = "checkbox";
    state.headingToggle.addEventListener("change", () => applyHighlight("headings", state.headingToggle.checked));
    headingLabel.append(state.headingToggle, makeElement("span", "", "Подсветить заголовки (H1–H3)"));
    const imageLabel = makeElement("label", "toggle");
    state.imageToggle = document.createElement("input");
    state.imageToggle.type = "checkbox";
    state.imageToggle.addEventListener("change", () => applyHighlight("images", state.imageToggle.checked));
    imageLabel.append(state.imageToggle, makeElement("span", "", "Показать img без alt"));
    highlightSection.append(headingLabel, imageLabel);

    const noteSection = makeElement("section");
    noteSection.append(makeElement("p", "section-title", "Заметка для " + location.hostname));
    state.noteField = document.createElement("textarea");
    state.noteField.placeholder = "Ваша заметка об этом домене…";
    state.noteField.setAttribute("aria-label", "Заметка для " + location.hostname);
    const noteActions = makeElement("div", "note-actions");
    const saveButton = makeElement("button", "", "Сохранить");
    saveButton.type = "button";
    saveButton.addEventListener("click", async () => {
      try {
        const response = await sendBackground({
          type: "SAVE_DOMAIN_NOTE",
          payload: { hostname: location.hostname, note: state.noteField.value }
        });
        if (!response?.ok) throw new Error(response?.error || "Ошибка сохранения");
        setStatus(response.deleted ? "Заметка удалена" : "Сохранено");
      } catch (error) {
        setStatus("Ошибка сохранения заметки", true);
      }
    });
    state.status = makeElement("span", "status", "");
    noteActions.append(state.status, saveButton);
    noteSection.append(state.noteField, noteActions);

    body.append(statsSection, highlightSection, noteSection);
    panel.append(header, body);
    shadow.append(style, panel);

    updateStats();
    loadNote();
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || typeof message.type !== "string") return;

    if (message.type === "GET_STATS") {
      sendResponse({
        ok: true,
        stats: collectPageStats(),
        state: {
          widgetVisible: state.widgetVisible,
          headings: state.headings,
          images: state.images
        }
      });
      return;
    }

    if (message.type === "TOGGLE_WIDGET") {
      state.widgetVisible = typeof message.payload?.visible === "boolean"
        ? message.payload.visible
        : !state.widgetVisible;
      const host = document.getElementById(HOST_ID);
      if (host) host.style.display = state.widgetVisible ? "" : "none";
      sendResponse({ ok: true, widgetVisible: state.widgetVisible });
      return;
    }

    if (message.type === "SET_HIGHLIGHT") {
      const kind = message.payload?.kind;
      if (kind !== "headings" && kind !== "images") {
        sendResponse({ ok: false, error: "Неизвестный тип подсветки" });
        return;
      }
      applyHighlight(kind, Boolean(message.payload.enabled));
      sendResponse({ ok: true, state: { headings: state.headings, images: state.images } });
      return;
    }

    if (message.type === "SYNC_NOTE") {
      if (message.payload?.hostname === location.hostname && state.noteField) {
        state.noteField.value = "";
        setStatus("Заметка удалена из списка");
      }
      sendResponse({ ok: true });
    }
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountWidget, { once: true });
  } else {
    mountWidget();
  }
})();