// Turn a built Meteor web.browser program into a static site.
// Usage: node write-static-site.mjs <web.browser dir> <outDir> [pathPrefix]
import fs from 'node:fs';
import path from 'node:path';

const [src, out, prefix = ''] = process.argv.slice(2);
const program = JSON.parse(fs.readFileSync(path.join(src, 'program.json'), 'utf8'));
const settings = JSON.parse(fs.readFileSync(
  new URL('../app/settings-static.json', import.meta.url), 'utf8'));

const head = [];
const body = [];
for (const item of program.manifest) {
  if (item.where !== 'client') continue;
  const dest = path.join(out, item.url.split('?')[0]);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  if (['js', 'css'].includes(item.type)) {
    // Images named in styles and components need the path prefix too
    const text = fs.readFileSync(path.join(src, item.path), 'utf8');
    fs.writeFileSync(dest, text.replace(/(["'(])\/(?=images\/|crown-dice-logo)/g, `$1${prefix}/`));
  } else fs.copyFileSync(path.join(src, item.path), dest);
  const url = prefix + item.url;
  if (item.type === 'css') head.push(`<link rel="stylesheet" type="text/css" href="${url}">`);
  if (item.type === 'js') body.push(`<script type="text/javascript" src="${url}"></script>`);
  if (item.type === 'head') head.push(fs.readFileSync(path.join(src, item.path), 'utf8'));
  if (item.type === 'body') body.unshift(fs.readFileSync(path.join(src, item.path), 'utf8'));
}

// Meteor compiles the app's <head> and <body> into the server's boilerplate,
// read them from the source instead
if (!head.some(h => !h.startsWith('<link rel="stylesheet" type="text/css" href="' + prefix))) {
  const appDir = new URL('../app/client/', import.meta.url);
  const inner = (file, tag) => {
    const html = fs.readFileSync(new URL(file, appDir), 'utf8');
    return new RegExp(`<${tag}>([\\s\\S]*)</${tag}>`).exec(html)?.[1] || '';
  };
  // Root relative links need the path prefix
  const prefixed = html => html.replace(/(href|src)="\/(?!\/)/g, `$1="${prefix}/`);
  head.unshift(prefixed(inner('head.html', 'head')));
  body.unshift(prefixed(inner('index.html', 'body')));
}

const origin = 'https://sichanghe.github.io';
const config = {
  meteorRelease: 'METEOR@2.16',
  gitCommitHash: '',
  meteorEnv: { NODE_ENV: 'production', TEST_METADATA: '{}' },
  PUBLIC_SETTINGS: settings.public,
  ROOT_URL: origin + prefix,
  ROOT_URL_PATH_PREFIX: prefix,
  appId: 'dicecloud-static',
  isModern: true,
  autoupdate: { versions: {} },
  DDP_DEFAULT_CONNECTION_URL: origin + prefix,
};
const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
${head.join('\n')}
<script type="text/javascript">__meteor_runtime_config__ = JSON.parse(decodeURIComponent(${JSON.stringify(encodeURIComponent(JSON.stringify(config)))}));
// Make the configured origin match wherever the site is served from
__meteor_runtime_config__.ROOT_URL = location.origin + ${JSON.stringify(prefix)};
__meteor_runtime_config__.DDP_DEFAULT_CONNECTION_URL = __meteor_runtime_config__.ROOT_URL;</script>
</head>
<body>
${body.join('\n')}
</body>
</html>
`;
fs.writeFileSync(path.join(out, 'index.html'), html);
// GitHub Pages serves 404.html for unknown paths, which lets the router handle them
fs.writeFileSync(path.join(out, '404.html'), html);
