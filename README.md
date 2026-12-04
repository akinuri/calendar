# Calendar

A simple calendar with day, week, month and year views. Plain HTML, CSS and JS, no build step.

- Entries with a title and a description, several per day, optionally repeating every month or year
- Schedule: the period shown as a list of its entries
- Year view by month or by season (northern or southern hemisphere)
- Import and export as JSON or iCalendar (.ics)
- Light and dark mode, English and Turkish

Entries are saved in the browser. Export them now and then to keep a copy.

## Run

Serve the folder with any static server, e.g.:

```sh
npx serve .
```

## Keys

| Key | Action |
|---|---|
| `D` `W` `M` `Y` | Day, week, month, year view |
| `A` | Schedule on / off |
| `←` `→` | Previous / next |
| `T` | Today |
| `Esc` | Close, or back to the view you clicked in from |
| Right-click a day | New entry on that day |
| Click a day in the year | Its entries; click again to open the day |

## Screenshot

![Year view](screenshot.png)
