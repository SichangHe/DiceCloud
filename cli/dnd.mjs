#!/usr/bin/env node
// Edit D&D character files from the command line, by the same rules as the app.
// See docs/cli.md.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';

const HELP = `dnd: edit D&D character files by the same rules as the web app

  dnd new FILE --name NAME [--rules 2024|2014]   start a character
  dnd show FILE                                  stats, class, spells, what is left to choose
  dnd choices FILE [--step STEP] [--todo]        every choice, its picks and limits
  dnd options FILE CHOICE [--search TEXT] [--all]
                                                 what a choice accepts; --all adds what the rules forbid
  dnd pick FILE CHOICE OPTION...                 pick; a one-pick choice is swapped
  dnd unpick FILE CHOICE PICK...                 remove picks
  dnd level FILE CLASS LEVEL                     raise or lower a class
  dnd scores FILE [--method M] [NAME=N ...]      set base ability scores, e.g. Strength=8
                                                 M: standard, pointbuy, manual or six numbers 12,15,13,13,16,8
  dnd edit FILE name=TEXT [alignment=, gender=]  edit details
  dnd set FILE PROPERTY PATH=VALUE...            edit any property directly; no rules are checked
  dnd convert IN OUT                             any export of this app or DiceCloud to a character file

FILE is a character file from the app's Download button, or - for standard input.
CHOICE, OPTION, PICK, CLASS and PROPERTY are a name or an id. When a name fits
several, the command lists them and changes nothing.
Steps: species, background, class, abilities, spells, equipment, extras.
Options: --json prints data for programs; --out FILE writes there instead of FILE.
Exit status: 0 done, 1 refused or failed (nothing written), 2 wrong usage.`;

class UserError extends Error {}
const usage = message => Object.assign(new UserError(message), { status: 2 });
const here = path.dirname(fileURLToPath(import.meta.url));

const ENGINE_URL = 'https://sichanghe.github.io/DiceCloud/cli/dist/engine.js';

/** Building the engine needs Meteor, so take the published one when there is none */
async function downloadEngine(file) {
  const response = await fetch(ENGINE_URL).catch(error => ({ ok: false, status: error.message }));
  if (!response.ok) {
    throw new UserError(`${file} is missing and ${ENGINE_URL} did not load (${response.status}). Run tools/build-cli.sh to build it.`);
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, await response.text());
}

/** Run the app's code in a context with just enough of a browser for it to start */
async function startEngine() {
  const engineFile = process.env.DND_ENGINE || path.join(here, 'dist', 'engine.js');
  const libraries = process.env.DND_LIBRARIES
    || [path.join(here, 'libraries'), path.join(here, '..', 'libraries')].find(fs.existsSync);
  if (!fs.existsSync(engineFile)) await downloadEngine(engineFile);
  const quiet = () => {};
  const sandbox = {
    console: { ...console, log: quiet, info: quiet, debug: quiet, warn: quiet, error: quiet },
    setTimeout, clearTimeout, setInterval, clearInterval, setImmediate, queueMicrotask,
    TextEncoder, TextDecoder, URL, URLSearchParams, crypto, structuredClone, performance,
    localStorage: { getItem: () => null, setItem: quiet, removeItem: quiet },
    location: { origin: 'http://localhost', href: 'http://localhost/', protocol: 'http:', host: 'localhost', pathname: '/', search: '', hash: '' },
    navigator: { userAgent: 'dnd-cli' },
    addEventListener: quiet, removeEventListener: quiet,
    fetch: async url => {
      const text = fs.readFileSync(path.join(libraries, path.basename(url)), 'utf8');
      return { ok: true, json: async () => JSON.parse(text), text: async () => text };
    },
  };
  sandbox.window = sandbox.self = sandbox.global = sandbox;
  // Interface libraries touch the page while loading: answer anything with nothing
  const nothing = new Proxy(function () {}, {
    get: (target, key) => (key === Symbol.toPrimitive ? () => '' : key === 'length' ? 0 : key === 'then' ? undefined : nothing),
    set: () => true, apply: () => nothing, construct: () => nothing,
  });
  sandbox.document = nothing;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(engineFile, 'utf8'), sandbox, { filename: 'engine.js' });
  if (!sandbox.dndEngine) throw new Error('The engine did not start');
  return sandbox.dndEngine;
}

function find(list, wanted, what) {
  const byId = list.filter(item => item.id === wanted);
  if (byId.length) return byId[0];
  const lower = wanted.toLowerCase();
  const exact = list.filter(item => item.name.toLowerCase() === lower);
  const found = exact.length ? exact : list.filter(item => item.name.toLowerCase().includes(lower));
  if (found.length === 1) return found[0];
  const lines = (found.length ? found : list).slice(0, 40).map(item =>
    `  ${item.id}  ${item.name}${item.source ? ` (${item.source})` : ''}`);
  throw new UserError(`${found.length ? 'Several' : 'No'} ${what} called "${wanted}"`
    + `${found.length ? ', use an id' : ', there are'}:\n${lines.join('\n')}`);
}

function assignments(words) {
  return words.map(word => {
    const at = word.indexOf('=');
    if (at < 1) throw usage(`Expected NAME=VALUE, got "${word}"`);
    return [word.slice(0, at), word.slice(at + 1)];
  });
}

const plainChoice = ({ prop, ...choice }) => ({
  ...choice, ...choice.kind === 'scores' && {
    scores: Object.fromEntries(prop.values.map(row => [row.name, row.value])),
    pointsLeft: prop.total ? prop.pointsLeft : undefined,
  },
});

function choiceLine(choice) {
  const count = choice.kind === 'class' ? `level ${choice.level}`
    : choice.kind === 'scores' ? Object.entries(choice.scores).map(([k, v]) => `${k} ${v}`).join(', ')
      + (choice.pointsLeft ? ` (${choice.pointsLeft} points left)` : '')
      : `${choice.picks.length}${choice.max ? ` of ${choice.max}` : ''}: ${choice.picks.map(p => p.name).join(', ') || '-'}`;
  const mark = { todo: '!', over: 'x', done: ' ', optional: ' ' }[choice.status];
  return `${mark} ${choice.id}  ${choice.name}${choice.source ? ` (${choice.source})` : ''}  ${count}`;
}

const read = file => fs.readFileSync(file === '-' ? 0 : file, 'utf8');

/** Replace the file in one step, so an interrupted write cannot damage it */
function write(file, text) {
  if (file === '-') return fs.writeSync(1, text);
  const temporary = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, text);
  fs.renameSync(temporary, file);
}

async function main() {
  let parsed;
  try {
    parsed = parseArgs({
      allowPositionals: true,
      options: {
        help: { type: 'boolean', short: 'h' }, json: { type: 'boolean' }, all: { type: 'boolean' },
        todo: { type: 'boolean' }, step: { type: 'string' }, search: { type: 'string' },
        name: { type: 'string' }, method: { type: 'string' }, rules: { type: 'string', default: '2024' }, out: { type: 'string' },
      },
    });
  } catch (error) {
    throw usage(error.message);
  }
  const { values: flags, positionals: [command, file, ...words] } = parsed;
  if (flags.help || !command) return console.log(HELP);
  const needs = {
    new: 0, show: 0, choices: 0, options: 1, pick: 2, unpick: 2, level: 2, scores: 0, edit: 1, set: 2, convert: 1,
  }[command];
  if (needs === undefined) throw usage(`There is no command "${command}", see dnd --help`);
  if (!file || words.length < needs) throw usage(`dnd ${command} needs more arguments, see dnd --help`);
  if (command === 'new' && !flags.name) throw usage('dnd new needs --name');
  if (command === 'new' && fs.existsSync(file)) throw new UserError(`${file} already exists`);

  const text = command === 'new' ? undefined : read(file);
  const engine = await startEngine();
  let id;
  if (command === 'new') {
    const ruleset = engine.RULESETS.find(r => r.id === flags.rules);
    if (!ruleset) throw usage(`--rules is one of ${engine.RULESETS.map(r => r.id).join(', ')}`);
    await engine.loadCollections([ruleset.collectionId]);
    id = await engine.createCharacter({ name: flags.name, rulesetId: ruleset.id });
  } else {
    const ids = await engine.importCharacterText(text);
    if (ids.length > 1) throw new UserError('This file contains multiple characters. Download one character at a time.');
    [id] = ids;
  }
  await engine.compute(id);

  const print = (data, toText) => console.log(flags.json ? JSON.stringify(data, null, 1) : toText(data));
  const choicesNow = () => engine.listChoices(id).map(plainChoice);
  const named = (name, kind) => find(choicesNow().filter(c => !kind || c.kind === kind), name, 'choice');
  let output = flags.out || file;

  if (command === 'show') {
    const summary = { ...engine.describeCharacter(id), todo: choicesNow().filter(c => engine.isPending(c)) };
    return print(summary, s => [
      `${s.name}: ${s.classes.map(c => `${c.name} ${c.level}`).join(', ') || 'no class'}`,
      `HP ${s.hitPoints}  AC ${s.armor}  speed ${s.speed}  proficiency +${s.proficiencyBonus}`,
      Object.entries(s.abilities).map(([k, v]) => `${k} ${v}`).join('  '),
      `skills: ${Object.entries(s.skills).map(([k, v]) => `${k} ${v < 0 ? v : `+${v}`}`).join(', ')}`,
      `spells: ${s.spells.map(x => `${x.name} (${x.level})`).join(', ') || '-'}`,
      ...s.todo.length ? ['left to choose:', ...s.todo.map(choiceLine)] : ['nothing left to choose'],
      ...s.errors.length ? ['errors:', ...s.errors.map(e => `  ${e}`)] : [],
    ].join('\n'));
  }
  if (command === 'choices') {
    const list = choicesNow().filter(c => (!flags.step || c.step === flags.step)
      && (!flags.todo || engine.isPending(c)));
    return print(list, () => engine.STEPS.map(step => {
      const own = list.filter(c => c.step === step.id);
      return own.length ? [step.title, ...own.map(choiceLine)].join('\n') : '';
    }).filter(Boolean).join('\n\n') || 'nothing left to choose');
  }
  const optionsOf = async choice => engine.listOptions(id, engine.getChoice(id, choice.id));
  if (command === 'options') {
    const search = flags.search?.toLowerCase();
    const options = (await optionsOf(named(words[0], 'slot')))
      .filter(o => (flags.all || !o.unavailable) && (!search || o.name.toLowerCase().includes(search)))
      .map(({ node, ...option }) => option);
    return print(options, list => list.map(o => `${o.id}  ${o.name}`
      + `${o.level === undefined ? '' : ` (${o.level})`}${o.blocked ? `  [${o.blocked}]` : ''}`).join('\n') || 'no options');
  }

  if (command === 'pick') {
    for (const word of words.slice(1)) {
      const choice = named(words[0], 'slot');
      const options = (await optionsOf(choice)).filter(o => !o.unavailable || o.id === word);
      await engine.pickOption(id, choice.id, find(options, word, `option for ${choice.name}`).id);
    }
  } else if (command === 'unpick') {
    for (const word of words.slice(1)) {
      const choice = named(words[0], 'slot');
      await engine.removePick(id, choice.id, find(choice.picks, word, 'pick').id);
    }
  } else if (command === 'level') {
    await engine.setClassLevel(id, named(words[0], 'class').id, Number(words[1]));
  } else if (command === 'scores') {
    if (!flags.method && !words.length) throw usage('dnd scores needs --method or NAME=N');
    if (flags.method) {
      const numbers = flags.method.includes(',') && flags.method.split(',').map(Number);
      await engine.setScoreMethod(id, numbers ? 'array' : flags.method, numbers || undefined);
      await engine.compute(id);
    }
    const [choice] = choicesNow().filter(c => c.kind === 'scores');
    if (!choice) throw new UserError('Choose a method first, see dnd --help');
    if (words.length) {
      await engine.setScores(id, choice.id, Object.fromEntries(assignments(words).map(([k, v]) => [k, Number(v)])));
    }
  } else if (command === 'edit') {
    const fields = Object.fromEntries(assignments(words));
    const unknown = Object.keys(fields).filter(key => !['name', 'alignment', 'gender', 'picture'].includes(key));
    if (unknown.length) throw usage(`dnd edit does not know ${unknown.join(', ')}`);
    engine.Creatures.update(id, { $set: fields });
  } else if (command === 'set') {
    const props = engine.CreatureProperties.find({ 'root.id': id, removed: { $ne: true } }).fetch()
      .map(p => ({ id: p._id, name: p.name || p.type, source: p.type }));
    const prop = find(props, words[0], 'property');
    for (const [where, raw] of assignments(words.slice(1))) {
      let value = raw;
      try { value = JSON.parse(raw); } catch { /* plain text */ }
      engine.updateCreatureProperty.call({ _id: prop.id, path: where.split('.'), value });
    }
  } else if (command === 'convert') {
    output = words[0];
  }
  await engine.compute(id);
  write(output, engine.exportCharacter(id));
  if (output !== '-') {
    const todo = choicesNow().filter(c => engine.isPending(c));
    console.log(todo.length ? `saved ${output}, left to choose:\n${todo.map(choiceLine).join('\n')}` : `saved ${output}`);
  }
}

main().then(() => process.exit(0), error => {
  // Errors from the engine's context are not instances of this one's Error
  console.error(error?.reason || error?.message || String(error));
  if (process.env.DND_DEBUG) {
    console.error(error?.stack?.split('\n').filter(l => /^\s+at/.test(l)).join('\n'));
  }
  process.exit(error?.status || 1);
});
