// Builds and edits real characters through the CLI. Run: node --test cli/test.mjs
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const cli = path.join(path.dirname(fileURLToPath(import.meta.url)), 'dnd.mjs');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dnd-test-'));
after(() => fs.rmSync(dir, { recursive: true }));

const run = (...args) => new Promise(resolve => execFile(process.execPath, [cli, ...args],
  { timeout: 30_000, maxBuffer: 1 << 26 },
  (error, stdout, stderr) => resolve({ status: error ? error.code : 0, stdout, stderr })));
async function ok(...args) {
  const result = await run(...args);
  assert.equal(result.status, 0, `dnd ${args.join(' ')}\n${result.stderr}`);
  return result.stdout;
}
async function refused(pattern, file, ...args) {
  const before = fs.readFileSync(file, 'utf8');
  const [command, ...rest] = args;
  const { status, stderr } = await run(command, file, ...rest);
  assert.equal(status, 1);
  assert.match(stderr, pattern);
  assert.equal(fs.readFileSync(file, 'utf8'), before, 'a refused edit must not change the file');
}
const show = async file => JSON.parse(await ok('show', file, '--json'));

describe('dnd', { concurrency: 3 }, () => {
  test('editing a backup cannot discard other characters', async () => {
    const file = path.join(dir, 'party.json');
    const creatures = ['Ada', 'Ben'].map(name => ({ _id: name, name, type: 'pc' }));
    fs.writeFileSync(file, JSON.stringify({ creatures, creatureProperties: [] }));
    await refused(/multiple characters/i, file, 'edit', 'name=Cliff');
  });

for (const [rules, species, background] of [['2024', 'Elf', 'Acolyte'], ['2014', 'Half-Elf', 'Acolyte']]) {
  test(`build a level 5 bard, ${rules} rules`, async () => {
    const file = path.join(dir, `bard${rules}.json`);
    await ok('new', file, '--name', 'Tess', '--rules', rules);
    const choices = JSON.parse(await ok('choices', file, '--json'));
    const named = name => choices.find(c => c.name === name);
    assert.equal(named('Starting Class').status, 'todo');
    await ok('pick', file, 'Starting Class', 'Bard');
    await ok('pick', file, rules === '2024' ? 'Species' : 'Race', species);
    await ok('pick', file, 'Background', background);
    await ok('scores', file, '--method', '12,15,13,13,16,8');
    await refused(/Use each of/, file, 'scores', 'Charisma=12');
    await ok('scores', file, 'Strength=8', 'Dexterity=13', 'Constitution=15', 'Intelligence=12', 'Wisdom=13', 'Charisma=16');
    await ok('pick', file, 'Bard Spells Known', 'Healing Word');
    await refused(/Already picked/, file, 'pick', 'Bard Spells Known', 'Healing Word');
    // A level 1 bard has no level 3 slots
    await refused(/No option/, file, 'pick', 'Bard Spells Known', 'Hypnotic Pattern');
    await ok('level', file, 'Bard', '5');
    const high = await show(file);
    assert.deepEqual(high.classes, [{ name: 'Bard', level: 5 }]);
    assert.equal(high.proficiencyBonus, 3);
    assert.ok(high.hitPoints > 20);
    assert.deepEqual(high.errors, []);
    await ok('pick', file, 'Bard Spells Known', 'Hypnotic Pattern');
    // Going down takes back what the higher levels gave
    await ok('level', file, 'Bard', '1');
    const low = await show(file);
    assert.equal(low.classes[0].level, 1);
    assert.equal(low.proficiencyBonus, 2);
    // Changing an earlier choice keeps the others
    await ok('pick', file, rules === '2024' ? 'Species' : 'Race', 'Dragonborn');
    const changed = await show(file);
    assert.ok(changed.spells.some(s => s.name === 'Healing Word'));
    assert.equal(changed.classes[0].name, 'Bard');
  });
}

test('point buy counts and limits points', async () => {
  const file = path.join(dir, 'pointbuy.json');
  await ok('new', file, '--name', 'Points');
  await ok('scores', file, '--method', 'pointbuy');
  const scores = async () => JSON.parse(await ok('choices', file, '--json')).find(c => c.kind === 'scores');
  assert.equal((await scores()).pointsLeft, 27);
  await ok('scores', file, 'Charisma=15', 'Dexterity=14');
  assert.equal((await scores()).pointsLeft, 11);
  await refused(/must be from/, file, 'scores', 'Charisma=18');
});

test('a half-elf raises three different abilities', async () => {
  const file = path.join(dir, 'halfelf.json');
  await ok('new', file, '--name', 'Oberlin', '--rules', '2014');
  await ok('scores', file, '--method', 'standard');
  await ok('pick', file, 'Race', 'Half-Elf');
  await ok('pick', file, 'Half Elf Subrace', 'Aquatic Descent');
  await refused(/Already raised/, file, 'pick', '+1 ASIs', '+1 Charisma');
  await ok('pick', file, '+1 ASIs', '+1 Dexterity', '+1 Constitution');
  await refused(/No picks left/, file, 'pick', '+1 ASIs', '+1 Wisdom');
});

test('a file survives being read and written again', async () => {
  const file = path.join(dir, 'again.json');
  await ok('new', file, '--name', 'Ünï');
  await ok('pick', file, 'Starting Class', 'Wizard');
  const copy = path.join(dir, 'copy.json');
  await ok('convert', file, copy);
  assert.equal(fs.readFileSync(copy, 'utf8'), fs.readFileSync(file, 'utf8'));
});

test('spell levels follow the class, not only the spell slots', async () => {
  const file = path.join(dir, 'warlock.json');
  await ok('new', file, '--name', 'Pact');
  await ok('pick', file, 'Starting Class', 'Warlock');
  await ok('level', file, 'Warlock', '11');
  const choices = JSON.parse(await ok('choices', file, '--json'));
  const arcanum = choices.find(c => /Arcanum.*6/.test(c.name));
  // Pact slots stop at level 5
  const options = JSON.parse(await ok('options', file, arcanum.id, '--json'));
  assert.ok(options.length > 0 && options.every(o => o.level === 6), 'a level 6 arcanum');
  await ok('pick', file, arcanum.id, options[0].id);
});

test('a damaged file is refused', async () => {
  const good = path.join(dir, 'good.json');
  await ok('new', good, '--name', 'Good');
  const character = JSON.parse(fs.readFileSync(good, 'utf8'));
  const file = path.join(dir, 'damaged.json');
  for (const [damaged, message] of [
    [{ creatures: [{ _id: { _id: { $ne: '' } } }] }, /damaged/],
    [{ creatures: {} }, /damaged/],
    [{ creatures: [{ _id: 'a' }], creatureProperties: [{ _id: 'p', type: 'folder', root: { id: 'b' } }] }, /not in it/],
    [{ ...character, id: { $ne: '' } }, /damaged/],
    [{ ...character, sheet: [...character.sheet, character.sheet[0]] }, /repeat an id/],
  ]) {
    fs.writeFileSync(file, JSON.stringify(damaged));
    await refused(message, file, 'show');
  }
});

test('wrong usage is told apart from a refusal', async () => {
  assert.equal((await run('frobnicate', 'x')).status, 2);
  assert.equal((await run('new', path.join(dir, 'x.json'))).status, 2);
  const file = path.join(dir, 'broken.json');
  fs.writeFileSync(file, '{');
  await refused(/not valid JSON/, file, 'show');
});
});
