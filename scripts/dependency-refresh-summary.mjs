import { readFile } from 'node:fs/promises';

const [beforePath, afterPath] = process.argv.slice(2);
if (!beforePath || !afterPath) {
  console.error('usage: node scripts/dependency-refresh-summary.mjs <before pnpm-lock.yaml> <after pnpm-lock.yaml>');
  process.exit(1);
}

// pnpm-lock.yaml v9 lists resolved packages as `  'name@version':` under the
// top-level `packages:` section. Only those lines are needed for the summary.
function readPackages(text) {
  const packages = new Map();
  let inPackages = false;

  for (const line of text.split('\n')) {
    if (/^\S/.test(line)) {
      inPackages = line === 'packages:';
      continue;
    }
    if (!inPackages) continue;

    const match = line.match(/^ {2}'?((?:@[^/\s']+\/)?[^@\s':]+)@([^':\s]+)'?:\s*$/);
    if (!match) continue;

    const [, name, version] = match;
    const versions = packages.get(name) ?? new Set();
    versions.add(version);
    packages.set(name, versions);
  }

  return packages;
}

const before = readPackages(await readFile(beforePath, 'utf8'));
const after = readPackages(await readFile(afterPath, 'utf8'));

const names = new Set([...before.keys(), ...after.keys()]);
const rows = [];
for (const name of [...names].sort((a, b) => a.localeCompare(b))) {
  const beforeVersions = before.get(name) ?? new Set();
  const afterVersions = after.get(name) ?? new Set();
  const added = [...afterVersions].filter((version) => !beforeVersions.has(version)).sort();
  const removed = [...beforeVersions].filter((version) => !afterVersions.has(version)).sort();
  if (added.length === 0 && removed.length === 0) continue;
  rows.push({
    name,
    previous: removed.length > 0 ? removed.join(', ') : '—',
    updated: added.length > 0 ? added.join(', ') : 'removed',
    // A package can be dropped completely when a transitive dependency changes.
  });
}

if (rows.length === 0) {
  console.log('No resolved package versions changed.');
  process.exit(0);
}

const cell = (value) => value.replaceAll('|', '\\|');
const lines = [
  `## Changed packages (${rows.length})`,
  '',
  '| Package | Previous | Updated |',
  '| --- | --- | --- |',
  ...rows.map((row) => `| ${cell(row.name)} | ${cell(row.previous)} | ${cell(row.updated)} |`),
];
console.log(lines.join('\n'));
