import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';

test('Dockerfile exists with Node Alpine base and non-root user', async () => {
  const dockerfile = await readFile(new URL('../Dockerfile', import.meta.url), 'utf8');

  assert.match(dockerfile, /^FROM\s+node:[^\s]+alpine[^\s]*\s*$/im, 'Dockerfile should use a Node Alpine base image');
  assert.match(dockerfile, /^USER\s+(?!root\b)\S+/im, 'Dockerfile should run as a non-root user');
  assert.match(dockerfile, /ENTRYPOINT\s*\[/i, 'Dockerfile should define an ENTRYPOINT for the CLI');
  assert.match(dockerfile, /cli\.js/i, 'Dockerfile ENTRYPOINT should invoke the soroban-events CLI');
});

test('Docker publish workflow publishes to GHCR on release tags', async () => {
  const workflow = await readFile(
    new URL('../.github/workflows/docker-publish.yml', import.meta.url),
    'utf8'
  );

  assert.match(workflow, /^name:\s*.+/m, 'workflow should have a name');
  // triggers on release tags
  assert.match(workflow, /tags\s*:/im, 'workflow should trigger on tags');
  assert.match(workflow, /v\*/im, 'workflow should trigger on version tags');
  // publishes to GHCR
  assert.match(workflow, /ghcr\.io/i, 'workflow should publish to GHCR');
  assert.match(workflow, /packages:\s*write/i, 'workflow should have packages: write permission');
  assert.match(workflow, /docker\/build-push-action/i, 'workflow should build and push the image');
  assert.match(workflow, /docker\/login-action/i, 'workflow should log in to the registry');
});

test('README documents Docker usage with --rpc, health/status/backfill, and a volume for checkpoints', async () => {
  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');

  assert.match(readme, /docker run/i, 'README should include docker run usage');
  assert.match(readme, /--rpc/i, 'README should show --rpc in Docker usage');
  assert.match(readme, /status/i, 'README Docker usage should mention status command');
  assert.match(readme, /health/i, 'README Docker usage should mention health command');
  assert.match(readme, /backfill/i, 'README Docker usage should mention backfill command');
  assert.match(readme, /ghcr\.io\/poaspergillus\/soroban-events/i, 'README should reference the GHCR image');
  // volume for checkpoints
  assert.match(readme, /(-v|--volume)\b/i, 'README should show a volume mount');
  assert.match(readme, /checkpoint/i, 'README should mention checkpoints in Docker volume context');
});

test('CHANGELOG Unreleased mentions Docker image publishing', async () => {
  const changelog = await readFile(new URL('../CHANGELOG.md', import.meta.url), 'utf8');
  const unreleased = changelog.split(/^## \[/m)[1] ?? '';
  assert.match(unreleased, /docker/i, 'Unreleased section should mention Docker');
  assert.match(unreleased, /ghcr|image/i, 'Unreleased section should mention image/GHCR publishing');
});
