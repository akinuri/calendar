import { LANGS, STRINGS, detectLang, localeFor } from "./i18n.js";

/** @typedef {import("./i18n.js").Lang} Lang */
/** @typedef {import("./i18n.js").StringKey} StringKey */
/** @typedef {"day" | "week" | "month" | "year"} View */
/** @typedef {"months" | "seasons"} YearLayout */
/** @typedef {"north" | "south"} Hemisphere */

const VIEWS = /** @type {View[]} */ (["day", "week", "month", "year"]);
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
    /** @type {Lang} */
    lang: loadPref("calendar.lang", LANGS, detectLang()),
    date: startOfDay(new Date()),
    /** Views to return to with Esc after drilling down. @type {{ view: View, date: Date }[]} */
    back: [],
    /** Day the screen was last rendered on, to refresh at midnight. */
    renderedOn: startOfDay(new Date()),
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

    for (const b of els.viewButtons) {
        b.setAttribute("aria-pressed", String(b.dataset.view === state.view));
    }
    els.yearOpts.hidden = state.view !== "year";
    els.seasons.setAttribute("aria-checked", String(state.yearLayout === "seasons"));
    for (const b of els.hemiButtons) {
        b.setAttribute("aria-pressed", String(b.dataset.hemi === state.hemisphere));
        b.disabled = state.yearLayout !== "seasons";
    }
    els.title.textContent = title();
    els.view.replaceChildren();
    els.view.classList.toggle("is-year", state.view === "year");
    state.renderedOn = startOfDay(new Date());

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
        cell.append(dayNum(d));
        cell.addEventListener("click", () => drillDown("day", d));
        grid.append(cell);
    }

    els.view.append(head, grid);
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
        cell.append(h("span", "wd", fmtWeekdayShort.format(d)), dayNum(d));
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
        btn.addEventListener("click", () => drillDown("day", d));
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
    if (e.ctrlKey || e.metaKey || e.altKey) {
        return;
    }
    const key = e.key.toLowerCase();
    if (VIEW_KEYS[key]) {
        state.back = [];
        setView(VIEW_KEYS[key]);
    } else if (key === "t") {
        goToday();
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

setInterval(() => {
    if (!sameDay(state.renderedOn, new Date())) {
        render();
    } else {
        updateNowLine();
    }
}, 30_000);

render();
