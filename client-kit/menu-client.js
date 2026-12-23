    /* The menu comes from the shop's spreadsheet. If that cannot load, menu.csv next to this page is used instead.
       Columns: group_th, group_en, name_th, name_en, price, tag (best / new), available (yes / no). */
    function renderMenu(rows) {
      const head = rows[0].map((h) => h.trim().toLowerCase());
      const cell = (r, n) => (r[head.indexOf(n)] || "").trim();
      const items = rows.slice(1).map((r) => ({
        gth: cell(r, "group_th"), gen: cell(r, "group_en"), th: cell(r, "name_th"), en: cell(r, "name_en"),
        price: cell(r, "price").replace(/[฿,\s]|บาท/g, "").replace(/\.0+$/, ""), tag: cell(r, "tag").toLowerCase(),
        out: /^(no|หมด)$/i.test(cell(r, "available")),
      })).filter((i) => i.th && /^\d+$/.test(i.price));
      if (!items.length) throw new Error("no menu rows");
      // two columns, split where a new group starts if that is close to the middle
      const mid = items.length / 2;
      const starts = items.map((i, n) => n).filter((n) => n && items[n].gth !== items[n - 1].gth);
      const near = starts.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid))[0];
      const cut = near && Math.abs(near - mid) <= items.length / 4 ? near : Math.ceil(mid);
      document.getElementById("menu-grid").replaceChildren(...[items.slice(0, cut), items.slice(cut)].map((list) => {
        const colEl = document.createElement("div");
        let group = "";
        list.forEach((i) => {
          if (i.gth && i.gth !== group) { const h = el("h3", "group", i.gth); h.dataset.en = i.gen || i.gth; colEl.append(h); group = i.gth; }
          const row = el("div", "item" + (i.out ? " out" : ""));
          const name = el("span", "name", i.th); name.dataset.en = i.en || i.th;
          row.append(name);
          const badge = i.out ? ["หมด", "Sold out"] : TAGS[i.tag];
          if (badge) { const b = el("span", "hot" + (i.out ? " out" : ""), badge[0]); b.dataset.en = badge[1]; row.append(b); }
          row.append(el("span", "price", Number(i.price).toLocaleString("en-US")));
          colEl.append(row);
        });
        return colEl;
      }));
      setLang(lang);          // give the new rows their English
    }
    const readMenu = (src) => fetch(src, { cache: "no-store" })
      .then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); })
      .then((t) => renderMenu(parseCSV(t)));
    readMenu(MENU_SOURCE).catch(() => readMenu("menu.csv")).catch(() => {});   // last resort: the menu written in the page
