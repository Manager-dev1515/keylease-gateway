import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const deploymentPath = join(scriptDir, '..', 'deployments.json');

export const DEFAULT_REPOSITORY = 'KeyLease-Security/keylease-gateway';
export const OIDC_ISSUER = 'https://token.actions.githubusercontent.com';

/** The certificate identity cosign records for the Release workflow run of a tag. */
export function signingIdentity(repository, tag) {
  return `https://github.com/${repository}/.github/workflows/release.yml@refs/tags/${tag}`;
}

/** Renders the release notes for `tag` from the parsed `deployments.json`. */
export function renderReleaseNotes({ tag, deployment, repository = DEFAULT_REPOSITORY }) {
  if (!tag) {
    throw new Error('Usage: node scripts/create-release-notes.mjs <tag>');
  }
  for (const field of ['network', 'contractId', 'escrowToken']) {
    if (typeof deployment[field] !== 'string' || deployment[field].length === 0) {
      throw new Error(`deployments.json is missing a valid "${field}" value`);
    }
  }

  const identity = signingIdentity(repository, tag);
  const image = `ghcr.io/${repository.toLowerCase()}/proxy:${tag}`;

  return [
    `# keylease-gateway ${tag}`,
    '',
    '## Deployed contract addresses',
    '',
    `- Network: \`${deployment.network}\``,
    `- keylease-core: \`${deployment.contractId}\``,
    `- Escrow token (SAC): \`${deployment.escrowToken}\``,
    '',
    '## Verifying this release',
    '',
    'Every attached package tarball, the contract wasm and both SBOMs are listed in',
    '`SHA256SUMS`. The Release workflow signs that file with keyless cosign, so the',
    'signing certificate names the workflow run that built this tag. Check the',
    'signature, then the checksums:',
    '',
    '```bash',
    `gh release download ${tag} --repo ${repository} \\`,
    "  --pattern 'SHA256SUMS*' --pattern '*.tgz' --pattern '*.wasm' --pattern '*.cdx.json'",
    'cosign verify-blob SHA256SUMS \\',
    '  --signature SHA256SUMS.sig \\',
    '  --certificate SHA256SUMS.pem \\',
    `  --certificate-identity "${identity}" \\`,
    `  --certificate-oidc-issuer ${OIDC_ISSUER}`,
    'sha256sum --check SHA256SUMS',
    '```',
    '',
    'The proxy container image is signed the same way:',
    '',
    '```bash',
    `cosign verify ${image} \\`,
    `  --certificate-identity "${identity}" \\`,
    `  --certificate-oidc-issuer ${OIDC_ISSUER}`,
    '```',
    '',
    `Build provenance and SBOMs can also be checked with \`scripts/verify-release.sh ${tag}\`.`,
    '',
  ].join('\n');
}

async function main() {
  const deployment = JSON.parse(await readFile(deploymentPath, 'utf8'));
  process.stdout.write(
    renderReleaseNotes({
      tag: process.argv[2],
      deployment,
      repository: process.env.GITHUB_REPOSITORY || DEFAULT_REPOSITORY,
    }),
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
