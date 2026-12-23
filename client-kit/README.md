# Client kit: from a demo to a client's own site

For the Claude thread that delivers a paid website order. Worapat only pastes the client's answers and photos, looks at pictures, and taps through Cloudflare once.
The messages to the client (Thai) are in the project files: `claude/client-kit/messages.md`.

## Rules
- **This repo is public. Never put a client's folder, photos or answers in it.** Each client gets a private repo of their own (`client-<shop>`), made only when Worapat asks.
- Facts come from the client's messages only: no invented story, year, walking time, review or promotion. Nothing sent = take the spot out with `"-"`.
- Reviews must be real and sent by the client.
- Going online, buying a domain and messaging the client are Worapat's steps, or need his yes.

## Steps
```
cd client-kit && npm i && cd ..
node client-kit/kit.js new cafe-brand ../client-lomchoei     # demo + folder outside this repo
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

## Which demos
- Built fully from client.json: café, bakery and lunch box, Starter and Brand; salon, massage and nails, Starter.
- Any other demo: `new` still lists every text, but for Brand salon, massage, nails, riverside café and tours, and for all Custom and Advanced, expect hand edits in `site/` (menu, booking script). After hand edits do not build again, only `check`: it reads the finished files, however they were made.
- Custom is sold as a layout made for the shop. Design a new one; use only `check` from here.
- Advanced: also follow `order-system/SETUP.md`, with the shop's own Google account.
- Hand edit needed in `hours.js`: a midday break, or closing after midnight.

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
`node client-kit/tests/kit.test.js`. It builds nine demos for a made-up shop and plants each kind of leftover to see it caught. If a demo changes its menu script, hours or order form, this is what tells you.
