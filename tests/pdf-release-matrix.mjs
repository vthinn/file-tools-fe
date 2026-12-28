import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { join } from 'node:path';

const exec = promisify(execFile);
const base = process.env.TEST_RELEASE_API ?? 'http://127.0.0.1:3206';
const root = process.env.TEST_RELEASE_DIR ?? '/tmp/mediakit-g8';
const prefix = process.env.TEST_RELEASE_PREFIX ?? 'mediakit-g8';
assert.match(prefix, /^mediakit-g8[-a-z0-9]*$/);
const action = process.argv[2] ?? 'security';
const token = () => randomBytes(32).toString('hex');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
await mkdir(join(root, 'results'), { recursive: true });

async function session() {
  const response = await fetch(base + '/api/session', { method: 'POST' });
  assert.equal(response.status, 200);
  return response.headers.get('set-cookie').split(';')[0];
}
async function request(path, cookie, key, body, method) {
  const response = await fetch(base + path, { method: method ?? (body ? 'POST' : 'GET'), body,
    headers: { cookie, 'x-job-token': key, ...(body ? { 'content-type': 'application/pdf', 'x-file-name': 'source.pdf' } : {}) } });
  const bytes = Buffer.from(await response.arrayBuffer());
  return { status: response.status, bytes, json: () => JSON.parse(bytes.toString()) };
}
async function redis(...args) {
  return (await exec('docker', ['exec', prefix + '-redis', 'redis-cli', '--raw', ...args])).stdout.trim();
}
const queues = ['ocr-tesseract', 'pdf-to-docx', 'pdf-to-xlsx', 'scan-pdf-to-xlsx', 'pdf-to-pptx', 'pdf-to-editable-pptx'];
async function control(method) {
  const code = `const{Queue}=require('bullmq');const Redis=require('ioredis');(async()=>{const c=new Redis(process.env.REDIS_URL,{maxRetriesPerRequest:null});try{for(const n of ${JSON.stringify(queues)}){const q=new Queue(n,{connection:c});await q[${JSON.stringify(method)}]();await q.close();}}finally{c.disconnect();}})().catch(()=>process.exitCode=1);`;
  await exec('docker', ['exec', prefix + '-api', 'node', '-e', code]);
}
async function ready(path, cookie, key, expected = 'ready') {
  const deadline = Date.now() + 180_000;
  for (;;) {
    const reply = await request(path, cookie, key);
    assert.equal(reply.status, 200, reply.bytes.toString());
    const status = reply.json();
    if (!['queued', 'running'].includes(status.state)) { assert.equal(status.state, expected, JSON.stringify(status)); return status; }
    assert.ok(Date.now() < deadline, `${path}: deadline`);
    await sleep(150);
  }
}
const source = await readFile(join(root, 'fixtures/xlsx/ruled.pdf'));
const evidence = [];
if (action === 'security') {
  const owner = await session(), other = await session(), a = token(), b = token(), c = token();
  await control('pause');
  try {
    assert.equal((await request('/api/pdf-to-docx', owner, a, source)).status, 202);
    assert.equal((await request('/api/pdf-to-pptx', owner, b, source)).status, 202);
    const rejected = await request('/api/pdf-to-xlsx', owner, c, source);
    assert.equal(rejected.status, 429);
    assert.equal(rejected.json().errorCode, 'QUOTA_ACTIVE_LIMIT');
    for (const path of ['/api/pdf-to-docx', '/api/pdf-to-docx/result']) assert.equal((await request(path, other, a)).status, 404);
    assert.equal((await request('/api/pdf-to-pptx?mode=editable', owner, b)).status, 404);
    assert.equal((await request('/api/pdf-to-pptx/result?mode=editable', owner, b)).status, 404);
    evidence.push({ case: 'cross-queue-active-quota', accepted: 2, third: 429, otherSession: 404, wrongMode: 404 });
  } finally { await control('resume'); }
  await ready('/api/pdf-to-docx', owner, a);
  await ready('/api/pdf-to-pptx', owner, b);
  const downloaded = await request('/api/pdf-to-docx/result', owner, a);
  assert.equal(downloaded.status, 200);
  assert.deepEqual((await request('/api/pdf-to-docx/result', owner, a)).bytes, downloaded.bytes);
  assert.equal((await request('/api/pdf-to-docx/result', other, a)).status, 404);
  evidence.push({ case: 'repeat-download-and-owner', sha256: createHash('sha256').update(downloaded.bytes).digest('hex') });
  const hourly = await session();
  const sid = hourly.split('=')[1], now = Date.now();
  const members = Array.from({ length: 12 }, (_, index) => [String(now + 3_600_000), 'synthetic-g8-' + index]).flat();
  await redis('ZADD', `quota:${sid}:hourly`, ...members);
  const denied = await request('/api/pdf-to-pptx', hourly, token(), source);
  assert.equal(denied.status, 429); assert.equal(denied.json().errorCode, 'QUOTA_HOURLY_LIMIT');
  evidence.push({ case: 'hourly-12-slot-admission', thirteenth: 429, syntheticQuotaState: true });
  const id = createHash('sha256').update(b).digest('hex');
  const raw = JSON.parse(await redis('HGET', `bull:pdf-to-pptx:${id}`, 'data'));
  raw.expiresAt = now - 1000;
  await redis('HSET', `bull:pdf-to-pptx:${id}`, 'data', JSON.stringify(raw));
  assert.equal((await request('/api/pdf-to-pptx', owner, b)).json().state, 'expired');
  assert.equal((await request('/api/pdf-to-pptx/result', owner, b)).status, 410);
  evidence.push({ case: 'saved-expiry-no-download', status: 'expired', result: 410, syntheticPastExpiry: true });
} else if (action === 'retain-create') {
  await control('pause');
  const jobs = [];
  for (const [kind, route, queue, version] of [
    ['ocr', '/api/ocr?kind=pdf&language=vie%2Beng', 'ocr-tesseract', 'region-v1'],
    ['docx', '/api/pdf-to-docx', 'pdf-to-docx', 'smart-v1'],
    ['xlsx', '/api/pdf-to-xlsx', 'pdf-to-xlsx', 'data-v1'],
    ['scanXlsx', '/api/pdf-to-xlsx?mode=scan&language=vie%2Beng', 'scan-pdf-to-xlsx', 'data-v1'],
    ['pptxImage', '/api/pdf-to-pptx', 'pdf-to-pptx', null],
    ['pptxEditable', '/api/pdf-to-pptx?mode=editable', 'pdf-to-editable-pptx', 'smart-v1'],
  ]) {
    const cookie = await session(), key = token();
    const file = kind === 'scanXlsx' ? 'structure/ruled_scan.pdf' : 'xlsx/ruled.pdf';
    assert.equal((await request(route, cookie, key, await readFile(join(root, 'fixtures', file)))).status, 202);
    const id = createHash('sha256').update(key).digest('hex');
    const data = JSON.parse(await redis('HGET', `bull:${queue}:${id}`, 'data'));
    assert.equal(data.processingVersion ?? null, version);
    assert.equal(data.resourcePolicy.version, 'resource-v1');
    jobs.push({ kind, route, queue, version, cookie, key });
  }
  await writeFile(join(root, 'results', 'pending-rollback-private.json'), JSON.stringify(jobs));
  evidence.push({ case: 'queued-saved-versions', jobs: jobs.map(({ kind, version }) => ({ kind, version, policy: 'resource-v1' })) });
} else if (action === 'retain-check') {
  const jobs = JSON.parse(await readFile(join(root, 'results', 'pending-rollback-private.json'), 'utf8'));
  await control('resume');
  for (const job of jobs) {
    const path = job.kind === 'ocr' ? '/api/ocr' : job.route;
    const status = await ready(path, job.cookie, job.key);
    const parsed = new URL(job.route, base);
    const resultPath = job.kind === 'ocr' ? '/api/ocr/result?format=txt' : parsed.pathname + '/result' + parsed.search;
    const result = await request(resultPath, job.cookie, job.key);
    assert.equal(result.status, 200, resultPath);
    assert.deepEqual((await request(resultPath, job.cookie, job.key)).bytes, result.bytes);
    const id = createHash('sha256').update(job.key).digest('hex');
    const data = JSON.parse(await redis('HGET', `bull:${job.queue}:${id}`, 'data'));
    assert.equal(data.processingVersion ?? null, job.version);
    assert.equal(data.resourcePolicy.version, 'resource-v1');
    evidence.push({ case: job.kind, savedVersion: job.version, state: status.state,
      sha256: createHash('sha256').update(result.bytes).digest('hex') });
  }
} else if (action === 'legacy') {
  for (const [kind, path, file, expected] of [
    ['docx', '/api/pdf-to-docx', 'ruled.pdf', 'ready'],
    ['xlsx', '/api/pdf-to-xlsx', 'ruled.pdf', 'ready'],
    ['xlsx', '/api/pdf-to-xlsx', 'borderless.pdf', 'failed'],
    ['pptx', '/api/pdf-to-pptx?mode=editable', 'ruled.pdf', 'ready'],
    ['pptx', '/api/pdf-to-pptx?mode=editable', 'scan_clear.pdf', 'failed'],
    ['pptx', '/api/pdf-to-pptx', 'scan_clear.pdf', 'ready'],
  ]) {
    const cookie = await session(), key = token();
    const input = await readFile(join(root, 'fixtures/xlsx', file));
    assert.equal((await request(path, cookie, key, input)).status, 202);
    const status = await ready(path, cookie, key, expected);
    const downloadPath = '/api/pdf-to-' + kind + '/result' + (path.includes('mode=editable') ? '?mode=editable' : '');
    assert.equal((await request(downloadPath, cookie, key)).status, expected === 'ready' ? 200 : 409);
    assert.ok(!Object.hasOwn(status, 'fallbackPages') && !Object.hasOwn(status, 'joinedTables'));
    evidence.push({ case: file, path, state: status.state, noNewMetadata: true });
  }
} else throw new Error('Use security or legacy');
await writeFile(join(root, 'results', 'release-' + action + '.json'), JSON.stringify(evidence, null, 2));
console.log(JSON.stringify(evidence));
