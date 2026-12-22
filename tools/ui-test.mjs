// Drives the built site in Chrome the way a player would.
// Usage: node tools/ui-test.mjs SITE_DIR [screenshotDir]   (site built with an empty path prefix)
// Needs: npm i --prefix build/uitest playwright-core@1.52.0; CHROME=path to Chrome
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const repo = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = createRequire(path.join(repo, 'build/uitest/x.js'))('playwright-core');
const [site, shots = path.join(repo, 'build/uitest/shots')] = process.argv.slice(2);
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
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });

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
    fs.copyFileSync(process.env.SAMPLE, `${site}/sample.json`);
    await page.goto(`${base}/open?url=${encodeURIComponent(`${base}/sample.json`)}`);
    await page.waitForURL(/\/character\//);
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${shots}/phone-play.png` });
    const { width } = await page.locator('.overview-main').first().boundingBox();
    assert.ok(width > 300, `actions are only ${width}px wide on a phone`);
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
  const rest = page.locator('button', { hasText: /long rest/i }).first();
  await rest.click();
  await settles(full);
  await page.waitForTimeout(500);
  assert.equal(await page.locator('.v-btn--loading').count(), 0, 'the rest button keeps spinning');
  await page.screenshot({ path: `${shots}/play.png` });
  await page.waitForTimeout(3500);
  const size = await page.evaluate(() => Object.values(localStorage).reduce((sum, text) => sum + text.length, 0));
  console.log(`   one character takes ${Math.round(size / 1024)} KB of browser storage`);
  await page.reload();
  await hp.locator('.hp-value').waitFor();
  await settles(full);
};

fs.copyFileSync(process.env.SAMPLE, `${site}/sample2.json`);
// Each scenario has its own storage, so they can run side by side
const results = await Promise.all(Object.entries(scenarios).map(async ([name, scenario]) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true });
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  const problems = [];
  page.on('pageerror', error => problems.push(error.message));
  // Chrome's remark about a Meteor package, and Meteor looking for a server
  page.on('console', message => message.type() === 'error' && !/unload is not allowed|sockjs/.test(message.text()) && problems.push(message.text()));
  let failure;
  try {
    await scenario(page);
  } catch (error) {
    failure = error;
    await page.screenshot({ path: `${shots}/failed-${name.replace(/\W+/g, '-')}.png` }).catch(() => {});
  }
  await context.close();
  if (failure) console.log(`FAILED ${name}\n${failure.message}`);
  if (problems.length) console.log(`console errors in ${name}:\n  ${[...new Set(problems)].slice(0, 5).map(p => p.slice(0, 300)).join('\n  ')}`);
  return !failure;
}));
await browser.close();
server.close();
process.exit(results.every(Boolean) ? 0 : 1);
