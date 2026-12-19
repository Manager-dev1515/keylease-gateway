import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_REPOSITORY,
  OIDC_ISSUER,
  renderReleaseNotes,
  signingIdentity,
} from './create-release-notes.mjs';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const deployment = {
  network: 'testnet',
  contractId: 'CC2YHTV3ZOFZJGQ5ACJAZRY46JDAF4ZUWOBMFZTSMQAFIW4UOXDA3KRC',
  escrowToken: 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC',
};

describe('renderReleaseNotes', () => {
  it('lists the deployed contract addresses', () => {
    const notes = renderReleaseNotes({ tag: 'v1.2.3', deployment });
    expect(notes).toContain('# keylease-gateway v1.2.3');
    expect(notes).toContain(`- keylease-core: \`${deployment.contractId}\``);
    expect(notes).toContain(`- Escrow token (SAC): \`${deployment.escrowToken}\``);
  });

  it('documents verifying the signed checksums with the tag-specific identity', () => {
    const notes = renderReleaseNotes({ tag: 'v1.2.3', deployment });
    const identity =
      'https://github.com/KeyLease-Security/keylease-gateway/.github/workflows/release.yml@refs/tags/v1.2.3';
    expect(signingIdentity(DEFAULT_REPOSITORY, 'v1.2.3')).toBe(identity);
    expect(notes).toContain('cosign verify-blob SHA256SUMS');
    expect(notes).toContain('--signature SHA256SUMS.sig');
    expect(notes).toContain('--certificate SHA256SUMS.pem');
    expect(notes).toContain(`--certificate-identity "${identity}"`);
    expect(notes).toContain(`--certificate-oidc-issuer ${OIDC_ISSUER}`);
    expect(notes).toContain('sha256sum --check SHA256SUMS');
  });

  it('documents verifying the proxy image under a lower-cased repository path', () => {
    const notes = renderReleaseNotes({ tag: 'v1.2.3', deployment, repository: 'Owner/Repo' });
    expect(notes).toContain('cosign verify ghcr.io/owner/repo/proxy:v1.2.3');
    expect(notes).toContain('https://github.com/Owner/Repo/.github/workflows/release.yml@refs/tags/v1.2.3');
  });

  it('rejects a missing tag and incomplete deployment records', () => {
    expect(() => renderReleaseNotes({ tag: '', deployment })).toThrow('Usage');
    expect(() =>
      renderReleaseNotes({ tag: 'v1.2.3', deployment: { ...deployment, contractId: '' } }),
    ).toThrow('"contractId"');
  });
});

describe('create-release-notes CLI', () => {
  it('prints the notes for the committed deployments.json', () => {
    const out = execFileSync(process.execPath, [join(scriptDir, 'create-release-notes.mjs'), 'v9.9.9'], {
      encoding: 'utf8',
      env: { ...process.env, GITHUB_REPOSITORY: '' },
    });
    const committed = JSON.parse(readFileSync(join(scriptDir, '..', 'deployments.json'), 'utf8'));
    expect(out).toBe(renderReleaseNotes({ tag: 'v9.9.9', deployment: committed }));
  });
});
