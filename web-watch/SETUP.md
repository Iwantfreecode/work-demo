# Web → Google Sheets + LINE alerts

Demo: `index.html` (runs `Watch.gs` in the browser with sample data). Script: `Watch.gs`.

## Set up
1. New Google Sheet → Extensions → Apps Script → paste `Watch.gs`.
2. Change `SITES` (up to 3) and `PATTERNS` to fit the client's sites. The patterns here only fit the two sample pages.
   Sites with different layouts need their own `PATTERNS` (move them into each `SITES` entry).
3. Project Settings → Script properties:
   - `LINE_TOKEN`: channel access token of a LINE OA (Messaging API)
   - `LINE_TO`: who gets the alert. Your own ID is in LINE Developers → the channel → Basic settings → "Your user ID" (add the OA as a friend first).
4. Run `setup` once and allow access. It fills the Sheet and checks every day at 07:00, with a summary on Monday at 08:00 (Bangkok time).

## Before taking a job
- Public pages only. No logins, no personal data, nothing the site's terms forbid.
- Pages that build their list with JavaScript cannot be read this way. Check the page source for the price first.
- Push messages count against the LINE OA free monthly quota. No change means no message.
- For a one-off job (package 1): run it once, then File → Download → Excel or CSV.

## Test
`node web-watch/tests/watch.test.js`
