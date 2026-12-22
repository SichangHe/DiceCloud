// Open and download character files in the browser, for backend-free mode.
import Creatures from '/imports/api/creature/creatures/Creatures';
import { exportAllData, replaceAllData } from '/imports/client/static/staticData';
import { exportLoadedCharacter, importCharacterText } from '/imports/client/static/characterFiles';

function download(fileName, text) {
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function safeName(name) {
  return (name || 'character').replace(/[^\p{L}\p{N}.-]+/gu, '_');
}

export async function downloadCreature(creature) {
  download(`${safeName(creature.name)}.dnd.json`, await exportLoadedCharacter(creature._id));
}

export function downloadEverything() {
  download('dnd-backup.json', EJSON.stringify(exportAllData()));
}

function pickFile() {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.onchange = () => resolve(input.files[0]);
    input.click();
  });
}

/** Open a character or a whole backup, asking before it replaces anything. Resolves to ids. */
async function openText(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (e) {
    throw new Error('That is not a character file (it is not valid JSON).');
  }
  if (data.users) {
    if (Creatures.findOne() && !window.confirm('This is a backup. Replace every character in this browser with it?')) return [];
    replaceAllData(EJSON.fromJSONValue(data));
    return data.creatures?.map(c => c._id) || [];
  }
  const id = data.id || data.creatures?.[0]?._id;
  const existing = id && Creatures.findOne(id);
  if (existing && !window.confirm(`${existing.name} is already in this browser. Replace it with this file? Changes made here since are lost.`)) return [id];
  return importCharacterText(text);
}

export async function openFile() {
  const file = await pickFile();
  return file ? openText(await file.text()) : [];
}

/** GitHub's page about a file is not the file */
function rawUrl(url) {
  return url.replace(/^https:\/\/github\.com\/([^/]+\/[^/]+)\/(?:blob|raw)\//, 'https://raw.githubusercontent.com/$1/');
}

// 🧑 "pointing to a file on the internet that. The UI will fetch"
export async function openUrl(url) {
  let address;
  try {
    address = new URL(rawUrl(url.trim()));
  } catch (e) {
    throw new Error('That is not a link. It should start with https://');
  }
  if (!['http:', 'https:'].includes(address.protocol)) throw new Error('The link should start with https://');
  let response;
  try {
    response = await fetch(address, { credentials: 'omit' });
  } catch (e) {
    throw new Error(`Could not read ${address.host}. It may be offline or not let other sites read its files; download the file and open it instead.`);
  }
  if (!response.ok) throw new Error(`${address.host} answered ${response.status} for that link.`);
  return openText(await response.text());
}
