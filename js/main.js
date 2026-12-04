import { LANGS, STRINGS, detectLang, localeFor } from "./i18n.js";
import { entriesFromIcs, entriesFromJson, entriesToIcs, entriesToJson, normalizeEntries } from "./io.js";

/** @typedef {import("./i18n.js").Lang} Lang */
/** @typedef {import("./i18n.js").StringKey} StringKey */
/** @typedef {"day" | "week" | "month" | "year"} View */
/** @typedef {"months" | "seasons"} YearLayout */
/** @typedef {"north" | "south"} Hemisphere */

const VIEWS = /** @type {View[]} */ (["day", "week", "month", "year"]);
/** @typedef {import("./io.js").Entry} Entry */
/** @typedef {import("./io.js").Repeat} Repeat */

const ENTRIES_KEY = "calendar.entries";
/** Set when stored entries couldn't be read, so we never overwrite them. */
let entriesLocked = false;

// set by applyLang()
let LOCALE = "en";
let FIRST_DAY = 1;

const els = {
    title: /** @type {HTMLElement} */ (document.getElementById("title")),
    view: /** @type {HTMLElement} */ (document.getElementById("view")),
    today: /** @type {HTMLButtonElement} */ (document.getElementById("today")),
    prev: /** @type {HTMLButtonElement} */ (document.getElementById("prev")),
    next: /** @type {HTMLButtonElement} */ (document.getElementById("next")),
    viewButtons: /** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll("[data-view]")),
    yearOpts: /** @type {HTMLElement} */ (document.getElementById("year-opts")),
    seasons: /** @type {HTMLButtonElement} */ (document.getElementById("seasons")),
    schedule: /** @type {HTMLButtonElement} */ (document.getElementById("schedule")),
    hemiButtons: /** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll("[data-hemi]")),
    langButtons: /** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll("[data-lang]")),
};

/** @typedef {"winter" | "spring" | "summer" | "autumn"} Season */

/** Seasons per column in the seasons layout (Dec–Feb, Mar–May, ...). @type {Record<Hemisphere, Season[]>} */
const SEASONS = {
    north: ["winter", "spring", "summer", "autumn", "winter"],
    south: ["summer", "autumn", "winter", "spring", "summer"],
};

/** @type {Record<Season, string>} */
const SEASON_ICONS = {
    winter: '<path d="M12 2v20M2 12h20M4.9 4.9l14.2 14.2M19.1 4.9L4.9 19.1"/>',
    spring: '<path d="M7 20h10M10 20c5.5-2.5.8-6.4 3-10"/><path d="M9.5 9.4c1.1.8 1.8 2.2 2.3 3.7-2 .4-3.5.4-4.8-.3-1.2-.6-2.3-1.9-3-4.2 2.8-.5 4.4 0 5.5.8z"/><path d="M14.1 6a7 7 0 0 0-1.1 4c1.9-.1 3.3-.6 4.3-1.4 1-1 1.6-2.3 1.7-4.6-2.7.1-4 1-4.9 2z"/>',
    summer: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    autumn: '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10z"/><path d="M2 21c0-3 1.9-5.4 5.1-6C9.5 14.5 12 13 13 12"/>',
};

const state = {
    /** @type {View} */
    view: loadPref("calendar.view", VIEWS, "month"),
    /** @type {YearLayout} */
    yearLayout: loadPref("calendar.yearLayout", ["months", "seasons"], "months"),
    /** @type {Hemisphere} */
    hemisphere: loadPref("calendar.hemisphere", ["north", "south"], "north"),
    /** Show the current view's period as a list of entries. */
    schedule: loadPref("calendar.schedule", ["on", "off"], "off") === "on",
    /** @type {Lang} */
    lang: loadPref("calendar.lang", LANGS, detectLang()),
    date: startOfDay(new Date()),
    /** Views to return to with Esc after drilling down. @type {{ view: View, date: Date }[]} */
    back: [],
    /** Day the screen was last rendered on, to refresh at midnight. */
    renderedOn: startOfDay(new Date()),
    /** All entries; a date can have several. */
    entries: loadEntries(),
};

// ---- dates ----

/** @param {Date} d */
function startOfDay(d) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** @param {Date} d @param {number} n */
function addDays(d, n) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

/** Adds months, clamping the day so Jan 31 + 1 month is Feb 28/29. @param {Date} d @param {number} n */
function addMonths(d, n) {
    const y = d.getFullYear();
    const m = d.getMonth() + n;
    const last = new Date(y, m + 1, 0).getDate();
    return new Date(y, m, Math.min(d.getDate(), last));
}

/** @param {Date} d */
function startOfWeek(d) {
    return addDays(d, -((d.getDay() - FIRST_DAY + 7) % 7));
}

/** @param {Date} a @param {Date} b */
function sameDay(a, b) {
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** @param {Date} d */
function isToday(d) {
    return sameDay(d, new Date());
}

/** First day of the week for the locale (0 = Sunday), Monday if unknown. */
function getFirstDayOfWeek() {
    try {
        const loc = /** @type {any} */ (new Intl.Locale(LOCALE));
        const info = loc.getWeekInfo ? loc.getWeekInfo() : loc.weekInfo;
        if (info) {
            return info.firstDay % 7;
        }
    } catch {
        // fall through
    }
    return 1;
}

/** @param {Intl.DateTimeFormatOptions} opts */
function fmt(opts) {
    return new Intl.DateTimeFormat(LOCALE, opts);
}

// set by applyLang()
let fmtWeekdayShort = fmt({ weekday: "short" });
let fmtWeekdayMini = fmt({ weekday: "narrow" });
let fmtMonthLong = fmt({ month: "long" });
let fmtHour = fmt({ hour: "numeric" });

// ---- language ----

/** @param {StringKey} key */
function t(key) {
    return STRINGS[state.lang][key];
}

/** Translate the static UI and set up date formatting for the current language. */
function applyLang() {
    LOCALE = localeFor(state.lang);
    FIRST_DAY = getFirstDayOfWeek();
    fmtWeekdayShort = fmt({ weekday: "short" });
    // one-letter Turkish day names are ambiguous (P = Mon, Thu, Sun)
    fmtWeekdayMini = fmt({ weekday: state.lang === "tr" ? "short" : "narrow" });
    fmtMonthLong = fmt({ month: "long" });
    fmtHour = fmt({ hour: "numeric" });

    document.documentElement.lang = state.lang;
    document.title = t("title");
    for (const el of document.querySelectorAll("[data-i18n]")) {
        el.textContent = t(/** @type {StringKey} */ (/** @type {HTMLElement} */ (el).dataset.i18n));
    }
    for (const el of document.querySelectorAll("[data-i18n-placeholder]")) {
        el.setAttribute("placeholder", t(/** @type {StringKey} */ (/** @type {HTMLElement} */ (el).dataset.i18nPlaceholder)));
    }
    for (const el of document.querySelectorAll("[data-i18n-label]")) {
        el.setAttribute("aria-label", t(/** @type {StringKey} */ (/** @type {HTMLElement} */ (el).dataset.i18nLabel)));
    }
    for (const b of els.langButtons) {
        b.setAttribute("aria-pressed", String(b.dataset.lang === state.lang));
    }
}

// ---- storage ----

/**
 * @template {string} T
 * @param {string} key
 * @param {T[]} allowed
 * @param {T} fallback
 * @returns {T}
 */
function loadPref(key, allowed, fallback) {
    try {
        const v = localStorage.getItem(key);
        if (allowed.includes(/** @type {T} */ (v))) {
            return /** @type {T} */ (v);
        }
    } catch {
        // storage unavailable
    }
    return fallback;
}

/** @param {string} key @param {string} value */
function savePref(key, value) {
    try {
        localStorage.setItem(key, value);
    } catch {
        // storage unavailable
    }
}

// ---- entries ----

/** @param {Date} d */
function dateKey(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** @param {string} key "YYYY-MM-DD" */
function keyToDate(key) {
    const [y, m, d] = key.split("-").map(Number);
    return new Date(y, m - 1, d);
}

function newId() {
    return crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

/**
 * Stored as { v: 3, entries: [{ id, date: "YYYY-MM-DD", title, description, repeat }] }; repeat came later, missing means "".
 * Bump v and migrate here when the format changes.
 *   v2: { v: 2, entries: [{ id, date, name }] }, name became title
 *   v1: { v: 1, entries: [{ date, name }] }, one entry per date, no ids
 *   "calendar.marks" { v: 1, dates: [...] }: unnamed marks, before entries existed
 * Older keys and formats are read but never deleted.
 * @returns {Entry[]}
 */
function loadEntries() {
    try {
        const raw = localStorage.getItem(ENTRIES_KEY);
        if (raw) {
            const list = entriesFromJson(raw, newId);
            if (list) {
                return list;
            }
            console.warn("calendar: unknown entries format, leaving it untouched", raw);
            entriesLocked = true;
            return [];
        }
        const legacy = JSON.parse(localStorage.getItem("calendar.marks") ?? "null");
        if (legacy?.v === 1 && Array.isArray(legacy.dates)) {
            return normalizeEntries(legacy.dates.map((/** @type {unknown} */ date) => ({ date })), newId);
        }
    } catch (e) {
        console.warn("calendar: could not read entries, leaving them untouched", e);
        entriesLocked = true;
    }
    return [];
}

function saveEntries() {
    if (entriesLocked) {
        return;
    }
    try {
        localStorage.setItem(ENTRIES_KEY, entriesToJson(state.entries));
    } catch {
        // storage unavailable
    }
}

/** @param {Date} d */
function entriesOn(d) {
    return state.entries.filter((e) => occursOn(e, d));
}

/**
 * Whether an entry falls on a day: its own date, or a repeat of it in any year, before or after.
 * Repeats of the 29th to 31st fall on the last day of shorter months.
 * @param {Entry} e
 * @param {Date} d
 */
function occursOn(e, d) {
    const key = dateKey(d);
    if (e.date === key) {
        return true;
    }
    if (!e.repeat) {
        return false;
    }
    const [, month, day] = e.date.split("-").map(Number);
    if (e.repeat === "yearly" && d.getMonth() + 1 !== month) {
        return false;
    }
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    return d.getDate() === Math.min(day, last);
}

/**
 * Show a day's entries on its element. Right-click adds one, clicking an entry edits it.
 * @param {HTMLElement} el
 * @param {Date} d
 * @param {HTMLElement} [slot] where to list the entries, if this view has room for them
 * @param {boolean} [details] also show descriptions
 */
function withEntries(el, d, slot, details = false) {
    const entries = entriesOn(d);
    el.classList.toggle("has-entry", entries.length > 0);
    if (!slot && entries.length > 0) {
        // no room for names: a dot per entry, at most four
        const dots = h("span", "dots");
        for (let i = 0; i < Math.min(entries.length, 4); i++) {
            dots.append(h("span", "dot"));
        }
        el.append(dots);
    }
    const anchor = /** @type {HTMLElement} */ (el.querySelector(".day-num") ?? el);
    if (slot) {
        slot.append(...entries.map((entry) => entryChip(entry, d, details)));
    }
    el.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        openEditor(d, anchor);
    });
}

/**
 * An entry's chip; clicking it edits the entry.
 * @param {Entry} entry
 * @param {Date} d the day it's shown on
 * @param {boolean} details also show the description
 */
function entryChip(entry, d, details) {
    const chip = h("span", "entry-chip");
    chip.append(h("span", entry.title ? "entry-title" : "entry-title untitled", entry.title || t("untitled")));
    if (details && entry.description) {
        chip.append(h("span", "entry-desc", entry.description));
    }
    chip.addEventListener("click", (e) => {
        e.stopPropagation();
        openEditor(d, chip, entry);
    });
    return chip;
}

/**
 * Put a popover below an element, or above it if there's no room, kept on screen.
 * @param {HTMLElement} el
 * @param {HTMLElement} anchor
 */
function placePopover(el, anchor) {
    const r = anchor.getBoundingClientRect();
    const margin = 16;
    const w = el.offsetWidth;
    const hgt = el.offsetHeight;
    const left = Math.min(Math.max(r.left, margin), innerWidth - w - margin);
    let top = r.bottom + 8;
    if (top + hgt > innerHeight - margin) {
        top = Math.max(margin, r.top - hgt - 8);
    }
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
}

// ---- entry editor ----

const editor = {
    el: /** @type {HTMLFormElement} */ (document.getElementById("entry-editor")),
    heading: /** @type {HTMLElement} */ (document.querySelector("#entry-editor .popover-title")),
    dateInput: /** @type {HTMLInputElement} */ (document.querySelector("#entry-editor [data-field=date]")),
    titleInput: /** @type {HTMLInputElement} */ (document.querySelector("#entry-editor [data-field=title]")),
    descInput: /** @type {HTMLTextAreaElement} */ (document.querySelector("#entry-editor [data-field=description]")),
    save: /** @type {HTMLButtonElement} */ (document.querySelector("#entry-editor [data-act=save]")),
    cancel: /** @type {HTMLButtonElement} */ (document.querySelector("#entry-editor [data-act=cancel]")),
    remove: /** @type {HTMLButtonElement} */ (document.querySelector("#entry-editor [data-act=remove]")),
    repeatButtons: /** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll("#entry-editor [data-repeat]")),
    /** @type {Repeat} */
    repeat: "",
    open: false,
    /** The entry being edited, or null when adding a new one. @type {Entry | null} */
    entry: null,
};

/**
 * @param {Date} d
 * @param {HTMLElement} anchor element to open under
 * @param {Entry} [entry] entry to edit; omit to add a new one
 */
function openEditor(d, anchor, entry) {
    editor.open = true;
    editor.entry = entry ?? null;
    editor.heading.textContent = t(entry ? "editEntry" : "newEntry");
    // a repeat's own date, not the day it was clicked on
    editor.dateInput.value = entry?.date ?? dateKey(d);
    editor.titleInput.value = entry?.title ?? "";
    editor.descInput.value = entry?.description ?? "";
    setRepeat(entry?.repeat ?? "");
    editor.remove.hidden = !entry;
    updateSave();
    editor.el.hidden = false;
    placePopover(editor.el, anchor);
    // the editor takes over from the day popup it may have been opened from
    closeDayPopup();

    editor.titleInput.focus();
    editor.titleInput.setSelectionRange(editor.titleInput.value.length, editor.titleInput.value.length);
}

function closeEditor() {
    editor.el.hidden = true;
    editor.open = false;
    editor.entry = null;
}

/** @param {Repeat} repeat */
function setRepeat(repeat) {
    editor.repeat = repeat;
    for (const b of editor.repeatButtons) {
        b.setAttribute("aria-pressed", String(b.dataset.repeat === repeat));
    }
}

function updateSave() {
    editor.save.disabled = editor.titleInput.value.trim() === "" || !editor.dateInput.value;
}

function saveEditor() {
    const title = editor.titleInput.value.trim();
    const description = editor.descInput.value.trim();
    const date = editor.dateInput.value; // "YYYY-MM-DD", same as dateKey()
    if (!editor.open || !title || !date) {
        return;
    }
    if (editor.entry) {
        editor.entry.title = title;
        editor.entry.description = description;
        editor.entry.date = date;
        editor.entry.repeat = editor.repeat;
    } else {
        state.entries.push({ id: newId(), date, title, description, repeat: editor.repeat });
    }
    saveEntries();
    closeEditor();
    render();
}

editor.titleInput.addEventListener("input", updateSave);
editor.dateInput.addEventListener("input", updateSave);
for (const b of editor.repeatButtons) {
    b.addEventListener("click", () => setRepeat(/** @type {Repeat} */ (b.dataset.repeat)));
}

const newEntryBtn = /** @type {HTMLButtonElement} */ (document.getElementById("new-entry"));
newEntryBtn.addEventListener("click", () => openEditor(state.date, newEntryBtn));
// Enter in a field or the Save button submits the form
editor.el.addEventListener("submit", (e) => {
    e.preventDefault();
    saveEditor();
});
editor.cancel.addEventListener("click", closeEditor);
editor.remove.addEventListener("click", () => {
    const entry = editor.entry;
    if (!entry || !confirm(t("removeConfirm").replace("{title}", entry.title || t("untitled")))) {
        return;
    }
    state.entries = state.entries.filter((e) => e !== entry);
    saveEntries();
    closeEditor();
    render();
});
document.addEventListener("mousedown", (e) => {
    if (!editor.el.hidden && !editor.el.contains(/** @type {Node} */ (e.target))) {
        closeEditor();
    }
});

// ---- day popup (year view): a day's entries without leaving the year ----

const dayPopup = {
    el: /** @type {HTMLElement} */ (document.getElementById("day-popup")),
    heading: /** @type {HTMLButtonElement} */ (document.querySelector("#day-popup .day-popup-title")),
    list: /** @type {HTMLElement} */ (document.querySelector("#day-popup .entry-names")),
    /** The day shown. */
    date: new Date(),
    /** The day it showed when the current click began; the mousedown closes it first. @type {string | null} */
    shownAtPress: null,
};

/** @param {Date} d @param {HTMLElement} anchor */
function openDayPopup(d, anchor) {
    dayPopup.date = d;
    dayPopup.heading.textContent = fmt({ weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(d);
    const entries = entriesOn(d);
    dayPopup.list.replaceChildren(
        ...(entries.length ? entries.map((e) => entryChip(e, d, true)) : [h("div", "day-popup-empty", t("noEntries"))]),
    );
    dayPopup.el.hidden = false;
    placePopover(dayPopup.el, anchor);
}

function closeDayPopup() {
    dayPopup.el.hidden = true;
}

dayPopup.heading.addEventListener("click", () => drillDown("day", dayPopup.date));

document.addEventListener("mousedown", (e) => {
    dayPopup.shownAtPress = dayPopup.el.hidden ? null : dateKey(dayPopup.date);
    if (!dayPopup.el.hidden && !dayPopup.el.contains(/** @type {Node} */ (e.target))) {
        closeDayPopup();
    }
});

/** Click on a day in the year view: the first shows its popup, a second one opens the day. @param {Date} d @param {HTMLElement} anchor */
function clickYearDay(d, anchor) {
    const shown = dayPopup.el.hidden ? dayPopup.shownAtPress : dateKey(dayPopup.date);
    dayPopup.shownAtPress = null;
    if (shown === dateKey(d)) {
        drillDown("day", d);
    } else {
        openDayPopup(d, anchor);
    }
}

// ---- import / export ----

const io = {
    button: /** @type {HTMLButtonElement} */ (document.getElementById("io")),
    menu: /** @type {HTMLElement} */ (document.getElementById("io-menu")),
    file: /** @type {HTMLInputElement} */ (document.getElementById("io-file")),
    toast: /** @type {HTMLElement} */ (document.getElementById("toast")),
};
let toastTimer = 0;

/** @param {string} text */
function showToast(text) {
    io.toast.textContent = text;
    io.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (io.toast.hidden = true), 3000);
}

function closeIoMenu() {
    io.menu.hidden = true;
}

/** @param {string} text @param {string} filename @param {string} type */
function download(text, filename, type) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    // revoking right away can cancel the download in some browsers
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Add the file's entries to ours. Entries we already have (same id, or same date, title
 * and description) are skipped, so importing twice changes nothing.
 * @param {File} file
 */
async function importFile(file) {
    let list;
    try {
        const text = await file.text();
        list = /\.ics$/i.test(file.name) || text.trimStart().startsWith("BEGIN:VCALENDAR")
            ? entriesFromIcs(text, newId)
            : entriesFromJson(text, newId);
    } catch {
        list = null;
    }
    if (!list) {
        showToast(t("importFailed"));
        return;
    }
    const ids = new Set(state.entries.map((e) => e.id));
    const same = new Set(state.entries.map((e) => `${e.date}\n${e.title}\n${e.description}`));
    const added = list.filter((e) => !ids.has(e.id) && !same.has(`${e.date}\n${e.title}\n${e.description}`));
    if (added.length === 0) {
        showToast(t("importNothing"));
        return;
    }
    state.entries.push(...added);
    saveEntries();
    render();
    showToast(t("imported").replace("{n}", String(added.length)));
}

io.button.addEventListener("click", () => {
    if (!io.menu.hidden) {
        closeIoMenu();
        return;
    }
    io.menu.hidden = false;
    const r = io.button.getBoundingClientRect();
    io.menu.style.top = `${r.bottom + 8}px`;
    io.menu.style.left = `${Math.min(r.left, innerWidth - io.menu.offsetWidth - 16)}px`;
});
io.menu.addEventListener("click", (e) => {
    const act = /** @type {HTMLElement} */ (e.target).closest("[data-io]")?.getAttribute("data-io");
    if (!act) {
        return;
    }
    closeIoMenu();
    const stamp = dateKey(new Date());
    if (act === "import") {
        io.file.click();
    } else if (act === "json") {
        download(entriesToJson(state.entries), `calendar-${stamp}.json`, "application/json");
    } else if (act === "ics") {
        download(entriesToIcs(state.entries), `calendar-${stamp}.ics`, "text/calendar");
    }
});
io.file.addEventListener("change", () => {
    const file = io.file.files?.[0];
    io.file.value = "";
    if (file) {
        importFile(file);
    }
});
document.addEventListener("mousedown", (e) => {
    const target = /** @type {Node} */ (e.target);
    if (!io.menu.hidden && !io.menu.contains(target) && !io.button.contains(target)) {
        closeIoMenu();
    }
});

// ---- dom ----

/**
 * @param {string} tag
 * @param {string} [className]
 * @param {string} [text]
 */
function h(tag, className, text) {
    const el = document.createElement(tag);
    if (className) {
        el.className = className;
    }
    if (text !== undefined) {
        el.textContent = text;
    }
    return el;
}

/** @param {Date} d */
function dayNum(d) {
    return h("span", "day-num", String(d.getDate()));
}

// ---- navigation ----

/** @param {View} view @param {Date} [date] */
function setView(view, date = state.date) {
    state.view = view;
    state.date = date;
    savePref("calendar.view", view);
    render();
}

/** Switch view and remember where we came from, so Esc goes back. @param {View} view @param {Date} date */
function drillDown(view, date) {
    state.back.push({ view: state.view, date: state.date });
    setView(view, date);
}

function goBack() {
    const prev = state.back.pop();
    if (prev) {
        setView(prev.view, prev.date);
    }
}

/** @param {number} dir -1 or 1 */
function step(dir) {
    const d = state.date;
    switch (state.view) {
        case "day":
            state.date = addDays(d, dir);
            break;
        case "week":
            state.date = addDays(d, 7 * dir);
            break;
        case "month":
            state.date = addMonths(d, dir);
            break;
        case "year":
            state.date = addMonths(d, 12 * dir);
            break;
    }
    render();
}

function goToday() {
    state.date = startOfDay(new Date());
    render();
}

// ---- render ----

function render() {
    const prevScroll = els.view.querySelector(".tg")?.scrollTop;
    // keep the schedule's scroll position when only its entries changed
    const sched = /** @type {HTMLElement | null} */ (els.view.querySelector(".schedule"));
    const prevSchedScroll = sched?.dataset.range === viewRange().map(dateKey).join("/") ? sched.scrollTop : null;

    for (const b of els.viewButtons) {
        b.setAttribute("aria-pressed", String(b.dataset.view === state.view));
    }
    els.schedule.setAttribute("aria-checked", String(state.schedule));
    els.yearOpts.hidden = state.view !== "year" || state.schedule;
    els.seasons.setAttribute("aria-checked", String(state.yearLayout === "seasons"));
    for (const b of els.hemiButtons) {
        b.setAttribute("aria-pressed", String(b.dataset.hemi === state.hemisphere));
        b.disabled = state.yearLayout !== "seasons";
    }
    els.title.textContent = title();
    els.view.replaceChildren();
    closeDayPopup();
    els.view.classList.toggle("is-year", state.view === "year" && !state.schedule);
    state.renderedOn = startOfDay(new Date());

    if (state.schedule) {
        renderSchedule(prevSchedScroll);
        return;
    }
    switch (state.view) {
        case "day":
            renderTimeGrid([state.date], prevScroll);
            break;
        case "week": {
            const start = startOfWeek(state.date);
            renderTimeGrid(Array.from({ length: 7 }, (_, i) => addDays(start, i)), prevScroll);
            break;
        }
        case "month":
            renderMonth();
            break;
        case "year":
            renderYear();
            break;
    }
}

function title() {
    const d = state.date;
    switch (state.view) {
        case "day":
            return fmt({ weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(d);
        case "week": {
            const start = startOfWeek(d);
            return fmt({ day: "numeric", month: "short", year: "numeric" }).formatRange(start, addDays(start, 6));
        }
        case "month":
            return fmt({ month: "long", year: "numeric" }).format(d);
        case "year":
            return String(d.getFullYear());
    }
}

function renderMonth() {
    const first = new Date(state.date.getFullYear(), state.date.getMonth(), 1);
    const start = startOfWeek(first);
    const daysInMonth = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    const weeks = Math.ceil(((first.getDay() - FIRST_DAY + 7) % 7 + daysInMonth) / 7);

    const head = h("div", "month-head");
    for (let i = 0; i < 7; i++) {
        head.append(h("div", "", fmtWeekdayShort.format(addDays(start, i))));
    }

    const grid = h("div", "month-grid");
    grid.style.gridTemplateRows = `repeat(${weeks}, 1fr)`;
    for (let i = 0; i < weeks * 7; i++) {
        const d = addDays(start, i);
        const cell = h("button", "month-cell");
        cell.classList.toggle("out", d.getMonth() !== first.getMonth());
        cell.classList.toggle("today", isToday(d));
        cell.classList.toggle("last-row", i >= (weeks - 1) * 7);
        const names = h("span", "entry-names");
        cell.append(dayNum(d), names);
        cell.addEventListener("click", () => drillDown("day", d));
        withEntries(cell, d, names);
        grid.append(cell);
    }

    els.view.append(head, grid);
    for (const cell of grid.children) {
        fitChips(/** @type {HTMLElement} */ (cell));
    }
}

/**
 * Hide the entry chips that don't fit in a month cell and show "+N" instead,
 * which opens the day (clicking the cell does the same).
 * @param {HTMLElement} cell
 */
function fitChips(cell) {
    const slot = cell.querySelector(".entry-names");
    if (!slot || slot.children.length === 0) {
        return;
    }
    const chips = /** @type {HTMLElement[]} */ ([...slot.children]);
    const bottom = cell.getBoundingClientRect().bottom - 6;
    const fits = (/** @type {HTMLElement} */ el) => el.getBoundingClientRect().bottom <= bottom;
    if (fits(chips[chips.length - 1])) {
        return;
    }
    const more = h("span", "entry-more");
    slot.append(more);
    let shown = chips.length;
    do {
        shown--;
        chips[shown].hidden = true;
        more.textContent = `+${chips.length - shown}`;
    } while (shown > 0 && !fits(more));
}

/** @param {Date[]} days @param {number | undefined} prevScroll */
function renderTimeGrid(days, prevScroll) {
    const scroller = h("div", "tg");
    scroller.style.setProperty("--cols", String(days.length));

    const head = h("div", "tg-head");
    head.append(h("div"));
    for (const d of days) {
        const cell = h("button", "tg-day");
        cell.classList.toggle("today", isToday(d));
        const names = h("span", "entry-names");
        cell.append(h("span", "wd", fmtWeekdayShort.format(d)), dayNum(d), names);
        withEntries(cell, d, names);
        if (days.length > 1) {
            cell.addEventListener("click", () => drillDown("day", d));
        } else {
            cell.tabIndex = -1;
            cell.style.cursor = "default";
        }
        head.append(cell);
    }

    const body = h("div", "tg-body");
    const gutter = h("div", "tg-gutter");
    for (let hr = 1; hr < 24; hr++) {
        const label = h("span", "", fmtHour.format(new Date(2000, 0, 1, hr)));
        label.style.top = `calc(${hr} * var(--hour))`;
        gutter.append(label);
    }
    body.append(gutter);

    for (const d of days) {
        const col = h("div", "tg-col");
        if (isToday(d)) {
            col.append(h("div", "now"));
        }
        body.append(col);
    }

    scroller.append(head, body);
    els.view.append(scroller);
    updateNowLine();

    if (prevScroll !== undefined) {
        scroller.scrollTop = prevScroll;
    } else {
        // start around 7:00, or a bit before now if that's later
        const hourPx = body.querySelector(".tg-col")?.getBoundingClientRect().height ?? 0;
        const now = new Date();
        const startHour = days.some(isToday) ? Math.max(7, now.getHours() - 2) : 7;
        scroller.scrollTop = (hourPx / 24) * startHour;
    }
}

/** First and last day of the period the current view shows. @returns {[Date, Date]} */
function viewRange() {
    const d = state.date;
    switch (state.view) {
        case "day":
            return [d, d];
        case "week": {
            const start = startOfWeek(d);
            return [start, addDays(start, 6)];
        }
        case "month":
            return [new Date(d.getFullYear(), d.getMonth(), 1), new Date(d.getFullYear(), d.getMonth() + 1, 0)];
        case "year":
            return [new Date(d.getFullYear(), 0, 1), new Date(d.getFullYear(), 11, 31)];
    }
}

/**
 * The current view's period as a list: entries grouped by day, days without entries skipped.
 * Month headings when the period spans more than one month.
 * @param {number | null} scrollTop position to keep, or null for the top
 */
function renderSchedule(scrollTop) {
    const [start, end] = viewRange();
    const from = dateKey(start);
    const to = dateKey(end);
    const wrap = h("div", "schedule");
    wrap.dataset.range = `${from}/${to}`;
    /** @type {string[]} */
    const dates = [];
    for (let d = new Date(start); d <= end; d = addDays(d, 1)) {
        if (entriesOn(d).length > 0) {
            dates.push(dateKey(d));
        }
    }
    const headings = from.slice(0, 7) !== to.slice(0, 7);

    if (dates.length === 0) {
        wrap.append(h("div", "schedule-empty", t("noEntries")));
    }
    let month = "";
    for (const key of dates) {
        const d = keyToDate(key);
        if (headings && key.slice(0, 7) !== month) {
            month = key.slice(0, 7);
            wrap.append(h("div", "schedule-month", fmt({ month: "long", year: "numeric" }).format(d)));
        }
        const row = h("div", "schedule-day");
        const dateBtn = h("button", "schedule-date");
        dateBtn.classList.toggle("today", isToday(d));
        dateBtn.append(dayNum(d), h("span", "schedule-wd", fmtWeekdayShort.format(d)));
        dateBtn.addEventListener("click", () => drillDown("day", d));
        const list = h("div", "entry-names");
        row.append(dateBtn, list);
        withEntries(row, d, list, true);
        wrap.append(row);
    }

    els.view.append(wrap);
    wrap.scrollTop = scrollTop ?? 0;
}

function renderYear() {
    const year = state.date.getFullYear();
    const wrap = h("div", "year");

    if (state.yearLayout === "seasons") {
        wrap.classList.add("seasons");
        // one season per column, last year's December through next year's February
        SEASONS[state.hemisphere].forEach((season, i) => {
            const col = h("div", "season");
            const label = h("div", `season-label ${season}`);
            label.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${SEASON_ICONS[season]}</svg>`;
            label.append(t(season));
            col.append(label);
            for (let row = 0; row < 3; row++) {
                col.append(renderMini(new Date(year, i * 3 - 1 + row, 1), year));
            }
            wrap.append(col);
        });
    } else {
        for (let m = 0; m < 12; m++) {
            wrap.append(renderMini(new Date(year, m, 1), year));
        }
    }

    els.view.append(wrap);
}

/**
 * One small month box. Months outside the shown year are faded and show their year.
 * @param {Date} first first day of the month
 * @param {number} year the year being shown
 */
function renderMini(first, year) {
    const m = first.getMonth();
    const start = startOfWeek(first);
    const other = first.getFullYear() !== year;
    const mini = h("section", other ? "mini faded" : "mini");

    const name = other ? fmt({ month: "long", year: "numeric" }).format(first) : fmtMonthLong.format(first);
    const titleBtn = h("button", "mini-title", name);
    titleBtn.addEventListener("click", () => drillDown("month", first));
    mini.append(titleBtn);

    const grid = h("div", "mini-grid");
    for (let i = 0; i < 7; i++) {
        grid.append(h("div", "wd", fmtWeekdayMini.format(addDays(start, i))));
    }
    // always 6 rows so all months line up
    for (let i = 0; i < 42; i++) {
        const d = addDays(start, i);
        if (d.getMonth() !== m) {
            grid.append(h("div"));
            continue;
        }
        const btn = h("button", "mini-day");
        btn.classList.toggle("today", isToday(d));
        btn.append(dayNum(d));
        btn.addEventListener("click", () => clickYearDay(d, btn));
        withEntries(btn, d);
        grid.append(btn);
    }
    mini.append(grid);
    return mini;
}

function updateNowLine() {
    const now = new Date();
    const minutes = now.getHours() * 60 + now.getMinutes();
    for (const line of els.view.querySelectorAll(".now")) {
        /** @type {HTMLElement} */ (line).style.top = `calc(${minutes / 60} * var(--hour))`;
    }
}

// ---- tooltips ----

// Icon-only buttons say what they do on hover, and controls that need it explain
// themselves (data-tip). Read when shown, so it follows the language and the theme
// button's state.
/** @type {any} */ (globalThis).tippy?.("button.icon-btn, [data-tip]", {
    content: "",
    onShow(/** @type {any} */ tip) {
        const el = /** @type {HTMLElement} */ (tip.reference);
        tip.setContent(el.dataset.tip ? t(/** @type {StringKey} */ (el.dataset.tip)) : (el.getAttribute("aria-label") ?? ""));
    },
    theme: "app",
    arrow: false,
    offset: [0, 8],
    delay: [300, 0],
});

// ---- theme ----

const THEME_KEY = "calendar.theme";
const themeBtn = /** @type {HTMLButtonElement} */ (document.getElementById("theme"));
const systemDark = matchMedia("(prefers-color-scheme: dark)");

/** @param {"light" | "dark"} theme */
function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    themeBtn.setAttribute("aria-label", t(theme === "dark" ? "lightMode" : "darkMode"));
}

themeBtn.addEventListener("click", () => {
    const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    applyTheme(theme);
    try {
        localStorage.setItem(THEME_KEY, theme);
    } catch {
        // storage unavailable
    }
});

// follow the system until the user picks a theme
systemDark.addEventListener("change", () => {
    let saved = null;
    try {
        saved = localStorage.getItem(THEME_KEY);
    } catch {
        // storage unavailable
    }
    if (!saved) {
        applyTheme(systemDark.matches ? "dark" : "light");
    }
});

applyLang();
applyTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");

// ---- events ----

els.today.addEventListener("click", goToday);
els.prev.addEventListener("click", () => step(-1));
els.next.addEventListener("click", () => step(1));
for (const b of els.viewButtons) {
    b.addEventListener("click", () => {
        state.back = [];
        setView(/** @type {View} */ (b.dataset.view));
    });
}

for (const b of els.langButtons) {
    b.addEventListener("click", () => {
        state.lang = /** @type {Lang} */ (b.dataset.lang);
        savePref("calendar.lang", state.lang);
        applyLang();
        applyTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
        render();
    });
}

function toggleSchedule() {
    state.schedule = !state.schedule;
    savePref("calendar.schedule", state.schedule ? "on" : "off");
    render();
}
els.schedule.addEventListener("click", toggleSchedule);

els.seasons.addEventListener("click", () => {
    state.yearLayout = state.yearLayout === "seasons" ? "months" : "seasons";
    savePref("calendar.yearLayout", state.yearLayout);
    render();
});
for (const b of els.hemiButtons) {
    b.addEventListener("click", () => {
        state.hemisphere = /** @type {Hemisphere} */ (b.dataset.hemi);
        savePref("calendar.hemisphere", state.hemisphere);
        render();
    });
}

/** @type {Record<string, View>} */
const VIEW_KEYS = { d: "day", w: "week", m: "month", y: "year" };

document.addEventListener("keydown", (e) => {
    if (!io.menu.hidden) {
        const items = /** @type {HTMLElement[]} */ ([...io.menu.querySelectorAll("button")]);
        const i = items.indexOf(/** @type {HTMLElement} */ (document.activeElement));
        if (e.key === "Escape") {
            closeIoMenu();
            io.button.focus();
            e.preventDefault();
        } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            const step = e.key === "ArrowDown" ? 1 : -1;
            const next = i < 0 ? (step > 0 ? 0 : items.length - 1) : (i + step + items.length) % items.length;
            items[next].focus();
            e.preventDefault();
        }
        return;
    }
    if (!dayPopup.el.hidden && e.key === "Escape") {
        closeDayPopup();
        e.preventDefault();
        return;
    }
    // while the entry editor is open, keys belong to it
    if (!editor.el.hidden) {
        if (e.key === "Escape") {
            closeEditor();
            e.preventDefault();
        } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && e.target === editor.descInput) {
            // plain Enter in the description is a new line
            editor.el.requestSubmit();
            e.preventDefault();
        }
        return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) {
        return;
    }
    const key = e.key.toLowerCase();
    if (VIEW_KEYS[key]) {
        state.back = [];
        setView(VIEW_KEYS[key]);
    } else if (key === "t") {
        goToday();
    } else if (key === "a") {
        toggleSchedule();
    } else if (e.key === "ArrowLeft") {
        step(-1);
    } else if (e.key === "ArrowRight") {
        step(1);
    } else if (e.key === "Escape") {
        goBack();
    } else {
        return;
    }
    e.preventDefault();
});

// month cells fit their entry chips to their size
let resizeTimer = 0;
addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
        if (state.view === "month") {
            render();
        }
    }, 100);
});

setInterval(() => {
    if (!sameDay(state.renderedOn, new Date())) {
        render();
    } else {
        updateNowLine();
    }
}, 30_000);

render();
