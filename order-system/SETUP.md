# Order system setup (about 20 minutes, on a laptop)

Website order form → Google Sheet → LINE message to the shop.

You need: the **shop's own** Google account, a LINE account.

**One Google account per shop.** Make the Sheet and deploy the script while logged in as the shop, never as you. Google's
daily limits belong to the account, so if several shops share one, a flood of orders at one shop stops all of them.

---

## Part 1: LINE (10 min)

1. Go to **manager.line.biz** and log in with LINE. Create an Official Account (free plan).
2. In that account: **Settings → Messaging API → Enable Messaging API**. Create a provider when it asks (any name, e.g. your name).
3. Go to **developers.line.biz/console**, open the channel that was just made, tab **Messaging API**.
4. Scroll to **Channel access token** → **Issue**. Copy it somewhere safe. This is `LINE_TOKEN`.
5. Leave this tab open. You come back for the webhook in Part 3.

## Part 2: Google Sheet + script (5 min)

1. Make a new Google Sheet. Name it e.g. `Orders - เหมือนเดิม`.
2. **Extensions → Apps Script**. Delete what's there, paste all of `Code.gs`, press Save.
3. **Project Settings** (gear icon) → **Script properties** → add 1:

   | Property | Value |
   |---|---|
   | `LINE_TOKEN` | the token from Part 1 |

4. In the function menu pick `setupCodes`, press **Run**, and allow the permissions Google asks for. It makes two long random
   codes, saves them as `WEBHOOK_KEY` and `REGISTER_CODE`, and shows both in the log. Copy them from there.
   Don't replace them with short ones: a 4-digit code can be guessed, and whoever guesses it sees every customer's phone number.
5. **Deploy → New deployment** → type **Web app**
   - Execute as: **Me**
   - Who has access: **Anyone**
   - Press Deploy, allow the permissions Google asks for, and copy the **Web app URL**.

## Part 3: Connect them (5 min)

1. Back in LINE Developers → Messaging API tab → **Webhook URL**:
   `<your Web app URL>?key=<your WEBHOOK_KEY>`
   Turn on **Use webhook**.
   (The **Verify** button may show an error because Apps Script answers with a redirect. That's a known quirk; test by sending a message instead.)
2. Add your Official Account as a friend in LINE (QR code on manager.line.biz).
3. In the chat, send: `ลงทะเบียน <code>` or `register <code>` (the REGISTER_CODE from the log). Do it the same day: an unused code is deleted after a day or two. It should reply "ลงทะเบียนแล้ว ✓ / Registered ✓".
4. In Apps Script, pick `testLineMessage` in the function menu and press **Run**. You should get "ทดสอบ ✓" in LINE.
5. Pick `testEmail` and press **Run** once, and allow sending email. You should get a test email. If LINE's messages for the month run out,
   new orders reach the owner this way (at most 20 a day). It goes to the Google account that owns the script. For another address, add
   a Script property `ALERT_EMAIL`.
6. Pick `setupDailySummary` and press **Run** once. Now you get a summary at 21:00 every day. **Don't skip this one:** the same timer removes old customer names and phone numbers and deletes unused owner codes. The summary also shows how many of LINE's free monthly messages are used.
7. Pick `setupStartAlerts` and press **Run** once. This turns on the second alert for "order for later" (see below). It needs no extra permission.

## Part 4: Turn on the order page

In `index.html`, set:
```js
const SCRIPT_URL = "<your Web app URL>";
```
Push to GitHub. Place a test order. You should see a new row in the sheet and a LINE message.

## Part 5 (recommended): "are you a person" check (5 min, free)
Cloudflare Turnstile stops programs that send fake orders. Most customers only see a small box that ticks itself.
It is off until you do these steps, **in this order**:

1. Make a free account at **dash.cloudflare.com** → **Turnstile** → **Add widget**. Hostname = the website address of the order page
   (e.g. `iwantfreecode.github.io`), mode **Managed**.
2. Copy the **site key** into `TURNSTILE_SITE_KEY` in `index.html` and push. Open the page and check that the box shows.
3. Copy the **secret key** into a Script property called `TURNSTILE_SECRET`. Never put it in the web page. It starts within 5 minutes.
4. Place a test order.

If the secret is set but the page has no site key, **every order is refused**. To turn the check off: delete `TURNSTILE_SECRET`, wait 5 minutes,
then empty `TURNSTILE_SITE_KEY`. If Cloudflare is down or the secret is wrong, orders still go through (see the Apps Script log).

---

## Buttons in LINE (owner only)
Every new order arrives as a card with a big button for the next step:
**รับ / Accept** → **พร้อมรับ / Ready** → **รับแล้ว / Picked up**, plus a quiet **ยกเลิก / Cancel**.
- An order only moves forward. Tapping an old button again says "Can't do that now" and changes nothing.
- **Picked up** marks the order paid (everyone pays at the shop for now). Daily sales count only picked-up orders.
- If LINE ever refuses the card, the shop gets the same order as plain text with the typed command to reply.
- The sheet has a **Payment** column and a **Pickup sort key** column (used to sort the board). Old sheets get both headers added automatically.

## Order for later: two alerts, and a lock until it is time
An ASAP order sends one card, as above. An **order for later** sends two:
1. **When it is placed**: a card with only **รับ / Accept** and **ยกเลิก / Cancel**, plus a line "เริ่มทำ / Start: 06:45". The shop sees it a day ahead and can say no (out of milk, shut that day).
2. **At pickup time minus `LEAD_MIN`** (07:00 pickup → 06:45): the card again, with **พร้อมรับ / Ready** unlocked. If the order was never accepted, the card says "not accepted yet".

Until the start time, Ready and Picked up are locked, on old cards and typed commands too ("Too early, opens at 06:45"). On the order board these orders sit in their own **ล่วงหน้า / Later** group with a ⏰ time instead of a button. An order placed after its start time has already passed gets the full card at once.

How it works: a timer (`sendStartAlerts`, every 5 minutes) checks the sheet. Apps Script timers are not exact, so an alert can be a few minutes late. Keep `LEAD_MIN` at 10 or more. If the timer is late, the lock lifts by the clock anyway, so the board still works. If LINE refuses the alert (for example the monthly limit is used up), the timer tries again 5 minutes later. The last sheet column, **Start alert (system)**, remembers where each order is. Leave it alone.

**Cost:** a later order uses 2 LINE messages per owner instead of 1. Set `LEAD_MIN = 0` to turn the whole thing off (later orders then alert once, like ASAP ones).

## The order board (for a busy shop)
Tap **ออเดอร์ / Orders** in the bar at the bottom of the chat (the Rich menu below), or type `ออเดอร์` / `orders`. You get one list of every active order, soonest pickup first, with one button per order for its next step. The list refreshes after every tap. Tap the left side of a row to open the full card. Done and cancelled orders drop off. It shows 10 rows, then "N more".

Each tap also shows a short message like `✓ รับ #3` in the chat straight away, so the tap feels instant while the script answers. The script ignores those messages.

## Rich menu: the permanent bar at the bottom of the owner's chat
Two big buttons, **ออเดอร์ / Orders** and **สรุปวันนี้ / Today's summary**. It never covers a message. It is shown to owners only, so customers chatting with the shop never see it. It takes about 130px of the screen, and the owner can fold it away with the **เมนู / Menu** tab.

1. Make sure `richmenu.png` is online (it is in this repo, so GitHub Pages serves it a minute after a push).
2. In Apps Script pick `setupRichMenu` and press **Run** once. It uploads the menu and gives it to every registered owner. You don't need to redeploy for this.
3. New owners who register later get the bar automatically.
4. To take it away: set `SHORTCUTS` to `'chips'` or `'none'`, redeploy and run `setupRichMenu` (or just run `removeRichMenu`). Running `setupRichMenu` again replaces the menu, it doesn't pile up copies.
5. To change colours or words: edit `richmenu-source.html`, screenshot it at exactly 2500 x 843, replace `richmenu.png`, push, run `setupRichMenu`.

If Run shows "Could not download the menu image", GitHub Pages isn't updated yet: wait a minute and run again. The shop's own menus made in LINE OA Manager are never touched.

## Typed commands (owner only, Thai or English, same result as the buttons)
- `รับ 12` / `accept 12`: accept order 12
- `เสร็จ 12` / `ready 12`: drink ready
- `รับแล้ว 12` / `picked 12`: customer picked up and paid
- `ยกเลิก 12` / `cancel 12`: cancel
- `ออเดอร์` / `orders`: the order board
- `ออเดอร์ 2` / `orders 2`: the next page of the board
- `ปิด 31/12` / `close 31/12`: no orders for that day. Also `ปิด 31/12-2/1`, `ปิด วันนี้`, `ปิด พรุ่งนี้`. Undo: `เปิด 31/12` / `open 31/12`. List: `วันปิด` / `closed days`.
  The order page and the chatbot follow within a few minutes. Orders already due that day are listed so the shop can call them.
- `ยกเลิกทั้งหมด` / `cancel all`, `เปิดรับออเดอร์` / `reopen`: after a flood of fake orders (see below)
- `สรุป` / `summary`: today's sales and orders still pending
- `ลงทะเบียน <code>` / `register <code>`: become an owner (once)

## Fake orders: what happens in a flood
Anyone can find the script URL, so a stranger could send orders in a loop. Limits at the top of `Code.gs` stop that from using up the
shop's LINE messages:

| Setting | Default | What happens over it |
|---|---|---|
| `ALERT_MAX_10MIN`, `ALERT_MAX_DAY` | 15, 60 | Orders are still saved. Instead of one card per order, the owner gets one "unusually many orders" message an hour, at most `WARN_MAX_DAY` (10) a day |
| `ORDER_MAX_10MIN`, `ORDER_MAX_DAY` | 100, 1000 | The page says "please order at the counter". The owner is told once that day |

| `STAFF_ALERT_MAX_DAY` (chatbot) | 20 | "Talk to staff" still works, but the owner gets no more messages about it that day. The last one says so |
| `TURNSTILE_FAIL_10MIN`, `TURNSTILE_FAIL_DAY` | 1000, 8000 | Only with Part 5 on: the page says "please order at the counter" and the owner is told. If it lasts, delete `TURNSTILE_SECRET` for a while |

**Cleaning up after a flood** (the owner types this in LINE):
1. `ออเดอร์`, then `ออเดอร์ 2`, `ออเดอร์ 3`…: find the real orders and tap **รับ / Accept** on them. Accepted orders are safe.
2. `ยกเลิกทั้งหมด`: the answer says how many are left, e.g. 97. Then `ยกเลิกทั้งหมด 97`. Orders that arrive after the question are kept.
3. `เปิดรับออเดอร์`: if online ordering was paused, it starts again now instead of at midnight.

- **Set these for each shop.** `ALERT_MAX_DAY` = about 3 times a busy day. If it is too low, real orders on a very busy day come without their
  own alert (they are still in the sheet, on the order board and in the hourly message).
- On LINE's free plan (300 a month) keep `ALERT_MAX_DAY` at 60 or less. A flood nobody reacts to could still use up the month in about 4 days,
  so on the warning: turn on Part 5, or press **Deploy → Manage deployments → Archive** to stop online orders completely.
- An order the owner has accepted always gets its start alert.
- The owner also gets one LINE message when 50% of the month's LINE messages are used, and one at 80%. This is checked every hour by the start
  alert timer, or once a day if `LEAD_MIN` is 0.
- Phone numbers must look Thai: mobile 06/08/09 or landline 02-07 (`+66` works too). Foreign numbers are refused.

Tell owners: **never open a link that comes inside an order.** The name and note are typed by strangers.

## Customer data (PDPA)
The order page says what is kept, why, who sees it and for how long. After `KEEP_DAYS` (90) the daily summary timer blanks the name, phone and
note in the sheet. The order, items and total stay. **This can't be undone.** If the shop wants another number, change `KEEP_DAYS` in `Code.gs` and
the "90" in `index.html` (Thai and English). Alerts already sent stay in the owner's LINE chat. If a customer asks to be removed sooner, clear those cells by hand.
(This is a practical minimum, not legal advice.)

## Customize for each shop
Everything a shop might want to change is at the top of `Code.gs` (section 1) and the top of the script in `index.html`. Change the same numbers in both files.

| What | Where | Setting |
|---|---|---|
| Menu and prices | both files | `MENU` |
| Shop name | `Code.gs` | `SHOP_NAME` |
| Opening hours, last pickup and closed days, for each weekday | both (and `BOT.hours` in `Bot.gs` with the chatbot) | `SHOP_HOURS` (Sunday first, `null` = closed) |
| Prep time for ASAP | both | `PREP_MIN` (page: `PREP`) |
| Days ahead, slot size | both | `DAYS_AHEAD`, `SLOT_MIN` (page: `SLOT`) |
| Daily summary time | `Code.gs` | `SUMMARY_HOUR`, then run `setupDailySummary` again |
| Card and button colour | `Code.gs` | `BRAND_COLOR` |
| Page colour | `index.html` | `--brand` in the CSS |
| Skip the "Accepted" step (New → Ready → Picked up) | `Code.gs` | `USE_ACCEPT_STEP = false` |
| Instant tap message `✓ รับ #3` | `Code.gs` | `TAP_ECHO` |
| Shortcuts to Orders and Summary: `'bar'` (permanent bottom bar), `'chips'` (floating buttons that cover the last message), `'both'` or `'none'` | `Code.gs` | `SHORTCUTS`. After changing it: redeploy, then run `setupRichMenu` once (it adds or removes the bar to match) |
| Rows on the board | `Code.gs` | `BOARD_MAX` |
| Minutes before pickup for the second alert on "order for later" (0 = off, one alert only) | `Code.gs` | `LEAD_MIN`. After changing it: redeploy, then run `setupStartAlerts` once |

After changing `Code.gs`, redeploy (see the limits below). After changing `index.html`, push and regenerate `live.html`.

## Owner security
- The REGISTER_CODE works **once**. After someone registers, the script deletes it. A code nobody uses is deleted by the second daily summary.
- To add staff: run `setupCodes` again, send them the new code from the log, they register, it's deleted again. Existing owners get a ⚠️ alert.
  (`WEBHOOK_KEY` stays the same, so the LINE webhook keeps working.)
- 5 wrong codes from one LINE user = ignored for an hour. 20 wrong codes from everyone together = the code is deleted and the owners are told.
- `WEBHOOK_KEY` is the only proof that a message comes from LINE. Don't show it in screenshots. If it leaks: delete it in Script properties,
  run `setupCodes`, and change the webhook URL at LINE.
- To remove everyone: delete `ADMIN_IDS` in Script properties, then register again with a new code.

## Limits to tell clients
- **LINE messages.** An ASAP order sends 1 message per registered owner. An "order for later" sends 2 per owner (the first alert, then the start alert). The daily summary sends 1 more per owner per day. LINE's free plan has a monthly limit (300 at the time of writing; check LINE OA Manager → plan). Replies to the owner's commands and button taps don't count toward it. The daily summary shows the number used this month.
- **LINE replies from 1 Feb 2027.** Each account gets 25,000 free replies a month (an order uses about 3 or 4), and to keep using replies the account must be
  registered through a LINE partner. **Checklist for every client: registered before 1 Feb 2027.** If not, the buttons in LINE may stop answering.
  The web order board needs no LINE messages, so it is the fallback. Source: https://lineforbusiness.com/th/news/20261030 (check it again before selling).
- Rough sizing on the free plan with 1 owner (300 messages, minus about 30 for the daily summary): about 270 ASAP orders a month, or about 135 later orders. A shop with many orders needs a paid LINE plan, or the web order board add-on (a page on a tablet needs no LINE messages to show orders).
- Changed `Code.gs`? **Deploy → Manage deployments → Edit → New version**, or the old code keeps running.
- Keep `LINE_TOKEN` private. Never put it in the web page.

## Tests
`node order-system/tests/guard.test.js` (limits, codes, customer data) and `node order-system/tests/board.test.js` (orders and board).
