#!/usr/bin/env node
/* new <demo> <folder> [th|en] [order|booking|preorder] | build <folder> [--force] | check <folder> | live <folder> <url>   (see README.md) */
const fs = require("fs"), path = require("path"), { execSync } = require("child_process");
const [cmd, a, b, ...more] = process.argv.slice(2), R = require("./read.js"), BK = require("./book.js"), PO = require("./preorder.js");
const show = (t, l) => { if (l.length) console.log(`\n${t} (${l.length})\n` + l.map((x) => "  - " + x).join("\n")); };
const done = ({ stop, ask }) => { show("STOP: fix these", stop); show("ASK: look at these, or ask the client", ask); console.log(stop.length ? `\nNOT READY: ${stop.length} to fix` : "\nREADY"); process.exitCode = stop.length ? 1 : 0; };

const bookable = (demo) => { if (!BK.TYPES.has(R.type(demo)) || !/-brand$/.test(demo)) throw new Error("the booking system is for salon-brand, massage-brand and nails-brand. See README, \"Advanced\""); return true; };
const preorder = (demo) => { if (!PO.usable(demo)) throw new Error("the pre-order system is for bakery-brand and lunch-brand. See README, \"Advanced\""); return true; };

(async () => {
  if (cmd === "new" && a && b) {
    if (!fs.existsSync(path.join(R.demoDir(a), "index.html")) || !/^[a-z]+-(starter|brand|custom|advanced)$/.test(a)) throw new Error(`no demo called "${a}"`);
    const dir = path.resolve(b), rel = path.relative(R.REPO, dir);
    if (!rel.startsWith("..")) throw new Error("this repo is public. Put the client's folder outside it, in the client's own private repo");
    if (fs.existsSync(path.join(dir, "client.json"))) throw new Error(`${b}/client.json is already there`);
    const sheet = require("./build.js").worksheet(a, more.find((x) => !/^(order|booking|preorder)$/.test(x)), more.includes("booking") && bookable(a), more.includes("preorder") && preorder(a));
    if (more.includes("order")) { const O = require("./order.js"); if (!O.TYPES.has(R.type(a)) || !/-(starter|brand)$/.test(a)) throw new Error("the ready order page is for cafés: cafe-brand or rivercafe-brand. Bakeries and lunch box shops: preorder. See README, \"Advanced\""); sheet.order = O.empty(); }
    fs.mkdirSync(path.join(dir, "photos"), { recursive: true });
    fs.writeFileSync(path.join(dir, "client.json"), JSON.stringify(sheet, null, 2) + "\n");
    if (!fs.existsSync(path.join(dir, "answers.txt"))) fs.writeFileSync(path.join(dir, "answers.txt"), "");
    console.log(`${b}/ is ready:\n  answers.txt  paste the client's messages, word for word\n  photos/      the client's photos and logo\n  client.json  fill in every "" (from answers.txt only)\nThen: node client-kit/kit.js build ${b}`);
    if (sheet.system) console.log(`\nWARNING: ${BK.UNTESTED}.`);
    if (sheet.preorder) console.log(`\nWARNING: ${PO.UNTESTED}.`);
  } else if (cmd === "build" && a) {
    const r = await require("./build.js").build(a, { force: b === "--force" });
    show("Still to fill in", r.todo); show("Good to know", r.notes);
    if (r.todo.length) { console.log("\nNOT BUILT"); process.exitCode = 1; } else console.log(`\nBUILT ${r.site}\nThen: node client-kit/kit.js check ${a}`);
  } else if (cmd === "check" && a) {
    const x = require("./check.js").check(a);
    if (!fs.existsSync(path.join(a, "site", "index.html"))) return done(x);
    const y = await require("./look.js").look(a);
    done({ stop: [...x.stop, ...y.stop], ask: [...x.ask, ...y.ask] }); console.log(`Pictures: ${y.shots}`);
  } else if (cmd === "live" && a && b) done(await require("./check.js").live(a, b));
  else { console.log(fs.readFileSync(__filename, "utf8").split("\n")[1]); process.exitCode = 1; }
})().catch((e) => { console.error("ERROR: " + e.message); process.exitCode = 1; });
