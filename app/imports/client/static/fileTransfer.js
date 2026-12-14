// Download and upload JSON files in the browser, for backend-free mode.
import { exportCreature, exportAllData, importCreatures, replaceAllData } from '/imports/client/static/staticData';

export function downloadJson(fileName, data) {
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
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
  return (name || 'character').replace(/[^\w.-]+/g, '_');
}

export function downloadCreature(creature) {
  downloadJson(`${safeName(creature.name)}.json`, EJSON.toJSONValue(exportCreature(creature._id)));
}

export function downloadEverything() {
  downloadJson('dicecloud-backup.json', EJSON.toJSONValue(exportAllData()));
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

/** Import a character (or a whole backup) from a JSON file the user picks */
export async function uploadJson() {
  const file = await pickFile();
  if (!file) return [];
  return importJsonText(await file.text());
}

export function importJsonText(text) {
  const data = EJSON.fromJSONValue(JSON.parse(text));
  if (data.users) {
    replaceAllData(data);
    return data.creatures?.map(c => c._id) || [];
  }
  return importCreatures(data);
}

/** Import from a URL, e.g. a raw GitHub file */
export async function importFromUrl(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not fetch ${url}: ${response.status}`);
  return importJsonText(await response.text());
}
