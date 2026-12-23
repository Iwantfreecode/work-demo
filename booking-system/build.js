#!/usr/bin/env node
/* Makes one shop's booking system from its settings file.
     node booking-system/build.js <settings.js> <out folder> [--url=<Web app URL>] [--turnstile=<site key>]
   Out:  system/Code.gs      paste this into Apps Script (settings + rules + server in one file)
         site/booking/       the booking page. Without --url it runs in demo mode and sends nothing.
   Settings to start from: booking-system/shops/salon.js, massage.js, nails.js */
const fs = require('fs'), path = require('path'), vm = require('vm');
const here = f => fs.readFileSync(path.join(__dirname, f), 'utf8');

function readShop(source, file) {
  const box = {};
  vm.createContext(box);
  vm.runInContext(source + '\n' + here('logic.js') + '\n;this.out = { problems: checkShop(SHOP), mark: settingsMark(SHOP), name: SHOP.name.en };', box, { filename: file || 'settings.js' });
  return box.out;
}

// The one file for Apps Script
function codeFor(source) {
  return [source, here('logic.js'), here('server.gs'), here('common.gs')].join('\n\n');
}

function pageFor(url, turnstile) {
  let page = here('index.html');
  const put = (from, to) => {
    if (page.split(from).length !== 2) throw new Error('index.html changed, build.js no longer finds: ' + from);
    page = page.replace(from, () => to);
  };
  put("const SCRIPT_URL = '';", `const SCRIPT_URL = ${JSON.stringify(url || '')};`);
  put("const TURNSTILE_SITE_KEY = '';", `const TURNSTILE_SITE_KEY = ${JSON.stringify(turnstile || '')};`);
  put("const SHOP_FILE = 'shops/' + demoShop() + '.js';", "const SHOP_FILE = 'shop.js';");
  // Browsers keep old files for a while. The mark in the address makes them fetch the new settings at once.
  return page;
}

function build(settingsFile, out, opts = {}) {
  const source = fs.readFileSync(settingsFile, 'utf8'), shop = readShop(source, settingsFile);
  if (shop.problems.length) throw new Error('Fix the settings first:\n- ' + shop.problems.join('\n- '));
  if (opts.url && !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(opts.url)) throw new Error('--url must look like https://script.google.com/macros/s/.../exec');
  const write = (name, text) => {
    const file = path.join(out, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  };
  write('system/Code.gs', codeFor(source));
  write('site/booking/index.html', pageFor(opts.url, opts.turnstile).replace("'shop.js'", `'shop.js?v=${shop.mark}'`));
  write('site/booking/shop.js', source);
  write('site/booking/logic.js', here('logic.js'));
  return shop;
}

module.exports = { build, codeFor, readShop };

if (require.main === module) {
  const args = process.argv.slice(2), flag = n => (args.find(a => a.startsWith(`--${n}=`)) || '').split('=').slice(1).join('=');
  const [settings, out] = args.filter(a => !a.startsWith('--'));
  if (!settings || !out) {
    console.log('node booking-system/build.js <settings.js> <out folder> [--url=...] [--turnstile=...]');
    process.exit(1);
  }
  try {
    const shop = build(settings, out, { url: flag('url'), turnstile: flag('turnstile') });
    console.log(`${shop.name}: made ${out}/system/Code.gs and ${out}/site/booking/` + (flag('url') ? '' : '\nNo --url yet: the page runs in demo mode.'));
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
