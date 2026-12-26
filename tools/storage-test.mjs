// Run with STORAGE_TESTS=1 node tools/ui-test.mjs build/site
import assert from 'node:assert/strict';
import fs from 'node:fs';

export const saved = (page, key) => page.evaluate(async k => {
  const name = 'dicecloud-characters';
  if (!(await indexedDB.databases()).some(db => db.name === name)) {
    return JSON.parse(localStorage.getItem('dicecloud-static:' + k) || '[]');
  }
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const read = db.transaction('characters').objectStore('characters').getAll();
      read.onerror = () => reject(read.error);
      read.onsuccess = () => resolve(read.result.flatMap(r => r.text ? JSON.parse(r.text)[k] : []));
      db.close();
    };
  });
}, key);

export function storageTests({ site, base, open, FIGHTER }) {
  // On phones the hidden navigation drawer also lists the characters.
  const character = (page, name) => page.getByText(name, { exact: true }).filter({ visible: true }).first();
  const copy = JSON.parse(fs.readFileSync(FIGHTER));
  copy.name = 'Replacement';
  copy.sheet[0].full.description.text = 'X'.repeat(65536);
  copy.experiences[0].name = 'New experience';
  fs.writeFileSync(site + '/replacement.json', JSON.stringify(copy));
  const wait = async page => {
    await page.locator('.hp-value').first().waitFor();
    await page.waitForTimeout(3500);
  };
  const start = async page => {
    await open(page, 'fighter.json');
    await wait(page);
    const alerts = [];
    page.on('dialog', async d => {
      if (d.type() === 'alert') alerts.push(d.message());
      await d.accept();
    });
    return alerts;
  };
  async function check(page, expected) {
    const creature = (await saved(page, 'creatures')).find(c => c._id === copy.id);
    const prop = (await saved(page, 'creatureProperties')).find(p => p._id === copy.sheet[0].id);
    const xp = (await saved(page, 'experiences')).find(e => e.creatureId === copy.id);
    assert.equal(creature.name, expected);
    assert.equal(prop.description.text === copy.sheet[0].full.description.text, expected === copy.name);
    assert.equal(xp.name === 'New experience', expected === copy.name);
  }
  const tests = {};
  for (const mode of ['missing', 'refused']) {
    tests['private window with IndexedDB ' + mode] = async page => {
      const alerts = await start(page);
      const backup = {};
      for (const key of ['creatures', 'creatureProperties', 'experiences']) backup[key] = await saved(page, key);
      await page.evaluate(backup => {
        for (const [key, docs] of Object.entries(backup)) localStorage.setItem('dicecloud-static:' + key, JSON.stringify(docs));
      }, backup);
      await page.addInitScript(mode => {
        if (mode === 'missing') Object.defineProperty(window, 'indexedDB', { value: undefined });
        else IDBFactory.prototype.open = () => { throw new DOMException('Refused', 'SecurityError'); };
      }, mode);
      await page.goto(base + '/character-list');
      await page.getByText('open file').first().waitFor();
      assert.match(alerts.join(' '), /not be saved/i);
      assert.ok(await page.getByText('Cliff', { exact: true }).count(), 'legacy character missing');
      await character(page, 'Cliff').click();
      await wait(page);
      assert.equal(await page.locator('.hp-value').first().innerText(), '5/14');
      await open(page, 'replacement.json');
      await wait(page);
      const reader = await page.context().newPage();
      await reader.goto(base + '/fighter.json');
      await check(reader, 'Cliff');
    };
  }
  tests['storage cleared while playing'] = async page => {
    const alerts = await start(page);
    await page.evaluate(() => new Promise((resolve, reject) => {
      localStorage.clear();
      const request = indexedDB.deleteDatabase('dicecloud-characters');
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    }));
    assert.equal(await page.locator('.hp-value').first().innerText(), '5/14');
    assert.match(alerts.join(' '), /not be saved/i);
    await page.locator('[data-id=creature-menu]').click();
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByText('Download', { exact: true }).click()]);
    assert.equal(JSON.parse(fs.readFileSync(await download.path())).name, 'Cliff');
  };
  tests['reload as soon as damage appears'] = async page => {
    await start(page);
    await page.locator('.hp-box').first().click();
    const menu = page.locator('.menuable__content__active .hp-menu');
    await menu.locator('input').fill('1');
    await menu.getByRole('button', { name: 'Damage' }).click();
    await page.waitForFunction(() => parseInt(document.querySelector('.hp-value')?.textContent) === 4);
    await page.reload();
    await wait(page);
    assert.equal(await page.locator('.hp-value').first().innerText(), '4/14');
  };
  tests['full localStorage during replacement'] = async page => {
    await start(page);
    await page.evaluate(() => localStorage.setItem('pad', 'x'.repeat(5242880 - 8192 -
      Object.keys(localStorage).reduce((n, k) => n + k.length + localStorage.getItem(k).length, 0))));
    await open(page, 'replacement.json');
    await wait(page);
    await page.reload();
    await wait(page);
    await check(page, copy.name);
  };
  for (const mode of ['quota', 'interrupt']) {
    tests[mode + ' during character write'] = async page => {
      const alerts = await start(page);
      await page.addInitScript(mode => {
        const put = IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put = function (...args) {
          if (this.name !== 'characters' || !args[0].text.includes('Replacement')) return put.apply(this, args);
          if (mode === 'quota') throw new DOMException('Full', 'QuotaExceededError');
          const write = put.apply(this, args);
          window.alert = () => {}; // The interrupted page cannot display a dialog.
          this.transaction.abort();
          window.interrupted = true;
          return write;
        };
      }, mode);
      await open(page, 'replacement.json');
      if (mode === 'quota') {
        await wait(page);
        assert.match(alerts.join(' '), /Replacement.*not saved/i);
      } else {
        await page.waitForFunction(() => window.interrupted);
      }
      await page.reload();
      await wait(page);
      await check(page, 'Cliff');
    };
  }
  tests['a second tab sees a complete replacement'] = async page => {
    await start(page);
    await page.goto(base + '/character-list');
    await character(page, 'Cliff').waitFor();
    const second = await page.context().newPage();
    second.on('dialog', d => d.accept());
    await open(second, 'replacement.json');
    await wait(second);
    await character(page, copy.name).waitFor();
    await check(page, copy.name);
  };
  tests['simultaneous imports sharing property IDs'] = async page => {
    const second = await page.context().newPage();
    const messages = [];
    for (const tab of [page, second]) {
      tab.on('dialog', d => { messages.push(d.message()); return d.accept(); });
      await tab.addInitScript(() => {
        Object.defineProperty(BroadcastChannel.prototype, 'onmessage', { set() {} });
      });
      await tab.goto(base + '/character-list');
      await tab.getByText('open file').first().waitFor();
    }
    const other = JSON.stringify(copy).replaceAll(copy.id, 'otherId');
    const load = (tab, text) => tab.evaluate(text =>
      window.require('/imports/client/static/characterFiles.js').importCharacterText(text), text);
    await Promise.all([load(page, fs.readFileSync(FIGHTER, 'utf8')), load(second, other)]);
    await page.waitForTimeout(3500);
    const docs = await saved(page, 'creatures');
    assert.equal(docs.length, 1);
    assert.match(messages.join(' '), /not saved/i);
    await page.goto(base + '/character-list');
    await character(page, docs[0].name).waitFor();
  };
  for (const stale of [false, true]) {
    tests['backup reuses IDs with a ' + (stale ? 'stale' : 'live') + ' tab'] = async page => {
      const alerts = await start(page);
      const backup = { users: await page.evaluate(() => JSON.parse(localStorage.getItem('dicecloud-static:users'))) };
      for (const key of ['creatures', 'creatureProperties', 'experiences']) backup[key] = await saved(page, key);
      const n = backup.creatureProperties.length;
      backup.creatures[0].name = 'Other';
      const text = JSON.stringify(backup).replaceAll(copy.id, 'replacementId');
      const file = 'backup-' + stale + '.json';
      fs.writeFileSync(site + '/' + file, text);
      if (stale) await page.addInitScript(() => {
        Object.defineProperty(BroadcastChannel.prototype, 'onmessage', { set() {} });
      });
      await page.goto(base + '/character-list');
      await character(page, 'Cliff').waitFor();
      const second = await page.context().newPage();
      second.on('dialog', d => d.accept());
      await open(second, file);
      if (stale) {
        await wait(second);
        await page.evaluate(() => {
          const { creatures } = window.require('/imports/client/static/staticData.js').persistedCollections;
          creatures._collection.update({}, { $set: { name: 'Late edit' } });
        });
      } else await character(page, 'Other').waitFor();
      await page.waitForTimeout(3500);
      assert.deepEqual((await saved(page, 'creatures')).map(c => c.name), ['Other']);
      const props = await saved(page, 'creatureProperties');
      assert.equal(props.length, n);
      assert.ok(props.every(p => p.root.id === 'replacementId'));
      if (stale) assert.match(alerts.join(' '), /Late edit.*not saved/i);
      await page.reload();
      await character(page, 'Other').waitFor();
    };
  }
  async function delayCompletion(page) {
    await page.evaluate(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (...args) {
        if (this.name === 'characters' && !window.finishSave) {
          window.finishSave = this.transaction.oncomplete;
          this.transaction.oncomplete = null;
        }
        return put.apply(this, args);
      };
    });
  }
  tests['refresh after a pending save'] = async page => {
    await start(page);
    await page.goto(base + '/character-list');
    await character(page, 'Cliff').waitFor();
    await page.waitForTimeout(1500);
    await delayCompletion(page);
    await page.evaluate(() => {
      const { creatures } = window.require('/imports/client/static/staticData.js').persistedCollections;
      creatures._collection.update({}, { $set: { name: 'Renamed' } });
    });
    await page.waitForFunction(() => !!window.finishSave);
    const second = await page.context().newPage();
    fs.writeFileSync(site + '/another.json', JSON.stringify(copy).replaceAll(copy.id, 'anotherId'));
    await open(second, 'another.json');
    await wait(second);
    assert.equal((await saved(second, 'creatures')).length, 2);
    await page.evaluate(() => window.finishSave());
    await character(page, copy.name).waitFor({ timeout: 5000 });
  };
  tests['revert while a transaction is pending'] = async page => {
    await start(page);
    await delayCompletion(page);
    for (const name of ['Temporary', 'Cliff']) {
      await page.evaluate(name => {
        const { creatures } = window.require('/imports/client/static/staticData.js').persistedCollections;
        creatures._collection.update({}, { $set: { name } });
      }, name);
      await page.waitForTimeout(1500);
    }
    // Reload without delivering the outstanding transaction's callback.
    await page.reload();
    await wait(page);
    await check(page, 'Cliff');
  };
  tests['first legacy save during startup'] = async page => {
    const alerts = await start(page);
    const backup = {};
    for (const key of ['creatures', 'creatureProperties', 'experiences']) backup[key] = await saved(page, key);
    const old = await page.context().newPage();
    await old.goto(base + '/fighter.json');
    await page.goto('about:blank');
    await old.evaluate(async data => {
      await new Promise((resolve, reject) => {
        const drop = indexedDB.deleteDatabase('dicecloud-characters');
        drop.onsuccess = resolve;
        drop.onerror = () => reject(drop.error);
      });
      localStorage.clear();
      window.addEventListener('storage', e => {
        if (e.key !== 'starting') return;
        setTimeout(() => {
          for (const [k, docs] of Object.entries(data)) localStorage.setItem('dicecloud-static:' + k, JSON.stringify(docs));
        }, 500);
      });
    }, backup);
    await page.addInitScript(() => {
      const get = Storage.prototype.getItem;
      Storage.prototype.getItem = function (key) {
        if (key === 'dicecloud-static:users') localStorage.setItem('starting', 'yes');
        return get.call(this, key);
      };
    });
    await page.goto(base + '/character-list');
    await page.getByText('open file').first().waitFor();
    await old.waitForFunction(() => !!localStorage.getItem('dicecloud-static:creatures'));
    assert.match(alerts.join(' '), /older tab/i);
    assert.equal(await old.evaluate(async () =>
      (await indexedDB.databases()).some(db => db.name === 'dicecloud-characters')), false);
    await page.reload();
    await character(page, 'Cliff').waitFor();
    await check(page, 'Cliff');
  };
  for (const mode of ['fighter', 'large backup', 'interrupted backup']) {
    tests['migrate ' + mode + ' with an older tab'] = async page => {
      const alerts = await start(page);
      const backup = {};
      for (const key of ['creatures', 'creatureProperties', 'experiences']) backup[key] = await saved(page, key);
      if (mode !== 'fighter') {
        backup.creatures.push({ ...backup.creatures[0], _id: 'other', name: 'Other' });
        backup.experiences.push({ ...backup.experiences[0], _id: 'more', creatureId: 'other' });
        backup.creatureProperties.push({
          _id: 'note', root: { id: 'other', collection: 'creatures' }, type: 'note',
          description: { text: 'A'.repeat(3 * 1024 * 1024) },
        });
      }
      const old = await page.context().newPage();
      await old.route('**/empty', r => r.fulfill({ contentType: 'text/html', body: '' }));
      await old.goto(base + '/empty');
      await page.goto('about:blank');
      await old.evaluate(async backup => {
        await new Promise((resolve, reject) => {
          const drop = indexedDB.deleteDatabase('dicecloud-characters');
          drop.onsuccess = resolve;
          drop.onerror = () => reject(drop.error);
        });
        localStorage.clear();
        for (const [key, docs] of Object.entries(backup)) {
          const name = 'dicecloud-static:' + key;
          const json = JSON.stringify(docs);
          try {
            localStorage.setItem(name, json);
          } catch (error) {
            if (error.name !== 'QuotaExceededError') throw error;
            // WebKit charges 2 bytes per character for the whole string when
            // it contains Unicode. Seed the same 3 MiB note using ASCII JSON.
            const ascii = json.replace(/[^\x00-\x7f]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
            localStorage.setItem(name, atob(btoa(ascii)));
            if (JSON.stringify(JSON.parse(localStorage.getItem(name))) !== json) throw error;
          }
        }
      }, backup);
      if (mode === 'large backup') {
        await page.addInitScript(() => {
          // Simulate a legacy write between the quiet window and IDB upgrade.
          const open = IDBFactory.prototype.open;
          IDBFactory.prototype.open = function (name, ...args) {
            if (name === 'dicecloud-characters' && !sessionStorage.lateWrite) {
              sessionStorage.lateWrite = 'yes';
              localStorage.setItem('dicecloud-static:experiences', '[]');
            }
            return open.call(this, name, ...args);
          };
        });
      }
      if (mode === 'interrupted backup') {
        await page.addInitScript(() => {
          const add = IDBObjectStore.prototype.add;
          IDBObjectStore.prototype.add = function (...args) {
            const write = add.apply(this, args);
            if (this.name === 'characters' && !sessionStorage.interrupted) {
              sessionStorage.interrupted = 'yes';
              this.transaction.abort();
            }
            return write;
          };
        });
      }
      if (mode === 'fighter') {
        await old.evaluate(() => {
          const key = 'dicecloud-static:experiences';
          const xp = localStorage.getItem(key);
          window.addEventListener('storage', event => {
            if (event.key !== 'migrating') return;
            setTimeout(() => localStorage.setItem(key, '[]'), 1500);
            setTimeout(() => localStorage.setItem(key, xp), 5500);
          });
        });
        await page.addInitScript(() => {
          const get = Storage.prototype.getItem;
          Storage.prototype.getItem = function (key) {
            if (key === 'dicecloud-static:creatures') localStorage.setItem('migrating', 'yes');
            return get.call(this, key);
          };
        });
      }
      await page.goto(base + '/character-list');
      await character(page, 'Cliff').waitFor();
      if (mode === 'fighter') {
        await old.waitForFunction(() => JSON.parse(localStorage.getItem('dicecloud-static:experiences')).length);
        assert.equal(await old.evaluate(async () =>
          (await indexedDB.databases()).some(db => db.name === 'dicecloud-characters')), false);
        assert.match(alerts.join(' '), /older tab/i);
        await page.reload();
        await character(page, 'Cliff').waitFor();
      }
      if (mode === 'interrupted backup') {
        assert.match(alerts.join(' '), /not be saved/i);
        const warnings = alerts.length;
        await character(page, 'Other').waitFor();
        await page.reload();
        await character(page, 'Other').waitFor();
        assert.equal(alerts.length, warnings, 'Migration should succeed on retry');
        assert.ok(await page.evaluate(async () => (await indexedDB.databases())
          .some(db => db.name === 'dicecloud-characters' && db.version === 1)));
      }
      await page.waitForTimeout(3500);
      assert.equal((await saved(page, 'creatureProperties')).length, backup.creatureProperties.length);
      if (mode !== 'fighter') {
        assert.equal((await saved(page, 'creatureProperties')).find(p => p._id === 'note').description.text.length, 3 * 1024 * 1024);
        assert.equal((await saved(page, 'experiences')).length, 2);
      }
      await old.evaluate(() => {
        for (const k of ['creatures', 'creatureProperties', 'experiences']) localStorage.setItem('dicecloud-static:' + k, '[]');
      });
      await page.waitForTimeout(500);
      assert.match(alerts.join(' '), /older tab/i);
      await page.reload();
      await check(page, 'Cliff');
      await character(page, 'Cliff').click();
      await wait(page);
      assert.equal(await page.locator('.hp-value').first().innerText(), '5/14');
    };
  }
  return tests;
}
