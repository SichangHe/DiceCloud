// Drives the built site in Chromium, Firefox or WebKit.
// Usage: node tools/ui-test.mjs SITE_DIR [screenshotDir]   (site built with an empty path prefix)
// Needs: npm i --prefix build/uitest playwright-core@1.52.0; CHROME=path to Chrome
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { saved, storageTests } from './storage-test.mjs';

const repo = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const playwright = createRequire(path.join(repo, 'build/uitest/x.js'))('playwright-core');
const [site, shots = path.join(repo, 'build/uitest/shots')] = process.argv.slice(2);
const FIGHTER = path.join(repo, 'tools/fixtures/fighter.json');
// Without a sample, the scenarios about full DiceCloud exports are skipped
const SAMPLE = process.env.SAMPLE || FIGHTER;
fs.mkdirSync(shots, { recursive: true });

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const server = http.createServer((request, response) => {
  const file = path.join(site, path.normalize(decodeURIComponent(new URL(request.url, 'http://x').pathname)));
  const found = fs.existsSync(file) && fs.statSync(file).isFile() ? file : path.join(site, 'index.html');
  response.writeHead(200, { 'content-type': TYPES[path.extname(found)] || 'application/octet-stream' });
  fs.createReadStream(found).pipe(response);
}).listen(0, '127.0.0.1');
await new Promise(resolve => server.on('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const engine = process.env.BROWSER || 'chromium';
const browser = await playwright[engine].launch(engine === 'chromium' ?
  { executablePath: process.env.CHROME || '/usr/bin/google-chrome' } : {});

const card = (page, name) => page.locator('.choice-card', { has: page.locator('.choice-head strong', { hasText: new RegExp(`^\\s*${name}\\s*$`) }) }).first();
const step = (page, name) => page.locator('.build-steps button', { hasText: name }).click();
async function choose(page, choice, option) {
  const box = card(page, choice);
  await box.locator('.choice-head button').click();
  const search = box.locator('.choice-options input');
  await box.locator('.option').first().waitFor();
  if (await search.count()) await search.fill(option);
  await box.getByRole('button', { name: `Choose ${option}`, exact: true }).click();
  await box.locator('.choice-picks .v-chip', { hasText: option }).first().waitFor();
}
/** The builder never lets a button hide under something else */
async function assertReachable(page) {
  const hidden = await page.evaluate(() => [...document.querySelectorAll('.build-tab button')].filter(button => {
    const box = button.getBoundingClientRect();
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    if (!box.width || y < 90 || y > innerHeight - 60 || x < 0 || x > innerWidth) return false;
    if (button.closest('.choice-options')) return false;
    const top = document.elementFromPoint(x, y);
    return top && !button.contains(top) && !button.disabled;
  }).map(button => button.textContent.trim()));
  assert.deepEqual(hidden, [], 'buttons covered by something else');
}
async function create(page, name, rules) {
  await page.goto(`${base}/character-list`);
  await page.locator('[data-id=new-character-button]').click();
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByText(rules).click();
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.locator('.build-steps').waitFor();
}

const scenarios = {
  async 'half-elf bonuses, fixed array, saved after reload'(page) {
    await create(page, 'Oberlin', '2014 rules');
    await choose(page, 'Race', 'Half-Elf');
    await choose(page, 'Half Elf Subrace', 'Aquatic Descent');
    await page.screenshot({ path: `${shots}/species.png` });
    await step(page, 'Abilities');
    await page.getByRole('button', { name: 'Your own numbers' }).click();
    await page.getByLabel(/Six numbers/).fill('12, 15, 13, 13, 16, 8');
    await page.getByRole('button', { name: 'Use these' }).click();
    const score = name => page.getByLabel(`${name} base score`);
    await score('Charisma').waitFor();
    const all = async () => Promise.all(['Strength', 'Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Charisma']
      .map(async n => Number(await score(n).inputValue())));
    await score('Charisma').selectOption('16');
    await page.waitForTimeout(500);
    assert.equal((await all())[5], 16);
    assert.deepEqual((await all()).sort((a, b) => a - b), [8, 12, 13, 13, 15, 16], 'a swap keeps the six numbers');
    await page.screenshot({ path: `${shots}/abilities.png`, fullPage: true });
    const bonuses = page.locator('.choice-card', { hasText: '+1 ASIs' }).first();
    await bonuses.locator('.choice-head button').click();
    const names = await bonuses.locator('.option .option-text > span:first-child').allTextContents();
    console.log('   half-elf +1 options:', names.map(n => n.trim()).join(', '));
    await bonuses.getByRole('button', { name: 'Choose +1 Dexterity', exact: true }).click();
    await bonuses.locator('.v-chip', { hasText: '+1 Dexterity' }).waitFor();
    await bonuses.getByRole('button', { name: 'Choose +1 Constitution', exact: true }).click();
    await bonuses.locator('.v-chip', { hasText: '+1 Constitution' }).waitFor();
    await bonuses.locator('.v-chip', { hasText: '+1 Dexterity' }).locator('.v-chip__close').click();
    await bonuses.locator('.v-chip', { hasText: '+1 Dexterity' }).waitFor({ state: 'detached' });
    // The card closes when it is full
    await bonuses.locator('.choice-head button').click();
    assert.ok(await bonuses.getByRole('button', { name: 'Choose +1 Charisma', exact: true }).isDisabled());
    await bonuses.getByRole('button', { name: 'Choose +1 Dexterity', exact: true }).click();
    await bonuses.locator('.v-chip', { hasText: '+1 Dexterity' }).waitFor();
    await page.waitForTimeout(3500);
    await page.reload();
    await page.locator('.v-tab', { hasText: 'Build' }).click();
    await step(page, 'Species');
    await card(page, 'Race').locator('.v-chip', { hasText: 'Half-Elf' }).waitFor();
    await step(page, 'Abilities');
    await score('Charisma').waitFor();
    assert.equal(Number(await score('Charisma').inputValue()), 16);
  },
  async '2024 bard: level up, spells, download'(page) {
    const start = Date.now();
    await create(page, 'Tess', '2024 rules');
    console.log(`   new character ready in ${Date.now() - start} ms`);
    await step(page, 'Class');
    await choose(page, 'Starting Class', 'Bard');
    await page.locator('.class-card select').selectOption('5');
    await page.locator('.class-card [role=status]').waitFor();
    console.log('   ', await page.locator('.class-card [role=status]').textContent());
    await assertReachable(page);
    await page.screenshot({ path: `${shots}/class.png`, fullPage: true });
    await step(page, 'Spells');
    const known = card(page, 'Bard Spells Known');
    await known.locator('.choice-head button').click();
    await known.locator('input').fill('Hypnotic');
    await known.getByRole('button', { name: 'Choose Hypnotic Pattern' }).click();
    await known.locator('.v-chip', { hasText: 'Hypnotic Pattern' }).waitFor();
    await known.locator('input').fill('');
    await page.screenshot({ path: `${shots}/spells.png`, fullPage: true });
    await page.locator('[data-id=creature-menu]').click();
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByText('Download', { exact: true }).click()]);
    await download.saveAs(`${shots}/Tess.dnd.json`);
    console.log(`    downloaded ${download.suggestedFilename()}, ${fs.statSync(`${shots}/Tess.dnd.json`).size} bytes`);
  },
  async 'open from a link, then play, on a phone'(page) {
    await page.setViewportSize({ width: 390, height: 844 });
    fs.copyFileSync(SAMPLE, `${site}/sample.json`);
    await page.goto(`${base}/open?url=${encodeURIComponent(`${base}/sample.json`)}`);
    await page.waitForURL(/\/character\//);
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${shots}/phone-play.png` });
    const { width } = await page.locator('.overview-main').first().boundingBox();
    assert.ok(width > 300, `actions are only ${width}px wide on a phone`);
    const top = async part => (await page.locator(part).first().boundingBox()).y;
    assert.ok(await top('.overview-main') < await top('.overview-side'), 'attacks come before saves and skills');
    await page.locator('.v-bottom-navigation button', { hasText: 'Build' }).click();
    await page.locator('.build-steps').waitFor();
    await page.waitForTimeout(1000);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    await page.screenshot({ path: `${shots}/phone-build.png` });
    assert.ok(wide <= 0, `the page scrolls sideways by ${wide}px`);
  },
};

scenarios['play: damage, heal, rest'] = async page => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${base}/character-list`);
  const openFile = await page.getByText('open file').boundingBox();
  assert.ok(openFile.x >= 0 && openFile.x + openFile.width <= 390, 'open file is off screen on a phone');
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${base}/open?url=${encodeURIComponent(`${base}/sample2.json`)}`);
  await page.waitForURL(/\/character\//);
  const hp = page.locator('.hp-box').first();
  const points = async () => parseInt(await hp.locator('.hp-value').textContent());
  const settles = async wanted => {
    for (let i = 0; i < 40 && await points() !== wanted; i++) await page.waitForTimeout(100);
    assert.equal(await points(), wanted);
  };
  await hp.locator('.hp-value').waitFor();
  await page.waitForTimeout(1500);
  const rest = page.locator('button', { hasText: /long rest/i }).first();
  await rest.click();
  await page.waitForTimeout(1000);
  const full = await points();
  const change = async (amount, button) => {
    await hp.click();
    const menu = page.locator('.menuable__content__active .hp-menu');
    await menu.locator('input').fill(String(amount));
    await menu.getByRole('button', { name: button }).click();
  };
  await change(10, 'Damage');
  await settles(full - 10);
  await change(3, 'Heal');
  await settles(full - 7);
  await rest.click();
  await settles(full);
  await page.waitForTimeout(500);
  assert.equal(await page.locator('.v-btn--loading').count(), 0, 'the rest button keeps spinning');
  await page.screenshot({ path: `${shots}/play.png` });
  await page.waitForTimeout(3500);
  const size = JSON.stringify(await saved(page, 'creatureProperties')).length;
  console.log(`   saved properties take ${Math.round(size / 1024)} KB of JSON`);
  await page.reload();
  await hp.locator('.hp-value').waitFor();
  await settles(full);
};

const open = async (page, file) => {
  await page.goto(`${base}/open?url=${encodeURIComponent(`${base}/${file}`)}`);
  await page.waitForURL(/\/character\//);
};

scenarios['strange files and a second tab leave saved characters alone'] = async page => {
  await open(page, 'sample2.json');
  await page.waitForTimeout(3500);
  const [original] = await saved(page, 'creatures');
  const nProps = (await saved(page, 'creatureProperties')).length;
  const second = await page.context().newPage();
  const asked = [];
  second.on('dialog', dialog => { asked.push(dialog.message()); dialog.dismiss() });
  const write = (name, data) => fs.writeFileSync(`${site}/${name}`, JSON.stringify(data));
  const sample = JSON.parse(fs.readFileSync(process.env.SAMPLE, 'utf8'));
  write('query.json', { id: 'harmless', creatures: [{ _id: { _id: { $ne: '' } } }] });
  await second.goto(`${base}/open?url=${encodeURIComponent(`${base}/query.json`)}`);
  await second.getByText(/That file is damaged/).waitFor();
  // Same id hidden behind another one
  write('hidden.json', { ...sample, id: 'other' });
  await open(second, 'hidden.json');
  assert.equal(asked.length, 1, 'replacing asks first');
  // A copy under a new id must not take the original's properties
  const text = JSON.stringify(sample);
  const copy = JSON.parse(text.split(original._id).join('copyOfTheOriginal'));
  copy.creatures[0].name = 'Copy';
  write('copy.json', copy);
  await open(second, 'copy.json');
  await second.waitForTimeout(4000);
  assert.equal(asked.length, 1);
  // The first tab knows nothing of the copy unless told; closing it must not lose it
  await page.goto(`${base}/character-list`);
  await page.getByText('Copy').first().waitFor();
  await page.reload();
  await page.waitForTimeout(1500);
  assert.deepEqual((await saved(page, 'creatures')).map(c => c.name).sort(), ['Copy', original.name].sort());
  const props = await saved(page, 'creatureProperties');
  assert.equal(props.filter(p => p.root.id === original._id).length, nProps);
  assert.equal(props.filter(p => p.root.id === 'copyOfTheOriginal').length, nProps);
};

scenarios['dice roll across the screen and land on the result'] = async page => {
  await open(page, 'sample2.json');
  await page.locator('.hp-box').first().waitFor();
  const tray = page.locator('.dice-tray');
  await page.waitForTimeout(1500);
  assert.equal(await tray.isVisible(), false, 'old rolls do not roll again');
  await page.getByTitle('Show the whole log').click();
  const input = page.locator('.log-bubble-content input');
  const roll = async text => { await input.fill(text); await input.press('Enter') };
  await roll('1d4 + 1d6 + 1d8 + 1d10 + 1d12 + 1d20 + 1d100');
  await tray.waitFor();
  assert.equal(await tray.getAttribute('data-landed'), 'false');
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${shots}/dice-rolling.png` });
  await page.locator('.dice-tray[data-landed=true]').waitFor();
  const values = (await tray.getAttribute('data-dice')).split(' ').map(d => Number(d.split(':')[1]));
  assert.equal(values.length, 7);
  const total = Number(await tray.locator('strong').last().textContent());
  assert.equal(values.reduce((a, b) => a + b), total);
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${shots}/dice-landed.png` });
  await tray.waitFor({ state: 'hidden' });
  await page.getByTitle('Turn dice animations off').click();
  await roll('1d20');
  await page.waitForTimeout(600);
  assert.equal(await tray.isVisible(), false);
};

scenarios['cleared storage does not empty an open page'] = async page => {
  await open(page, 'sample2.json');
  await page.waitForTimeout(3500);
  const second = await page.context().newPage();
  await second.goto(`${base}/character-list`);
  await second.evaluate(() => localStorage.clear());
  await page.waitForTimeout(500);
  assert.ok(await page.locator('.hp-box').count(), 'the character is still open');
};

scenarios['characters saved by the version before are kept'] = async page => {
  const sample = JSON.parse(fs.readFileSync(process.env.SAMPLE, 'utf8'));
  sample.creatures[0].owner = 'localUser00000001';
  // It saved whole documents
  await page.route('**/empty', route => route.fulfill({ contentType: 'text/html', body: '' }));
  await page.goto(`${base}/empty`);
  await page.evaluate(data => {
    localStorage.clear();
    for (const key of ['creatures', 'creatureProperties', 'creatureVariables', 'experiences', 'creatureLogs']) {
      localStorage.setItem(`dicecloud-static:${key}`, JSON.stringify([data[key] || []].flat()));
    }
  }, sample);
  await page.goto(`${base}/character-list`);
  await page.getByText(sample.creatures[0].name).first().click();
  await page.locator('.hp-box').first().waitFor();
  await page.waitForTimeout(3500);
  assert.equal((await saved(page, 'creatureProperties')).length, sample.creatureProperties.filter(p => !p.removed).length);
  const old = await page.evaluate(() => new Promise(resolve => {
    indexedDB.open('dicecloud-static-old').onsuccess = event => {
      event.target.result.transaction('texts').objectStore('texts').get('creatureProperties')
        .onsuccess = found => resolve(JSON.parse(found.target.result).length);
    };
  }));
  assert.equal(old, sample.creatureProperties.length);
};

scenarios['two quick clicks keep one way to set scores'] = async page => {
  await create(page, 'Quick', '2024 rules');
  await step(page, 'Abilities');
  await page.evaluate(() => ['Point buy', 'Standard array'].forEach(text =>
    [...document.querySelectorAll('.score-methods button')].find(b => b.textContent.trim() === text).click()));
  await page.getByLabel('Strength base score').waitFor();
  await page.waitForTimeout(1500);
  assert.equal(await page.locator('.score-table').count(), 1);
};

// `fighter.json`: 2024 Human Soldier Fighter 1, 5 of 14 HP, no hit die or Inspiration left
scenarios['a fighter rolls with bonuses, uses Second Wind and rests'] = async page => {
  await open(page, 'fighter.json');
  await page.locator('.hp-box .hp-value').first().waitFor();
  await page.waitForTimeout(1500);
  const row = name => page.locator('text=' + name).first().locator('xpath=ancestor::*[.//button][1]');
  await row('Athletics').locator('button').first().click();
  await page.locator('.action-dialog .v-select__selection', { hasText: 'Athletics' }).waitFor();
  await page.getByText('Roll', { exact: true }).last().click();
  await page.getByText(/\+\s?5/).last().waitFor();
  await page.locator('.log-bubble', { hasText: 'Athletics' }).waitFor();
  const resource = async name => (await row(name).innerText()).match(/(\d+)\s*\/\s*(\d+)/)?.slice(1).join('/');
  const becomes = async (name, wanted) => {
    for (let i = 0; i < 60 && await resource(name) !== wanted; i++) await page.waitForTimeout(100);
    assert.equal(await resource(name), wanted, name);
  };
  await becomes('Second Wind Uses', '2/2');
  const hp = async () => parseInt(await page.locator('.hp-box .hp-value').first().textContent());
  assert.equal(await hp(), 5);
  await page.getByRole('button', { name: 'Use', exact: true }).first().click();
  await becomes('Second Wind Uses', '1/2');
  assert.ok(await hp() > 5, 'Second Wind heals');
  await page.locator('button', { hasText: /short rest/i }).first().click();
  await becomes('Second Wind Uses', '2/2');
  assert.equal(await resource('d10 Hit Dice'), '0/1');
  await page.locator('button', { hasText: /long rest/i }).first().click();
  await becomes('d10 Hit Dice', '1/1');
  await becomes('Heroic Inspiration', '1/1');
  assert.equal(await hp(), 14);
  await page.screenshot({ path: `${shots}/fighter.png` });
};

scenarios['a short rest spends hit dice to heal'] = async page => {
  await open(page, 'fighter.json');
  const hp = page.locator('.hp-box').first();
  const points = async () => parseInt(await hp.locator('.hp-value').textContent());
  const dice = page.locator('.resource-row', { hasText: 'd10 Hit Dice' }).first().locator('.resource-value');
  const rest = name => page.locator('button', { hasText: name }).first().click();
  await hp.waitFor();
  await page.waitForTimeout(1500);
  // No hit dice left: no question
  await rest(/short rest/i);
  await page.waitForTimeout(1000);
  assert.equal(await page.locator('.hit-die-input').count(), 0);
  await rest(/long rest/i);
  await dice.filter({ hasText: '1/1' }).waitFor();
  await hp.click();
  const menu = page.locator('.menuable__content__active .hp-menu');
  await menu.locator('input').fill('12');
  await menu.getByRole('button', { name: 'Damage' }).click();
  await page.locator('.hp-box .hp-value', { hasText: /^\s*2\b/ }).first().waitFor();
  await rest(/short rest/i);
  await page.getByText('2 of 14 hit points').waitFor();
  await page.screenshot({ path: `${shots}/hit-dice.png` });
  await page.locator('[data-id=finish-rest]').click();
  await page.getByRole('button', { name: 'Done' }).click();
  await page.waitForTimeout(800);
  assert.equal(await points(), 2, 'no die, no healing');
  await rest(/short rest/i);
  await page.locator('[data-id=roll-hit-die-d10]').click();
  await page.getByRole('button', { name: 'Done' }).click();
  await dice.filter({ hasText: '0/1' }).waitFor();
  assert.ok(await points() > 2, 'the die heals');
  assert.equal(await page.locator('.v-btn--loading').count(), 0);
};

scenarios['a javelin can be thrown without choosing it first'] = async page => {
  const fighter = JSON.parse(fs.readFileSync(FIGHTER, 'utf8'));
  const equip = nodes => nodes.forEach(node => {
    if (node.name === 'Javelin' && node.children?.length) node.set = { ...node.set, equipped: true };
    equip(node.children || []);
  });
  equip(fighter.sheet);
  fs.writeFileSync(`${site}/javelin.json`, JSON.stringify(fighter));
  await open(page, 'javelin.json');
  const row = page.locator('.action-row', { has: page.getByText('Javelin (Throwing)', { exact: true }) }).first();
  await row.waitFor();
  await page.waitForTimeout(3500);
  const left = async () => (await saved(page, 'creatureProperties')).find(p => p.type === 'item' && p.name === 'Javelin').quantity;
  const before = await left();
  await row.locator('button').first().click();
  await page.getByText('Roll', { exact: true }).last().click();
  await page.getByRole('button', { name: 'Done' }).click();
  await page.locator('.log-bubble', { hasText: 'Javelin' }).waitFor();
  await page.waitForTimeout(4000);
  assert.equal(await left(), before - 1);
};

scenarios['pages about accounts say they are not available'] = async page => {
  for (const place of ['account', 'sign-in', 'register', 'verify-email/x']) {
    await page.goto(`${base}/${place}`);
    await page.getByText(/not available in this version/).waitFor();
  }
  await page.goto(`${base}/about`);
  await page.waitForTimeout(500);
  assert.equal(await page.getByText(/not available in this version/).count(), 0);
};

scenarios['a 2024 background raises different abilities'] = async page => {
  await create(page, 'Sol', '2024 rules');
  await step(page, 'Background');
  await choose(page, 'Background', 'Soldier');
  await step(page, 'Abilities');
  const bonus = page.locator('.choice-card', { hasText: /Background Ability Score/i }).first();
  await bonus.locator('.choice-head button').click();
  await bonus.getByRole('button', { name: 'Choose +2 Strength', exact: true }).click();
  await bonus.locator('.v-chip', { hasText: '+2 Strength' }).waitFor();
  assert.ok(await bonus.getByRole('button', { name: 'Choose +1 Strength', exact: true }).isDisabled());
  assert.ok(await bonus.getByRole('button', { name: 'Choose +1 Dexterity', exact: true }).isEnabled());
};

fs.copyFileSync(SAMPLE, `${site}/sample2.json`);
fs.copyFileSync(FIGHTER, `${site}/fighter.json`);
if (!process.env.SAMPLE) {
  delete scenarios['strange files and a second tab leave saved characters alone'];
  delete scenarios['characters saved by the version before are kept'];
}
// Each scenario has its own storage, so they can run side by side
const tests = process.env.STORAGE_TESTS ? storageTests({ site, base, open, FIGHTER }) : scenarios;
async function run([name, scenario]) {
  const viewport = engine === 'webkit' && process.env.STORAGE_TESTS ?
    { width: 390, height: 844 } : { width: 1280, height: 800 };
  const context = await browser.newContext({ viewport, acceptDownloads: true });
  const page = await context.newPage();
  page.setDefaultTimeout(45_000);
  const problems = [];
  page.on('pageerror', error => problems.push(error.message));
  // Chrome's remark about a Meteor package, and Meteor looking for a server
  page.on('console', message => message.type() === 'error' && !/unload is not allowed|sockjs/.test(message.text()) && problems.push(message.text()));
  let failure;
  try {
    await scenario(page);
    assert.ok(!problems.some(message => /User not found|tier\.characterSlots/.test(message)),
      'The character list tried to look up an unavailable account');
  } catch (error) {
    failure = error;
    await page.screenshot({ path: `${shots}/failed-${name.replace(/\W+/g, '-')}.png` }).catch(() => {});
  }
  await context.close();
  if (failure) console.log(`FAILED ${name}\n${failure.message}`);
  if (problems.length) console.log(`console errors in ${name}:\n  ${[...new Set(problems)].slice(0, 5).map(p => p.slice(0, 300)).join('\n  ')}`);
  return !failure;
}
const entries = Object.entries(tests).filter(([name]) => !process.env.MATCH || new RegExp(process.env.MATCH).test(name));
assert.ok(entries.length, 'No matching scenarios');
const results = [];
for (let i = 0; i < entries.length; i += 3) {
  results.push(...await Promise.all(entries.slice(i, i + 3).map(run)));
}
console.log(engine, results.filter(Boolean).length, 'of', results.length, 'passed');
await browser.close();
server.close();
process.exit(results.every(Boolean) ? 0 : 1);
