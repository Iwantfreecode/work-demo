# Work demos

Demo websites for small Thai businesses: a café and a tutor, each in 3 styles.

- `massage-starter/`: Thai massage shop demo for tourists, Starter plan (฿1,500). One language (English for a tourist area), massage list with time and price in THB, hours with "open now" in Thailand time, map with the address in Thai for drivers, book-by-LINE button, link preview. Same structure as `cafe-starter/` with the Starter template colours
- `massage-brand/`: Thai massage shop demo, Brand plan (฿2,500). Same layout with its own colours, logo and fonts, EN/TH switch (English first), prices from `services.csv` (a Google Sheet in a real job), therapists, reviews and promotion (samples), and a LINE booking message builder (massage, length, people, therapist, day, time) that opens LINE with the text ready. No booking system behind it
- `massage-custom/`: Thai massage shop demo, Custom plan (฿3,900). Its own layout: "where does it ache?" picker that suggests a massage, a first-timer guide (what to wear, soft or strong, tipping), sample "free times today" strip, FAQ, EN/TH. Books by LINE chat
- `massage-advanced/`: Thai massage shop demo with real booking rules (Advanced plan ฿5,900). Demo mode, nothing is sent: massage and length, 1 or 2 people (couples need two free therapists and the couple room), therapist or "anyone" (or "female therapist"), a day and a free start time from opening hours, mats and foot chairs, therapists' breaks and existing bookings; the shop's LINE card steps and the day's room schedule
- `bakery-custom/`: home-bakery demo for the Custom plan (฿3,900). A layout drawn for the shop: browse by occasion (birthdays, gifts, every day), brief → mockup → finished cake strip, a free-days strip (sample data), TH/EN copy with a switch. Orders by LINE chat
- `bakery-starter/`: home-bakery demo for the Starter plan (฿1,500). Thai only, menu with sizes and prices, "order 3 days ahead" notice, pickup hours with a live status, LINE / LINE MAN / Grab buttons, link preview. Same structure as `cafe-starter/` with the bakery template's own colours
- `bakery-advanced/`: home-bakery demo, full pre-order version (Advanced plan ฿5,900). Demo mode, nothing is sent: pickup day and time, lead time per item, closed days and blocked dates, daily limit for cakes and boxes, cake options (flavour, text, design link), 50% deposit tracking, and the shop's LINE card steps. Beginner version: `bakery-brand/`
- `cafe-starter/`: café demo for the Starter plan (฿1,500). Thai only, menu, hours with "open now", Google Maps, LINE / LINE MAN / Grab buttons, link preview
- `cafe-brand/`: café demo for the Brand plan (฿2,500). Same layout as Starter with its own colours, logo and fonts, TH/EN switch, reviews and promotion sections (sample text), menu read from `menu.csv` (a Google Sheet CSV in a real job)
- `bakery-brand/`: home-bakery demo, beginner version (Brand plan ฿2,500). Menu with sizes, TH/EN, sheet menu, and a LINE message builder (item, amount, pickup day, cake text) that opens LINE with the text ready. No order system behind it: the baker answers in LINE. Full version: `bakery-advanced/`
- `cafe-a/` `cafe-b/` `cafe-c/`: café (old shop sign / bright / calm)
- `tutor-a/` `tutor-b/` `tutor-c/`: tutor (same 3 styles)

Every folder works on its own. To start a client site, copy one folder and edit it.
Shops, tutors, names, reviews and results are fictional. Photo credits are in each page footer.
