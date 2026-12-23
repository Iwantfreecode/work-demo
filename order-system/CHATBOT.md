# Customer chatbot add-on (about 10 minutes)

Adds a chatbot for customers to the same LINE OA and the same Apps Script as the order system.
Owners keep the order tools. Try it without LINE: https://iwantfreecode.github.io/work-demo/line-chatbot/

What customers get:
- a Rich menu with 6 buttons: Menu, Order ahead, Hours & map, Promotion, My order, Talk to staff
- the menu as swipeable cards with photos (prices come from `MENU` in `Code.gs`)
- auto-replies to common questions, in Thai or English (it answers in the language the customer types)
- **My order**: the customer types the phone number they ordered with and sees the status from the Sheet
- **Talk to staff**: the bot goes quiet for 60 minutes and the owner gets a LINE message

## Steps
1. Open the order Sheet → **Extensions → Apps Script**.
2. Replace `Code.gs` with the new `Code.gs` (it has 4 small hooks for the bot).
3. **+** next to Files → **Script** → name it `Bot` → paste all of `Bot.gs` → Save.
4. **Deploy → Manage deployments → ✏️ → Version: New version → Deploy.** (Saving alone doesn't change the live bot.)
5. Pick `setupCustomerMenu` in the function menu and press **Run** once. Every customer now sees the 6-button menu.
   Owners keep their 2-button bar.
6. In **LINE OA Manager → Settings → Response settings**: turn **Webhook** on, **Chat** on (so staff can answer),
   and turn **Greeting message** and **Auto-response messages** off (otherwise customers get two answers).
7. Test from your own LINE: type `ทดสอบบอท` (or `test bot`). For 30 minutes you are a customer, with the customer menu.
   Type `จบทดสอบ` (or `end test`) to get your owner tools back.

## Change it for a shop
Everything is at the top of `Bot.gs`:

| What | Setting |
|---|---|
| Shop name, opening hours, address, map link, order page, website | `BOT` |
| Photos for the menu cards | `BOT.photos` (file names) and `BOT.photoBase` |
| Promotion card (or `null` for none) | `PROMO` |
| Questions and answers | `FAQ`: `keys` = words to look for, `th` / `en` = the answer |
| Minutes the bot stays quiet after "Talk to staff" | `BOT.staffMin` |
| Turn the bot off (customers left to the normal LINE chat) | `CHATBOT = false` |

Rich menu picture: edit `richmenu-customer-source.html`, screenshot it at exactly 2500 x 1686, save as
`richmenu-customer.png` (under 1 MB), push, run `setupCustomerMenu` again. The button order must match `CUSTOMER_MENU`.

## Costs and limits to tell clients
- Answers to customers are **replies**: free today. From 1 Feb 2027 LINE gives 25,000 free replies a month
  and may ask the shop to register through a LINE partner (see the LINE notice before selling).
- **Talk to staff** sends 1 push message per owner (counts toward the monthly free messages). Only once per customer per hour, and at most 20 a day for everyone together (`STAFF_ALERT_MAX_DAY` in `Code.gs`).
- My order shows the order number, drinks, pickup time, total and the first letter of the name. It never shows the full name or phone.
  5 lookups per customer per 10 minutes.
- The bot matches words, it is not AI. Questions it doesn't know get a polite answer with buttons and "Talk to staff".

## Tests
`node order-system/tests/bot.test.js` (31 tests), `node order-system/tests/board.test.js` (53 tests) and `node order-system/tests/guard.test.js` (55 tests).
