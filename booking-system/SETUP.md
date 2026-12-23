# Booking system: salon, massage, nails

Booking page → Google Sheet → LINE card with Confirm / Decline → the customer's page (and LINE) shows the answer.
The page only suggests times. The script checks every booking again, one at a time, so two people can't get the same person or room.

**Try it:** open `booking-system/` (demo, sends nothing). `?shop=massage` and `?shop=nails` show the other shops.

| File | What it is |
|---|---|
| `shops/salon.js`, `massage.js`, `nails.js` | The settings. Copy one for a client. This is the only file that changes per shop |
| `logic.js` | The rules and the LINE card. The page and the script run the same file |
| `server.gs`, `common.gs` | The script's part. Don't paste these by themselves |
| `build.js` | Makes the one `Code.gs` to paste, and the client's booking page |

## Set up a shop (about 30 minutes)
Use the **shop's own** Google account and LINE Official Account, never yours: Google's daily limits belong to the account.

1. **Settings.** Copy the nearest file from `shops/` into the client's private repo and change it: services with minutes and prices, staff,
   days off, opening hours, rooms, `lineId`, colours. `salon.js` explains every field.
   **This repo is public: never put a client's file here.**
2. **Build.** `node booking-system/build.js <settings.js> <client folder>`. It lists mistakes and stops until they are fixed.
3. **LINE.** At manager.line.biz: Settings → Messaging API → Enable. At developers.line.biz: open the channel → Messaging API tab → issue a
   **Channel access token**.
4. **Google Sheet.** New Sheet, File → Settings → time zone **Bangkok**. Extensions → Apps Script: delete what is there, paste all of `system/Code.gs`, save.
   Project Settings → Script properties: add `LINE_TOKEN`.
5. Run `setupCodes` (function menu → Run, allow the permissions; one is sending email, used only when LINE doesn't deliver). It makes two long random codes and shows them in the log. Don't replace them with short ones.
6. **Deploy → New deployment → Web app.** Execute as **Me**, access **Anyone**. Copy the URL.
7. LINE Developers → Webhook URL: `<URL>?key=<WEBHOOK_KEY>`, turn on **Use webhook**. ("Verify" may show an error because Google answers with a redirect.)
   The owner adds the OA as a friend and sends `register <REGISTER_CODE>` the same day.
8. Run `setupTimers`. **Don't skip it**: it sends the evening list and reminders, and removes old customer data.
9. Run `testSetup`. The log says what to fix (TURNSTILE_SECRET is still missing until step 11), and a test message arrives in LINE.
10. Build again with the URL: `node booking-system/build.js <settings.js> <client folder> --url=<URL>`. Put `site/booking/` on the client's site.
    A price list can link to a service: `booking/?service=perm`.
11. **"Are you a person" check: required for a real shop** (free). Cloudflare Turnstile → Add widget → the site's address. **First** build again with
    `--url=<URL> --turnstile=<site key>` and upload the page. **Then** add the secret as Script property `TURNSTILE_SECRET` (the other way round refuses
    every booking). Without it a program can keep online booking paused, and hold some times, for as long as it likes. Run `testSetup` again: "All good ✓".
12. **Real test, before the client sees it:** book from a phone, confirm in LINE, tap "Tell me on LINE", change the time, cancel. Then two phones, same person, same time.

After any change: build, paste `Code.gs`, **Deploy → Manage deployments → Edit → New version**, and upload `site/booking/`. Both sides, or prices differ.

## For the shop: LINE
New bookings arrive as a card. Buttons: **Confirm / Decline** → on the day **Arrived / No-show** → **Done**. Deposits have their own button.

| Type | What happens |
|---|---|
| `คิว`, `คิว พรุ่งนี้`, `คิว 25/12` (queue) | That day's list, with buttons |
| `รอ`, `รอ 2` (waiting) | Everything that needs an answer, 12 on a page |
| `ย้าย 12 26/12 15:00` (move), add a name for another person | Moves and confirms it |
| `หยุด ฝน 25/12`, `หยุด ฝน 25/12-27/12` | Staff day off |
| `กัน ต้น วันนี้ 14:00-15:00` (no date = today) | Blocks time: walk-ins, phone bookings, a late lunch |
| `ปิด 31/12` | Closes the shop that day |
| `วันหยุด` | Shows days off, with a Remove button |
| `สรุป` (summary) | Today so far |
| `ปฏิเสธทั้งหมด 14` | Declines all 14 waiting ones, after fake bookings. **Confirm the real ones first** |
| `เปิดจอง` (open booking) | Opens online booking again after a pause |

Days off can also be typed in the `DaysOff` sheet. Column G answers ✓ or ❌. **Walk-ins and phone bookings must be blocked**, or that time stays open online.
In `Bookings`, change things through LINE. The grey columns belong to the script. Only the Status column can be changed by hand: pick from its
list. A word the script can't read keeps the time, tells the customer to ask the shop (never "confirmed"), and is reported in the summary.

## Good to know
- **A booking keeps its time from the moment it is sent.** If nobody answers in `holdHours` (24), others can take it. A late Confirm is then refused, never double booked.
- **"Anyone"** goes to the person with the fewest bookings that day.
- **The customer** gets a private link to see, move or cancel, until `changeBefore` minutes before. Moving = a new request that replaces the old one.
- **LINE to the customer** works only if they tap "Tell me on LINE" (needs `lineId`). Otherwise the page shows the answer, and the shop can call: the card has a phone link.
- **Deposits are not taken online.** The shop sends its PromptPay number and taps "Deposit received". The amount paid stays with the booking when the
  customer moves to a service with another deposit: the card shows what was paid and what is still owed. Paying back is up to the shop.
- **LINE messages.** Counted: new booking 1 and customer cancel 1 (per owner), evening list 1 a day, and for a connected customer confirm 1 + reminder 1.
  Taps and commands use replies, which don't count. LINE's free plan has 300 a month (check LINE OA Manager), so roughly 90 bookings a month with one owner
  when every customer connects LINE.
- **When LINE delivers nothing** (the month's messages are used up), the script emails the shop's own Google account: at most 8 a day and one per 30 minutes,
  without customer names or phones. Turn on Gmail notifications there. Typing `รอ` in LINE still works.
- **LINE replies from 1 Feb 2027:** the account must be registered through a LINE partner to keep using them. See `order-system/SETUP.md`.
- Closing after midnight is not supported ('24:00' is the latest). One booking = one service.

## Fake bookings
Anyone can find the script's address. `limits` in the settings:
- `alerts10min`, `alertsDay`: above this, bookings are saved but the owner gets one warning an hour instead of a card each.
- `waiting`: most unanswered bookings that may hold a time at once. Above it, online booking pauses until the shop answers some. Raise it for a shop that
  answers only once a day and gets more bookings than this.
- `bookings10min`, `bookingsDay`: above this, the page says "contact the shop" for some minutes, or until midnight.
- `openPerPhone`: open bookings for one phone number.

The owner is told once a day about each kind of pause, and can type `เปิดจอง` after cleaning up. Fake bookings do hold times until they are declined, so the
Turnstile check (step 11) must be on for a real shop. A clean-up sends each customer one LINE message at most, and 10 in all. Owner codes: same rules as the order system (works once,
deleted if unused, 20 wrong tries deletes it, other owners are told). Tell owners never to open links inside a booking.

## Customer data (PDPA)
The page says what is kept, why, and for how long. `keepDays` (90) after the visit the script removes name, phone, note, LINE id and link key from the sheet.
**This can't be undone.** Cards already sent stay in the LINE chat. If the signal drops while sending, the request stays on the
customer's own phone until the next visit to the page within a day. The page asks customers not to write health details. This is a practical minimum, not legal advice.

## Tests
- `node booking-system/tests/booking.test.js`: rules, clashes, LINE commands, days off, floods, data removal. No install.
- `node booking-system/tests/page.test.js [folder for pictures]`: the page in a browser against the real script code. Needs Playwright. `BROWSER=webkit` uses Safari's engine.

**Not tested yet, needs real accounts:** Google Apps Script itself (speed, permissions, the onEdit check in `DaysOff`), LINE accepting and showing the cards,
the "Tell me on LINE" link, timers, Turnstile, the backup email, the Status dropdown, a real iPhone.
