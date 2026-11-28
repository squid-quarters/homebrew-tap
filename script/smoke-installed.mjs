#!/usr/bin/env node
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {cp, mkdir, readFile, readdir, rename} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';

// Called with the Node executable shipped inside the cask-installed app. This
// exercises its real server/resources without bypassing Gatekeeper or opening
// a user's native single-instance window.
const [bundleArgument, scratchArgument, expectedArch] = process.argv.slice(2);
assert.ok(bundleArgument && scratchArgument && ['arm64', 'x64'].includes(expectedArch), 'Provide the installed app bundle, a NEW scratch directory, and arm64 or x64.');
const resources = join(resolve(bundleArgument), 'Contents/Resources/resources');
const scratch = resolve(scratchArgument);
await mkdir(scratch); // never reuse or remove a caller's existing directory
const library = join(scratch, 'library');
const backup = join(scratch, 'before-update');
const metadata = JSON.parse(await readFile(join(resources, 'runtime.json'), 'utf8'));
assert.equal(process.version, metadata.node);
assert.equal(process.arch, expectedArch);
assert.equal(metadata.architecture, expectedArch);
assert.equal(createHash('sha256').update(await readFile(process.execPath)).digest('hex'), metadata.nodeSha256);
let child;
let finished;
let diagnostic = '';
let interrupted = false;
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { interrupted = true; child?.kill('SIGTERM'); });
async function stop() {
  if (!child) return;
  const owned = child;
  if (owned.exitCode === null && owned.signalCode === null) owned.kill('SIGTERM');
  let timer;
  try {
    const result = await Promise.race([
      finished,
      new Promise((_, reject) => { timer = setTimeout(() => { owned.kill('SIGKILL'); reject(new Error('Installed backend did not stop.')); }, 10000); }),
    ]);
    assert.ok(result.code === 0 || result.signal === 'SIGTERM', `Installed backend failed: ${diagnostic}`);
  } finally { clearTimeout(timer); child = undefined; }
}
async function launch() {
  assert.equal(interrupted, false, 'Smoke interrupted.');
  let ready;
  diagnostic = '';
  const env = {HYPER_CHAMBER_PARENT_PID: String(process.pid)};
  child = spawn(process.execPath, [join(resources, 'server/cli.mjs'), '--library-dir', library,
    '--web-dir', join(resources, 'web'), '--seed-dir', join(resources, 'seed'),
    '--host', '127.0.0.1', '--port', '0', '--app-version', metadata.appVersion], {env, stdio: ['ignore', 'pipe', 'pipe']});
  finished = new Promise((ok, no) => { child.once('error', no); child.once('close', (code, signal) => ok({code, signal})); });
  // Attach a rejection handler immediately, even if readiness never arrives.
  finished.catch(() => {});
  child.stdout.on('data', bytes => {
    diagnostic = (diagnostic + bytes).slice(-65536);
    const match = /HYPER_CHAMBER_READY (\{[^\n]+\})/.exec(diagnostic);
    if (match) ready = JSON.parse(match[1]).url;
  });
  child.stderr.on('data', bytes => { diagnostic = (diagnostic + bytes).slice(-65536); });
  const deadline = Date.now() + 30000;
  while (!ready) {
    assert.equal(interrupted, false, 'Smoke interrupted.');
    assert.ok(child.exitCode === null && child.signalCode === null, `Installed backend exited: ${diagnostic}`);
    assert.ok(Date.now() < deadline, `Installed backend was not ready: ${diagnostic}`);
    await delay(50);
  }
  assert.match(ready, /^http:\/\/127\.0\.0\.1:[1-9]\d*$/);
  return ready;
}
async function json(url, options) {
  const response = await fetch(url, {...options, signal: AbortSignal.timeout(5000)});
  if (!response.ok) throw new Error(`${url}: ${response.status} ${await response.text()}`);
  return response.json();
}
async function change(url, runtime, reference, note, expectedVersion) {
  const headers = {'Content-Type': 'application/json', Origin: url, 'X-Hyper-Chamber-Library': runtime.libraryId};
  if (runtime.protocolVersion !== undefined) headers['X-Hyper-Chamber-Protocol'] = String(runtime.protocolVersion);
  if (runtime.maintenanceRevision !== undefined) headers['X-Hyper-Chamber-Maintenance'] = String(runtime.maintenanceRevision);
  return json(`${url}/api/practice/${reference.id}`, {method: 'PATCH', headers,
    body: JSON.stringify({expectedVersion, patch: {saved: true, status: 'practising', note, revision: reference.revision}})});
}
async function mediaSample(url, reference) {
  const response = await fetch(url + reference.media.clip, {
    headers: {Range: 'bytes=0-127'},
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(response.status, 206);
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.equal(bytes.length, 128);
  return bytes;
}
try {
  let url = await launch();
  let runtime = await json(url + '/api/runtime');
  assert.equal(runtime.appVersion, metadata.appVersion);
  assert.equal(runtime.sharing.enabled, false);
  const catalog = await json(url + '/api/catalog');
  assert.ok(catalog.references.length > 0);
  const reference = catalog.references[0];
  const media = await mediaSample(url, reference);
  await change(url, runtime, reference, 'Keep this recovery note.', 0);
  await stop();
  await cp(library, backup, {recursive: true, errorOnExist: true, force: false});
  url = await launch();
  let snapshot = await json(url + '/api/practice');
  assert.equal(snapshot.entries[reference.id].note, 'Keep this recovery note.');
  runtime = await json(url + '/api/runtime');
  await change(url, runtime, reference, 'Newer note to roll back.', snapshot.entries[reference.id].rowVersion);
  await stop();
  // Keep the changed library as evidence, and copy the complete stopped backup
  // into a fresh path. A database snapshot alone cannot restore historical media.
  await rename(library, join(scratch, 'after-update'));
  await cp(backup, library, {recursive: true, errorOnExist: true, force: false});
  url = await launch();
  snapshot = await json(url + '/api/practice');
  assert.equal(snapshot.entries[reference.id].note, 'Keep this recovery note.');
  assert.equal((await json(url + '/api/runtime')).libraryId, runtime.libraryId);
  const recoveredCatalog = await json(url + '/api/catalog');
  assert.deepEqual(recoveredCatalog.references.map(entry => entry.id), catalog.references.map(entry => entry.id));
  assert.ok((await readdir(join(library, 'packs'))).length > 0);
  assert.deepEqual(await mediaSample(url, recoveredCatalog.references[0]), media);
  await stop();
  console.log(`Installed ${metadata.appVersion} ${metadata.architecture}: runtime hash, media, saved/reopened note and whole-library recovery passed.`);
} finally { await stop(); }
