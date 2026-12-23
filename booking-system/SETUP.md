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

## Set up a shop (about 25 minutes)
Use the **shop's own** Google account and LINE Official Account, never yours: Google's daily limits belong to the account.

1. **Settings.** Copy the nearest file from `shops/` into the client's private repo and change it: services with minutes and prices, staff,
   days off, opening hours, rooms, `lineId`, colours. `salon.js` explains every field.
   **This repo is public: never put a client's file here.**
2. **Build.** `node booking-system/build.js <settings.js> <client folder>`. It lists mistakes and stops until they are fixed.
3. **LINE.** At manager.line.biz: Settings → Messaging API → Enable. At developers.line.biz: open the channel → Messaging API tab → issue a
   **Channel access token**.
4. **Google Sheet.** New Sheet, File → Settings → time zone **Bangkok**. Extensions → Apps Script: delete what is there, paste all of `system/Code.gs`, save.
   Project Settings → Script properties: add `LINE_TOKEN`.
5. Run `setupCodes` (function menu → Run, allow the permissions). It makes two long random codes and shows them in the log. Don't replace them with short ones.
6. **Deploy → New deployment → Web app.** Execute as **Me**, access **Anyone**. Copy the URL.
7. LINE Developers → Webhook URL: `<URL>?key=<WEBHOOK_KEY>`, turn on **Use webhook**. ("Verify" may show an error because Google answers with a redirect.)
   The owner adds the OA as a friend and sends `register <REGISTER_CODE>` the same day.
8. Run `setupTimers`. **Don't skip it**: it sends the evening list and reminders, and removes old customer data.
9. Run `testSetup`. The log says "All good ✓" or what to fix, and a test message arrives in LINE.
10. Build again with the URL: `node booking-system/build.js <settings.js> <client folder> --url=<URL>`. Put `site/booking/` on the client's site.
    A price list can link to a service: `booking/?service=perm`.
11. **Real test, before the client sees it:** book from a phone, confirm in LINE, tap "Tell me on LINE", change the time, cancel. Then two phones, same person, same time.

After any change: build, paste `Code.gs`, **Deploy → Manage deployments → Edit → New version**, and upload `site/booking/`. Both sides, or prices differ.

### "Are you a person" check (recommended, free)
Cloudflare Turnstile → Add widget → the site's address. **First** build with `--turnstile=<site key>` and upload the page. **Then** add the secret as
Script property `TURNSTILE_SECRET`. The other way round refuses every booking.

## For the shop: LINE
New bookings arrive as a card. Buttons: **Confirm / Decline** → on the day **Arrived / No-show** → **Done**. Deposits have their own button.

| Type | What happens |
|---|---|
| `คิว`, `คิว พรุ่งนี้`, `คิว 25/12` (queue) | That day's list, with buttons |
| `รอ` (waiting) | Everything that needs an answer |
| `ย้าย 12 26/12 15:00` (move), add a name for another person | Moves and confirms it |
| `หยุด ฝน 25/12`, `หยุด ฝน 25/12-27/12` | Staff day off |
| `กัน ต้น วันนี้ 14:00-15:00` | Blocks time: walk-ins, phone bookings, a late lunch |
| `ปิด 31/12` | Closes the shop that day |
| `วันหยุด` | Shows days off, with a Remove button |
| `สรุป` (summary) | Today so far |
| `ปฏิเสธทั้งหมด 14` | Declines all 14 waiting ones, after fake bookings |

Days off can also be typed in the `DaysOff` sheet. Column G answers ✓ or ❌. **Walk-ins and phone bookings must be blocked**, or that time stays open online.
In `Bookings`, change things through LINE. The grey columns belong to the script. Only the Status column can be typed by hand.

## Good to know
- **A booking keeps its time from the moment it is sent.** If nobody answers in `holdHours` (24), others can take it. A late Confirm is then refused, never double booked.
- **"Anyone"** goes to the person with the fewest bookings that day.
- **The customer** gets a private link to see, move or cancel, until `changeBefore` minutes before. Moving = a new request that replaces the old one.
- **LINE to the customer** works only if they tap "Tell me on LINE" (needs `lineId`). Otherwise the page shows the answer, and the shop can call: the card has a phone link.
- **Deposits are not taken online.** The shop sends its PromptPay number and taps "Deposit received".
- **LINE messages.** Counted: new booking 1 and customer cancel 1 (per owner), evening list 1 a day, and for a connected customer confirm 1 + reminder 1.
  Taps and commands use replies, which don't count. LINE's free plan has 300 a month (check LINE OA Manager), so roughly 90 bookings a month with one owner
  when every customer connects LINE.
- **LINE replies from 1 Feb 2027:** the account must be registered through a LINE partner to keep using them. See `order-system/SETUP.md`.
- Closing after midnight is not supported ('24:00' is the latest). One booking = one service.

## Fake bookings
Anyone can find the script's address. `limits` in the settings:
- `alerts10min`, `alertsDay`: above this, bookings are saved but the owner gets one warning an hour instead of a card each.
- `bookings10min`, `bookingsDay`: above this, the page says "contact the shop" and the owner is told once.
- `openPerPhone`: open bookings for one phone number.

Fake bookings do hold times until they are declined, so turn on the Turnstile check for a real shop. Owner codes: same rules as the order system (works once,
deleted if unused, 20 wrong tries deletes it, other owners are told). Tell owners never to open links inside a booking.

## Customer data (PDPA)
The page says what is kept, why, and for how long. `keepDays` (90) after the visit the script removes name, phone, note, LINE id and link key from the sheet.
**This can't be undone.** Cards already sent stay in the LINE chat. The page asks customers not to write health details. This is a practical minimum, not legal advice.

## Tests
- `node booking-system/tests/booking.test.js`: rules, clashes, LINE commands, days off, floods, data removal. No install.
- `node booking-system/tests/page.test.js [folder for pictures]`: the page in a browser against the real script code. Needs Playwright. `BROWSER=webkit` uses Safari's engine.

**Not tested yet, needs real accounts:** Google Apps Script itself (speed, permissions, the onEdit check in `DaysOff`), LINE accepting and showing the cards,
the "Tell me on LINE" link, timers, Turnstile, a real iPhone.
