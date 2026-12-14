// Static hosting cannot serve Meteor's dynamic-import endpoint, so turn
// `const X = () => import('path');` into a static import in the given files.
import { readFileSync, writeFileSync } from 'node:fs';
for (const file of process.argv.slice(2)) {
  let n = 0;
  const src = readFileSync(file, 'utf8').replace(
    /^const (\w+) = \(\) => import\((['"][^'"]+['"])\);/gm,
    (_, name, path) => { n++; return `import ${name}__static from ${path};\nconst ${name} = () => Promise.resolve(${name}__static);`; },
  );
  writeFileSync(file, src);
  console.log(`${file}: ${n} dynamic imports inlined`);
}
