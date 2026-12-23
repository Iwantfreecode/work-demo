# Pre-order system: bakery, lunch box

Order page with a calendar → Google Sheet → LINE card with Confirm / Decline → the customer's page (and LINE) shows the answer.
The page only suggests days. The script checks every order again, one at a time, so the last cake or box of a day is never sold twice.

**Try it:** open `preorder-system/` (demo, sends nothing). `?shop=lunch` shows the lunch box shop.

| | Bakery | Lunch box |
|---|---|---|
| Days of notice | per item (cookies 2, custom cake 5) | next day if ordered before the cut-off, more days for big orders |
| Most per day | cakes and boxes counted apart, custom cakes also by themselves | boxes per day. Drinks don't count |
| Asked for each piece | flavour, text on the cake, design | nothing |
| Pickup | every 30 minutes | fixed rounds, such as 11:00 and 12:00 |
| For the kitchen | cook list with the text for every cake | cook list with the number of each box |

| File | What it is |
|---|---|
| `shops/bakery.js`, `lunch.js` | The settings. Copy one for a client. This is the only file that changes per shop |
| `logic.js` | The rules, the LINE card and the cook list. The page and the script run the same file |
| `server.gs`, `common.gs` | The script's part. Don't paste these by themselves |
| `build.js` | Makes the one `Code.gs` to paste, and the client's order page |

Cafés with same-day pickup use `order-system/`, which this folder doesn't touch.

## Set up a shop (about 30 minutes)
Use the **shop's own** Google account and LINE Official Account, never yours: Google's daily limits belong to the account.
With `client-kit/`, steps 1, 2 and 10 are its `build` command: fill in `preorder` in client.json.

1. **Settings.** Copy the nearest file from `shops/` into the client's private repo and change it: menu, days of notice, limits, hours, `lineId`,
   colours. `bakery.js` explains every field. **This repo is public: never put a client's file here.**
2. **Build.** `node preorder-system/build.js <settings.js> <client folder>`. It lists mistakes and stops until they are fixed.
3. **LINE.** At manager.line.biz: Settings → Messaging API → Enable. At developers.line.biz: open the channel → Messaging API tab → issue a
   **Channel access token**.
4. **Google Sheet.** New Sheet, File → Settings → time zone **Bangkok**. Extensions → Apps Script: delete what is there, paste all of `system/Code.gs`, save.
   Project Settings → Script properties: add `LINE_TOKEN`.
5. Run `setupCodes` (function menu → Run, allow the permissions; one is sending email, used only when LINE doesn't deliver). It makes two long random codes and shows them in the log. Don't replace them with short ones.
6. **Deploy → New deployment → Web app.** Execute as **Me**, access **Anyone**. Copy the URL.
7. LINE Developers → Webhook URL: `<URL>?key=<WEBHOOK_KEY>`, turn on **Use webhook**. ("Verify" may show an error because Google answers with a redirect.)
   The owner adds the OA as a friend and sends `register <REGISTER_CODE>` the same day.
8. Run `setupTimers`. **Don't skip it**: it sends the evening cook list and reminders, and removes old customer data.
9. Run `testSetup`. The log says what to fix (TURNSTILE_SECRET is still missing until step 11), and a test message arrives in LINE.
10. Build again with the URL: `node preorder-system/build.js <settings.js> <client folder> --url=<URL>`. Put `site/order/` on the client's site.
    A menu can link to one item: `order/?item=choc2`.
11. **"Are you a person" check: required for a real shop** (free). Cloudflare Turnstile → Add widget → the site's address. **First** build again with
    `--url=<URL> --turnstile=<site key>` and upload the page. **Then** add the secret as Script property `TURNSTILE_SECRET` (the other way round refuses
    every order). Without it a program can fill the days with fake orders. Run `testSetup` again: "All good ✓".
12. **Real test, before the client sees it:** order from a phone, confirm in LINE, tap "Tell me on LINE", ask for the cook list (`ทำ`), cancel. Then set a
    limit of 1 and order the last one from two phones at the same moment: only one may get it. Put the limit back.

After any change: build, paste `Code.gs`, **Deploy → Manage deployments → Edit → New version**, and upload `site/order/`. Both sides, or prices differ.

## For the shop: LINE
New orders arrive as a card. Buttons: **Confirm / Decline** → **Deposit or transfer received** → **Ready** → **Handed over**, or **No-show**.

| Type | What happens |
|---|---|
| `ทำ`, `ทำ พรุ่งนี้`, `ทำ 25/12` (cook) | The cook list: how many of each, cake texts, notes, who gets what at which time |
| `ออเดอร์`, `ออเดอร์ 25/12` (orders) | That day's orders, with buttons |
| `ออเดอร์ 12` | One order |
| `รอ`, `รอ 2` (waiting) | Everything that needs an answer |
| `ค้างจ่าย` (owed) | Orders with money still to come |
| `กัน 25/12 เค้ก 2` (hold) | Takes 2 cakes off the page for a phone order. The number replaces the one before, 0 = none |
| `ย้าย 12 26/12`, `ย้าย 12 26/12 15:00` (move) | Moves and confirms it |
| `ยืนยัน 12 เกิน` (over) | Confirms although the day is full or closed |
| `ปิด 31/12`, `ปิด 31/12-2/1`, `เปิด 31/12` | Closes or opens days. Orders already there are listed, not cancelled |
| `วันปิด` | Shows closed days and held places |
| `สรุป` (summary) | Today so far |
| `ปฏิเสธทั้งหมด 14` | Declines all 14 waiting ones, after fake orders. **Confirm the real ones first** |
| `เปิดรับออเดอร์` (reopen) | Opens the order page again after a pause |

**Orders by phone or chat must be held with `กัน`**, or the page sells those places again.
In `Orders`, change things through LINE. The grey columns belong to the script. Only the Status column can be changed by hand: pick from its list.

## Good to know
- **An order keeps its place from the moment it is sent.** If nobody answers in `holdHours` (24), others can take it. A late Confirm is then refused if the
  day is full, never oversold.
- **Notice and cut-off.** `count: 'open'` counts only days the shop is open; `'days'` counts every day. An order after the cut-off counts as sent the next day, also when the
  shop is closed then. Lunch box shop, closed at weekends: Monday can be ordered until Sunday 15:00, and Sunday after 15:00 is for Tuesday. So Friday's list for
  Monday says "not final" and until when orders can come in. Sunday's message has the final one.
- **The customer** gets a private link to see the order, and to cancel it until `cancelBefore`, never after the cut-off of the day before. Another day = ask the shop (`ย้าย`).
- **Money is not taken online.** The shop sends its PromptPay number and taps the button when the money is there. A deposit is rounded up to 10 baht. The card
  shows what was paid and what is still owed. Paying back is up to the shop.
- **Pictures of a cake** go in the LINE chat with the order number. The page has a text field only.
- **LINE to the customer** works only if they tap "Tell me on LINE" (needs `lineId`). Otherwise the page shows the answer, and the shop can call: the card has a phone link.
- **LINE messages.** Counted: new order 1 and customer cancel 1 (per owner), evening list 1 a day, and for a connected customer each answer and the reminder.
  Taps and commands use replies, which don't count. LINE's free plan has 300 a month (check LINE OA Manager). A lunch shop with 20 orders a day needs a paid LINE plan.
- **When LINE delivers nothing** (the month's messages are used up), the script emails the shop's own Google account: at most 8 a day and one per 30 minutes,
  without customer names or phones. Turn on Gmail notifications there. Typing `รอ` in LINE still works.
- **LINE replies from 1 Feb 2027:** the account must be registered through a LINE partner to keep using them. See `order-system/SETUP.md`.
- Not in here: same-day orders, the tablet board, a customer chatbot, delivery areas with their own fee.

- **Notes (allergies)** are at the top of the cook list with the order number, and ⚠️ marks those orders in every list.
- **Big orders** (`big`) count together per phone number and day, so 9 + 9 boxes need the same notice as 18.

## Fake orders
Anyone can find the script's address. `limits` in the settings:
- `alerts10min`, `alertsDay`: above this, orders are saved but the owner gets one warning an hour instead of a card each.
- `waiting`: most unanswered orders that may hold a place at once. Above it, the page pauses until the shop answers some.
- `orders10min`, `ordersDay`: above this, the page says "contact the shop" for some minutes, or until midnight.
- `openPerPhone`: open orders for one phone number.

**Known limit:** a few large fake orders can fill one day until the shop declines them or `holdHours` pass. Keep `perOrder` well under `perDay`, answer
large orders first, and keep the Turnstile check on. Owner codes work once, are deleted if unused, and 20 wrong tries delete them.
Tell owners never to open links inside an order.

## Customer data (PDPA)
The page says what is kept, why, and for how long. `keepDays` (90) after the pickup day the script removes name, phone, note, cake text, delivery place, LINE id
and link key from the sheet. **This can't be undone.** Cards already sent stay in the LINE chat. If the signal drops while sending, the order stays on the
customer's own phone until the next visit to the page within a day. This is a practical minimum, not legal advice.

## Tests
- `node preorder-system/tests/preorder.test.js`: rules, limits, LINE commands, cook list, floods, attacks, data removal. No install.
- `node preorder-system/tests/page.test.js [folder for pictures]`: the page in a browser against the real script code, with lost signal. Needs Playwright. `BROWSER=webkit` uses Safari's engine.

**Not tested yet, needs real accounts:** Google Apps Script itself (speed, permissions), LINE accepting and showing the cards, the "Tell me on LINE" link,
timers, Turnstile, the backup email, the Status dropdown, a real iPhone. **Take no paid Advanced order from these shops before step 12 has passed once.**
