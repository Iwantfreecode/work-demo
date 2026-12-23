# Client kit: from a demo to a client's own site

For the Claude thread that delivers a paid website order. Worapat only pastes the client's answers and photos, looks at pictures, and taps through Cloudflare once.
The messages to the client (Thai) are in the project files: `claude/client-kit/messages.md` (cafés, bakeries, lunch boxes) and `messages-services.md` (salon, massage, nails, tourist café, tours).

## Rules
- **This repo is public. Never put a client's folder, photos or answers in it.** Each client gets a private repo of their own (`client-<shop>`), made only when Worapat asks.
- Facts come from the client's messages only: no invented story, year, walking time, review or promotion. Nothing sent = take the spot out with `"-"`.
- Reviews must be real and sent by the client.
- Going online, buying a domain and messaging the client are Worapat's steps, or need his yes.

## Steps
```
cd client-kit && npm i && cd ..
node client-kit/kit.js new cafe-brand ../client-lomchoei     # demo + folder outside this repo. Add th or en for the page's first language, order for an Advanced café, booking for an Advanced salon, massage shop or nail studio, preorder for an Advanced bakery or lunch box shop
#   paste the client's messages, word for word, into answers.txt; put photos and logo in photos/
#   fill in client.json
node client-kit/kit.js build ../client-lomchoei               # lists what is still empty, builds only when nothing is
node client-kit/kit.js check ../client-lomchoei               # leftovers, launch basics, real browser, pictures in screens/
node client-kit/kit.js live  ../client-lomchoei https://lomchoei.pages.dev/     # after it is online
```
Fix every STOP. Read every ASK: it is a thing the script cannot know, such as a number the client never wrote. Then look at the pictures yourself before showing them.
In a cloud session, run `live` with `NODE_USE_ENV_PROXY=1` in front.

**A change from the client:** add their message to `answers.txt`, change `client.json`, run build and check again.

## client.json
| Field | Write |
|---|---|
| `texts`, one per text in the demo | the client's text, `"="` to keep (only plain words such as "Menu"), `"-"` to take it out. Put `<span class="nb">...</span>` round Thai words that must stay on one line, such as the second half of the headline |
| `menu` | `{ "group": "กาแฟ", "group2": "Coffee", "th": "ลาเต้เย็น", "en": "Iced latte", "price": 70, "tag": "best", "available": "yes" }`. One price per row: hot 60 / iced 70 is two rows. `tag`: best, new or empty. `note` / `note2`: a small line under the name, Starter only |
| `hours` | `"08:30-17:30"` or `"closed"` |
| `line` | `"@shop"`, or a lin.ee / line.me link. The order form in bakery-brand and lunch-brand needs the `@` id |
| `lineman`, `grab` | the shop's own link, or `"-"` |
| `map` | `"13.8021,100.3187"`. A short maps.app.goo.gl link does not show the numbers: open it, or write the name and address as Google Maps has it |
| `photos` | `use`: a file name in photos/, or `"-"`. `alt` / `alt2`: what it shows, in both languages. The files are turned upright, made smaller, and lose their location data |
| `colours` | the first dark colour is the sign, menu and footer. The check measures if texts can be read |
| `logo` | a file in photos/, or `"-"` (the name alone is used) |
| `remove` | whole sections, such as `["#reviews"]` |
| `code` (order forms) | each rule or sentence in the form's script: the new line, or `"="` |
| `menuSheet` | the normal share link of the client's Google Sheet, see below |

Service shops (salon, massage, nails, riverside café, tours) have more fields. `new` writes only the ones the demo uses:

| Field | Write |
|---|---|
| `lang` | `"th"` or `"en"`: the language the page opens in. Set it with `new`, not later |
| `whatsapp` | `"+66 81 234 5678"` or `"-"`. With `line: "-"` the page says WhatsApp instead of LINE |
| `instagram` | the profile's link, or `"-"` |
| `menu` rows | also `minutes`, `from` (`"yes"` = the price is a starting price), `note` / `note2`; tours-starter: `kid`, `per` / `per2`. Tags: best, new, vegan, nuts, nocaf |
| `lastBooking` | Starter: minutes before closing of the last booking, or `"-"` |
| `booking` | `notice` (minutes), `lastStart` (`"finish"` = done before closing, or minutes before closing), `step`, `days`, `ahead`; services of `longMinutes` or more need `longDays` days |
| `staff`, `seats`, `people` | names to choose from, places to sit, most people in one booking |
| `designs`, `removal` | nails: `{ "th", "en", "price", "minutes" }`, added to the service |
| `sunset` | `"="` if the sunset can be seen from the shop, else `"-"` |
| `tours`, `areas`, `pickup`, `boat` | trips with times, prices and `askBy`; hotel pickup areas; most people on a boat |

## Which demos
- **Starter and Brand of all eight shop types are built fully from client.json:** café, bakery, lunch box, salon, massage, nails, riverside café, tours.
- The Brand booking forms open LINE or WhatsApp with a ready message. The shop answers by hand: nothing knows which times are taken.
- **Custom** is sold as a layout made for the shop. Design a new one; use only `check` from here. After hand edits do not build again: `check` reads the finished files, however they were made.
- **Advanced:** see below.
- Hand edit needed in `hours.js`: a midday break, or closing after midnight.

## Advanced
Every `*-advanced` demo is a show: its form sends nothing. The check refuses it for a client.

**Cafés that take pickup orders: ready.** `new cafe-brand <folder> th order` (or `rivercafe-brand`) adds `order` to client.json. Build then also makes `site/order/` (the order page, linked from the shop's page) and `system/` (Code.gs and Board.gs with the shop's own menu, prices and hours). Needs `order-system/` with PR 52 merged.

| `order` | Write |
|---|---|
| `script` | `""` at first: the page runs in demo mode, good for the preview. Later the Web app URL |
| `prep`, `slot`, `days` | minutes to make an order, minutes between pickup times, days ahead |
| `lastPickup` | minutes before closing |
| `startAlert` | second LINE alert this many minutes before a later pickup, 0 = none |
| `busyDay` | orders on a busy day. Sets the daily alert limit |
| `keepDays` | customer names and phones are removed after this many days |
| `turnstile` | the site key, or `"-"` |

A row that cannot be ordered online: `"order": "no"` in `menu`.

Still by hand for a café:
1. The look. Advanced is sold with the Custom look, so the front page still needs its own design.
2. `order-system/SETUP.md`, about 20 minutes, in the shop's own Google account and LINE OA: paste `system/Code.gs` and `system/Board.gs`, make the codes, deploy, set the webhook, register the owner. Put the URL in `script`, build, check.
3. One real test order from a phone.
4. The customer chatbot (`Bot.gs`) is not made by the kit: its answers are written per shop.
5. A price change means build again, paste Code.gs again and deploy a new version. The Google Sheet menu does not change the order page.

**Salon, massage, nails: built, not yet proven on real accounts.** `new nails-brand <folder> th booking` (or `salon-brand`, `massage-brand`) adds `system` to client.json. Build then also makes `site/booking/` (free times, linked from the shop's page in place of the LINE message form) and `system/Code.gs`. Needs `booking-system/` (PR 56).

> **Do not accept a paid Advanced order from these shops until the booking system has passed one full test with a real Google account and a real LINE OA** (`booking-system/SETUP.md`, step 12). The kit repeats this until `UNTESTED` is taken out of `book.js`.

| `system` | Write |
|---|---|
| `script`, `turnstile` | as in `order`, but here `turnstile` is required once `script` is set: the check stops without it. Put the site key on the page first, the secret in the script after that |
| `phone` | the number customers may call, or `"-"` |
| `notice`, `days` | minutes and days ahead |
| `lastStart` | `"finish"` = done by closing time, or minutes before closing |
| `step`, `clean` | minutes between start times, minutes to clean up after each customer |
| `hold` | hours an unanswered booking keeps its time |
| `changeBefore` | customers can move or cancel until this many minutes before |
| `people` | most people in one booking |
| `busyDay`, `summaryHour`, `keepDays` | bookings on a busy day, hour of the evening list, days until names and phones are removed |
| `foreignPhones`, `askFemale` | `"yes"` or `"no"` |
| `closed` | `{ "date": "2027-04-13", "th", "en" }` |
| `staff` | `{ "th", "en", "can", "off", "rest", "hours", "level", "female" }`. `can`: `"all"` or a list of names from the menu. `off`: `["wed"]` or `[]`. `rest`: `"13:00-14:00"` or `"-"`. `hours` only when shorter than the shop's. `level`: hardest design this person does. `female`: massage only |
| `places` | rooms, beds or chairs that can be full: `{ "type": "basin", "th", "en" }`, and `"pair"` for two beds in one room |
| `designs`, `removal` | as in Brand, plus `level`; the first design costs 0. `designsFor`, `removalFor`: the services they go with |

Menu rows also take `place` (a type from `places`), `deposit` (baht), `tomorrow: "yes"` (not for today) and `book: "no"`. Every row needs `minutes`.

By hand: the Custom look, `booking-system/SETUP.md` in the shop's own Google account and LINE OA (about 30 minutes; paste `system/Code.gs` from the client's folder, no need to run its `build.js`; Google also asks for permission to send email, used only when LINE delivers nothing), one real test, and after every change of price, service or staff the script again. The shop must block phone bookings and walk-ins in LINE, or those times stay open online.

**Bakery, lunch box: built, not yet proven on real accounts.** `new bakery-brand <folder> th preorder` (or `lunch-brand`) adds `preorder` to client.json. Build then also makes `site/order/` (menu, calendar with the days that still work, linked from the shop's page in place of the LINE message form) and `system/Code.gs`, from `preorder-system/`.

> **Do not accept a paid Advanced order from these shops until the pre-order system has passed one full test with a real Google account and a real LINE OA** (`preorder-system/SETUP.md`, step 12). The kit repeats this until `UNTESTED` is taken out of `preorder.js`.

| `preorder` | Write |
|---|---|
| `script`, `turnstile`, `phone` | as in `system` |
| `notice`, `count` | days of notice, and `"open"` (only days the shop is open count) or `"days"` (every day counts). Always 1 or more: no same-day orders |
| `cutoff` | `"15:00"`: later orders count as sent the next day, also when the shop is closed then. `"-"` = none |
| `big` | `{ "limit": "ข้าวกล่อง", "from": 10, "days": 2 }` = 10 or more need 2 days, or `"-"` |
| `days` | how far ahead customers can order |
| `times`, `lastPickup` | minutes between pickup times and minutes before closing, or rounds: `["11:00", "12:00"]` |
| `limits` | what the shop can make in a day: `{ "th": "เค้ก", "en": "Cakes", "unit": "ก้อน", "unit2": "cakes", "perDay": 4, "perOrder": 3 }`. `perDay` 0 = no limit. `"extra": "yes"` = only together with a main item, such as drinks |
| `flavours` | `{ "th", "en" }`, for items that ask for one |
| `delivery` | `{ "th", "en", "fee", "from" }` (`from` = fewest pieces), or `"-"` for pickup only |
| `pay`, `payHow` | `{ "th", "en", "before" }`: percent to transfer before the day, 0 = all on the day. `payHow`: the line under it |
| `cancelBefore`, `hold` | customers can cancel until this many hours before (never after the cut-off of the day before), hours an unanswered order keeps its place |
| `busyDay`, `summaryHour`, `keepDays`, `foreignPhones`, `closed` | as in `system`. `summaryHour` is when the cook list for the next day arrives, so not before `cutoff` |

Menu rows also take `limit` (a name from `limits`), `days` (its own notice), `ask` (`["flavour", "text", "design"]`, asked for each piece), `perDay` (its own daily limit), `on` (`["wed"]` = only that weekday) and `order: "no"`.
The check works out examples, such as "Order Mon 16:00 → Wed". Send those to the client: rules in words are easy to misread.

By hand: the Custom look, `preorder-system/SETUP.md` in the shop's own Google account and LINE OA (about 30 minutes; paste `system/Code.gs` from the client's folder), one real test, and after every change of price, limit or day the script again. The shop must hold phone and chat orders in LINE (`กัน 25/12 เค้ก 2`), or those places stay open online.

**Everything else: no working system yet.** Do not take a paid Advanced order for these before it is built and tested:

| Shop | What the script is missing |
|---|---|
| Riverside café tables | tables and seats per area, how long a table is kept, taken tables |
| Tours | seats per boat and trip, private boats, adult and child prices, cancelled for weather |

Tables and boats could be variants of the booking system.

## The menu in a Google Sheet (Brand and up)
1. Make a Google Sheet from `site/menu.csv`, first row included.
2. Share: "Anyone with the link" as Viewer, and the client's Gmail as Editor. No "Publish to web" needed.
3. Put the share link in `menuSheet`, build, check. If Google does not answer, the site shows `menu.csv` instead.
4. Change one price in the sheet, reload the site, see it change, change it back.

## Online: Cloudflare Pages
Paid sites do not go on GitHub Pages. Once per client, on dash.cloudflare.com:
1. Workers & Pages > Create application > the link to Pages > Import an existing Git repository > the client's private repo.
2. Framework preset None, build command `exit 0`, output directory `site`. The project name becomes `<name>.pages.dev`. It must match `url` in client.json; if Cloudflare gave another name, change `url`, build and push.
3. After that every push goes online by itself.

No Git? "Drag and drop your files" takes a zip of what is inside `site/`, but that project can never be switched to Git, and every change is a new upload.
Own domain: Pages project > Custom domains, first. `www.shop.com` needs one CNAME record at the domain's seller. `shop.com` without www needs the domain's nameservers moved to Cloudflare. Then change `url`, build, push.
(Cloudflare docs, read 23 Dec 2026: pages/get-started/direct-upload, pages/configuration/custom-domains.)

## Launch check
`check` says READY and `live` says READY. Then on a real phone, because no script here can see these: the map shows the right shop, the LINE button opens the shop's LINE, the link pasted in a LINE chat shows the photo and name.
Handover: send the message, attach a zip of `site/`, note the date 30 days on for free fixes.

## Tests
- `node client-kit/tests/kit.test.js`: builds the 16 Starter and Brand demos for a made-up shop and plants each kind of leftover to see it caught.
- `node client-kit/tests/form.test.js`: uses the booking forms in a browser at fixed dates and times.
- `node client-kit/tests/order.test.js`: sends an order from the page through the shop's Code.gs to the LINE card, with stand-ins for Google and LINE. Before PR 52 is merged most of it is skipped; `KIT_ORDER=<folder>` points it to another order-system.
- `node client-kit/tests/book.test.js`: the same for bookings, for a salon, massage shop and nail studio: page, sheet, LINE card, the shop's Confirm, and back to the customer. Needs `booking-system/`, or `KIT_BOOKING=<folder>`.
- `node client-kit/tests/preorder.test.js`: the same for a bakery and a lunch box shop, with the calendar, the daily limit and the cook list. Uses `preorder-system/`, or `KIT_PREORDER=<folder>`.

 If a demo changes its menu script, hours or order form, this is what tells you.
