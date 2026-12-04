# Work demos

Demo websites for small Thai businesses: a café and a tutor, each in 3 styles.

- `bakery-custom/`: home-bakery demo for the Custom plan (฿3,900). A layout drawn for the shop: browse by occasion (birthdays, gifts, every day), brief → mockup → finished cake strip, a free-days strip (sample data), TH/EN copy with a switch. Orders by LINE chat
- `bakery-starter/`: home-bakery demo for the Starter plan (฿1,500). Thai only, menu with sizes and prices, "order 3 days ahead" notice, pickup hours with a live status, LINE / LINE MAN / Grab buttons, link preview. Same structure as `cafe-starter/` with the bakery template's own colours
- `bakery-advanced/`: home-bakery demo, full pre-order version (Advanced plan ฿5,900). Demo mode, nothing is sent: pickup day and time, lead time per item, closed days and blocked dates, daily limit for cakes and boxes, cake options (flavour, text, design link), 50% deposit tracking, and the shop's LINE card steps. Beginner version: `bakery-brand/`
- `cafe-starter/`: café demo for the Starter plan (฿1,500). Thai only, menu, hours with "open now", Google Maps, LINE / LINE MAN / Grab buttons, link preview
- `cafe-brand/`: café demo for the Brand plan (฿2,500). Same layout as Starter with its own colours, logo and fonts, TH/EN switch, reviews and promotion sections (sample text), menu read from `menu.csv` (a Google Sheet CSV in a real job)
- `bakery-brand/`: home-bakery demo, beginner version (Brand plan ฿2,500). Menu with sizes, TH/EN, sheet menu, and a LINE message builder (item, amount, pickup day, cake text) that opens LINE with the text ready. No order system behind it: the baker answers in LINE. Full version: `bakery-advanced/`
- `salon-starter/`: hair salon and barber demo for the Starter plan (฿1,500). Thai only, services with time and price, hours with "open now" (closed Wednesday), Google Maps, book-by-LINE button, link preview. Same structure as `cafe-starter/` with the Starter template colours
- `salon-brand/`: hair salon demo for the Brand plan (฿2,500). Same layout with its own colours, logo and fonts, TH/EN, services from `services.csv` (a Google Sheet in a real job), team, reviews and promotion (samples), and a LINE booking message builder (service, barber, day, time) that opens LINE with the text ready. No booking system behind it
- `salon-custom/`: hair salon demo for the Custom plan (฿3,900). Its own editorial layout: service tabs with time and price, the three barbers and what each is good at, first-visit steps, a "free times this week" strip (sample data), FAQ, TH/EN. Books by LINE chat
- `salon-advanced/`: hair salon demo with real booking rules (Advanced plan ฿5,900). Demo mode, nothing is sent: pick services, a barber or "anyone", a day and a free start time worked out from opening hours, service lengths, each barber's existing bookings and breaks; deposit for colour and perm; the shop's LINE card steps and the day's chair schedule
- `cafe-a/` `cafe-b/` `cafe-c/`: café (old shop sign / bright / calm)
- `tutor-a/` `tutor-b/` `tutor-c/`: tutor (same 3 styles)

Every folder works on its own. To start a client site, copy one folder and edit it.
Shops, tutors, names, reviews and results are fictional. Photo credits are in each page footer.
