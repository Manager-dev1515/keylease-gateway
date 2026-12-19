import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Keeps docs/contract-errors.md in step with the contract's Error enum and the
// CLI's mapContractError, by reading their sources as text.
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(join(root, path), 'utf8');

const doc = read('docs/contract-errors.md');

function contractErrors() {
  const source = read('contracts/keylease-core/src/lib.rs');
  const body = /pub enum Error \{([\s\S]*?)\n\}/.exec(source)?.[1];
  if (body === undefined) throw new Error('Error enum not found in lib.rs');
  return [...body.matchAll(/^\s*([A-Z][A-Za-z]+) = (\d+),/gm)].map(([, name, code]) => ({
    name,
    code: Number(code),
  }));
}

function cliMessages() {
  const source = read('packages/cli/src/client/soroban.ts');
  const body = /export function mapContractError[\s\S]*?\n\}/.exec(source)?.[0];
  if (body === undefined) throw new Error('mapContractError not found in soroban.ts');
  const cases = [
    ...body.matchAll(/case (\d+):\s*return \{\s*message: '([^']*)',\s*nextStep: '([^']*)',/g),
  ].map(([, code, message, nextStep]) => ({ code: Number(code), message, nextStep }));
  const fallback = /default:\s*return \{\s*message: '([^']*)',\s*nextStep: '([^']*)',/.exec(body);
  if (fallback === null) throw new Error('mapContractError has no default case');
  return { cases, fallback: { message: fallback[1], nextStep: fallback[2] } };
}

function tableRow(section, code) {
  return section.split('\n').find((line) => line.startsWith(`| ${code} |`));
}

const [codesSection, cliSection] = doc
  .split('## What the CLI prints')
  .map((part, i) => (i === 0 ? part.split('## Codes')[1] : part.split('\n## ')[0]));

describe('docs/contract-errors.md', () => {
  const errors = contractErrors();

  it('reads a contiguous enum starting at 1', () => {
    expect(errors.length).toBeGreaterThanOrEqual(16);
    expect(errors.map((e) => e.code)).toEqual(errors.map((_, i) => i + 1));
  });

  it('lists every contract error code with its exact variant name', () => {
    for (const { code, name } of errors) {
      expect(tableRow(codesSection, code), `code ${code}`).toMatch(
        new RegExp(`^\\| ${code} \\| \`${name}\` \\|`),
      );
    }
  });

  it('quotes the CLI message and next step for every code', () => {
    const { cases, fallback } = cliMessages();
    for (const { code } of errors) {
      const expected = cases.find((c) => c.code === code) ?? fallback;
      expect(tableRow(cliSection, code), `code ${code}`).toBe(
        `| ${code} | ${expected.message} | ${expected.nextStep} |`,
      );
    }
  });

  it('is linked from the README contract error section', () => {
    expect(read('README.md')).toContain('](./docs/contract-errors.md)');
  });
});
