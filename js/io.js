// Reading and writing entries: the app's own JSON format and iCalendar (.ics).

/** @typedef {"" | "monthly" | "yearly"} Repeat */
/** @typedef {{ id: string, date: string, title: string, description: string, repeat: Repeat }} Entry */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const REPEATS = ["monthly", "yearly"];

/**
 * Turn raw entries from any saved format into clean entries. Invalid ones are dropped.
 * Older formats used `name` instead of `title` and had no `repeat`.
 * @param {any[]} raw
 * @param {() => string} makeId for entries without an id
 * @returns {Entry[]}
 */
export function normalizeEntries(raw, makeId) {
    /** @type {Entry[]} */
    const list = [];
    for (const e of raw) {
        if (typeof e?.date === "string" && DATE_RE.test(e.date)) {
            list.push({
                id: typeof e.id === "string" && e.id ? e.id : makeId(),
                date: e.date,
                title: String(e.title ?? e.name ?? ""),
                description: String(e.description ?? ""),
                repeat: REPEATS.includes(e.repeat) ? e.repeat : "",
            });
        }
    }
    return list;
}

/**
 * Entries from the app's JSON format, or null if it isn't one.
 * @param {string} text
 * @param {() => string} makeId
 */
export function entriesFromJson(text, makeId) {
    const data = JSON.parse(text);
    if ([1, 2, 3].includes(data?.v) && Array.isArray(data.entries)) {
        return normalizeEntries(data.entries, makeId);
    }
    return null;
}

/** @param {Entry[]} entries */
export function entriesToJson(entries) {
    return JSON.stringify({ v: 3, entries }, null, 2);
}

// ---- iCalendar ----

/** @param {string} s */
function icsEscape(s) {
    return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** @param {string} s */
function icsUnescape(s) {
    return s.replace(/\\([\\;,nN])/g, (_, c) => (c === "n" || c === "N" ? "\n" : c));
}

/** Lines may be at most 75 bytes; longer ones continue on the next line after a space. @param {string} line */
function icsFold(line) {
    const enc = new TextEncoder();
    const parts = [];
    let current = "";
    let bytes = 0;
    for (const ch of line) {
        const n = enc.encode(ch).length;
        if (bytes + n > (parts.length ? 74 : 75)) {
            parts.push(current);
            current = "";
            bytes = 0;
        }
        current += ch;
        bytes += n;
    }
    parts.push(current);
    return parts.join("\r\n ");
}

/** "2026-12-04" -> "20261204" @param {string} date */
function icsDate(date) {
    return date.replace(/-/g, "");
}

/** Entries as all-day events. @param {Entry[]} entries */
export function entriesToIcs(entries) {
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//calendar//entries//EN", "CALSCALE:GREGORIAN"];
    for (const e of entries) {
        const [y, m, d] = e.date.split("-").map(Number);
        const next = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
        lines.push(
            "BEGIN:VEVENT",
            `UID:${e.id}`,
            `DTSTAMP:${stamp}`,
            `DTSTART;VALUE=DATE:${icsDate(e.date)}`,
            `DTEND;VALUE=DATE:${icsDate(next)}`,
            `SUMMARY:${icsEscape(e.title)}`,
        );
        if (e.description) {
            lines.push(`DESCRIPTION:${icsEscape(e.description)}`);
        }
        if (e.repeat) {
            lines.push(`RRULE:FREQ=${e.repeat.toUpperCase()}`);
        }
        lines.push("END:VEVENT");
    }
    lines.push("END:VCALENDAR");
    return lines.map(icsFold).join("\r\n") + "\r\n";
}

/**
 * Events from an .ics file as entries: start date, summary, description, and plain
 * monthly or yearly repeats. Times and end dates are ignored; other repeats come in once.
 * @param {string} text
 * @param {() => string} makeId
 */
export function entriesFromIcs(text, makeId) {
    const lines = text.replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
    /** @type {any[]} */
    const raw = [];
    /** @type {Record<string, string> | null} */
    let ev = null;
    for (const line of lines) {
        if (line === "BEGIN:VEVENT") {
            ev = {};
        } else if (line === "END:VEVENT") {
            if (ev) {
                raw.push({ id: ev.UID, date: ev.DTSTART, title: ev.SUMMARY ?? "", description: ev.DESCRIPTION ?? "", repeat: ev.RRULE });
            }
            ev = null;
        } else if (ev) {
            const colon = line.indexOf(":");
            if (colon < 0) {
                continue;
            }
            const name = line.slice(0, colon).split(";")[0].toUpperCase();
            const value = line.slice(colon + 1);
            if (name === "DTSTART") {
                ev.DTSTART = icsStartDate(value);
            } else if (name === "UID") {
                ev.UID = value;
            } else if (name === "RRULE") {
                ev.RRULE = icsRepeat(value);
            } else if (name === "SUMMARY" || name === "DESCRIPTION") {
                ev[name] = icsUnescape(value);
            }
        }
    }
    return normalizeEntries(raw, makeId);
}

/**
 * "FREQ=YEARLY" -> "yearly". Only every month or every year, on the start date, forever;
 * anything else (an end, intervals, weekdays) -> "".
 * @param {string} v
 */
function icsRepeat(v) {
    /** @type {Record<string, string>} */
    const rule = {};
    for (const part of v.split(";")) {
        const [k, val = ""] = part.split("=");
        rule[k.toUpperCase()] = val.toUpperCase();
    }
    const plain = Object.keys(rule).every((k) => ["FREQ", "INTERVAL", "BYMONTH", "BYMONTHDAY", "WKST"].includes(k));
    if (!plain || (rule.INTERVAL && rule.INTERVAL !== "1")) {
        return "";
    }
    return rule.FREQ === "MONTHLY" ? "monthly" : rule.FREQ === "YEARLY" ? "yearly" : "";
}

/** "20261204", "20261204T150000" or "20261204T150000Z" -> local "YYYY-MM-DD" @param {string} v */
function icsStartDate(v) {
    const m = v.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?/);
    if (!m) {
        return "";
    }
    if (m[7]) {
        // UTC time: the local date can differ
        const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]));
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    }
    return `${m[1]}-${m[2]}-${m[3]}`;
}
