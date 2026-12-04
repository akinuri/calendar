/** @typedef {"en" | "tr"} Lang */

export const LANGS = /** @type {Lang[]} */ (["en", "tr"]);

export const STRINGS = {
    en: {
        title: "Calendar",
        today: "Today",
        prev: "Previous",
        next: "Next",
        view: "View",
        day: "Day",
        week: "Week",
        month: "Month",
        year: "Year",
        schedule: "Schedule",
        noEntries: "No entries",
        seasons: "Seasons",
        hemisphere: "Hemisphere",
        north: "North",
        south: "South",
        winter: "Winter",
        spring: "Spring",
        summer: "Summer",
        autumn: "Autumn",
        lightMode: "Light mode",
        darkMode: "Dark mode",
        language: "Language",
        entryTitle: "Title",
        description: "Description",
        save: "Save",
        cancel: "Cancel",
        remove: "Remove",
        removeConfirm: "Remove “{title}”?",
        untitled: "Untitled",
        newEntry: "New entry",
        editEntry: "Edit entry",
        date: "Date",
        repeat: "Repeat",
        repeatNever: "Never",
        repeatMonthly: "Monthly",
        repeatYearly: "Yearly",
        importExport: "Import / export",
        import: "Import…",
        exportJson: "Export as JSON",
        exportIcs: "Export as iCalendar (.ics)",
        imported: "Imported {n} entries",
        importNothing: "Nothing new to import",
        importFailed: "Couldn't read that file",
        tipNewEntry: "Or right-click a day",
        tipToday: "Go to today. Key: T",
        tipSchedule: "List the entries of the period shown. Key: A",
        tipSeasons: "Group the months by season",
        tipHemisphere: "Seasons are the other way round in the south",
    },
    tr: {
        title: "Takvim",
        today: "Bugün",
        prev: "Önceki",
        next: "Sonraki",
        view: "Görünüm",
        day: "Gün",
        week: "Hafta",
        month: "Ay",
        year: "Yıl",
        schedule: "Ajanda",
        noEntries: "Kayıt yok",
        seasons: "Mevsimler",
        hemisphere: "Yarımküre",
        north: "Kuzey",
        south: "Güney",
        winter: "Kış",
        spring: "İlkbahar",
        summer: "Yaz",
        autumn: "Sonbahar",
        lightMode: "Açık mod",
        darkMode: "Koyu mod",
        language: "Dil",
        entryTitle: "Başlık",
        description: "Açıklama",
        save: "Kaydet",
        cancel: "İptal",
        remove: "Kaldır",
        removeConfirm: "“{title}” kaldırılsın mı?",
        untitled: "Başlıksız",
        newEntry: "Yeni kayıt",
        editEntry: "Kaydı düzenle",
        date: "Tarih",
        repeat: "Tekrar",
        repeatNever: "Yok",
        repeatMonthly: "Her ay",
        repeatYearly: "Her yıl",
        importExport: "İçe / dışa aktar",
        import: "İçe aktar…",
        exportJson: "JSON olarak dışa aktar",
        exportIcs: "iCalendar (.ics) olarak dışa aktar",
        imported: "{n} kayıt içe aktarıldı",
        importNothing: "İçe aktarılacak yeni kayıt yok",
        importFailed: "Dosya okunamadı",
        tipNewEntry: "Ya da bir güne sağ tıkla",
        tipToday: "Bugüne git. Tuş: T",
        tipSchedule: "Gösterilen dönemin kayıtlarını listele. Tuş: A",
        tipSeasons: "Ayları mevsimlere göre grupla",
        tipHemisphere: "Güney yarımkürede mevsimler tersine döner",
    },
};

/** @typedef {keyof typeof STRINGS.en} StringKey */

/** The browser's most preferred language we support, English if none. @returns {Lang} */
export function detectLang() {
    for (const l of navigator.languages) {
        const code = l.slice(0, 2).toLowerCase();
        if (LANGS.includes(/** @type {Lang} */ (code))) {
            return /** @type {Lang} */ (code);
        }
    }
    return "en";
}

/**
 * Locale for dates: the browser's own regional variant of the language if it has one
 * (en-US vs en-GB), otherwise a default. A bare "en" would mean US conventions.
 * @param {Lang} lang
 */
export function localeFor(lang) {
    return navigator.languages.find((l) => l.toLowerCase().startsWith(`${lang}-`)) ?? (lang === "tr" ? "tr-TR" : "en-GB");
}
