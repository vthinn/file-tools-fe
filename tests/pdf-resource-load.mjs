import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { readFile, mkdir, writeFile, readdir } from 'node:fs/promises';
import { request } from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { join } from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';

const exec = promisify(execFile);
const base = process.env.TEST_RESOURCE_API ?? 'http://127.0.0.1:3204';
const root = process.env.TEST_RESOURCE_DIR ?? '/tmp/mediakit-g7';
const prefix = process.env.TEST_RESOURCE_PREFIX ?? 'mediakit-g7';
assert.match(prefix, /^mediakit-g[78](?:[-a-z0-9]*)$/);
const action = process.argv[2] ?? 'load';
const token = () => randomBytes(32).toString('hex');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const containers = ['api', 'ocr', 'docx', 'xlsx', 'scan-xlsx', 'pptx', 'editable-pptx', 'media', 'office', 'redis'].map(name => prefix + '-' + name);
await mkdir(join(root, 'results'), { recursive: true });

async function session() {
  const response = await fetch(base + '/api/session', { method: 'POST' });
  assert.equal(response.status, 200);
  return response.headers.get('set-cookie').split(';')[0];
}

function send(path, cookie, key, body, chunked = false, declaredBytes) {
  return new Promise((resolve, reject) => {
    const headers = { cookie, 'x-job-token': key, 'content-type': 'application/octet-stream', 'x-file-name': path.startsWith('/api/video') ? 'video.mp4' : path === '/api/word' ? 'office.docx' : 'source.pdf' };
    if (body && (!chunked || declaredBytes !== undefined)) headers['content-length'] = String(declaredBytes ?? body.length);
    const req = request(new URL(path, base), { method: body ? 'POST' : 'GET', headers }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('end', () => resolve({ status: response.statusCode, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.setTimeout(300_000, () => req.destroy(new Error('HTTP timeout')));
    if (!body) { req.end(); return; }
    let offset = 0;
    const push = () => {
      while (offset < body.length) {
        const chunk = body.subarray(offset, offset + 65536);
        offset += chunk.length;
        if (!req.write(chunk)) { req.once('drain', push); return; }
      }
      req.end();
    };
    push();
  });
}

const specs = [
  { kind: 'ocr', route: '/api/ocr?kind=pdf&language=vie%2Beng', poll: '/api/ocr', result: '/api/ocr/result?format=pdf', file: 'ocr.pdf', queue: 'ocr-tesseract', magic: '%PDF-' },
  { kind: 'docx', route: '/api/pdf-to-docx', poll: '/api/pdf-to-docx', result: '/api/pdf-to-docx/result', file: 'docx.pdf', queue: 'pdf-to-docx', magic: 'PK' },
  { kind: 'xlsx', route: '/api/pdf-to-xlsx', poll: '/api/pdf-to-xlsx', result: '/api/pdf-to-xlsx/result', file: 'xlsx.pdf', queue: 'pdf-to-xlsx', magic: 'PK' },
  { kind: 'scan-xlsx', route: '/api/pdf-to-xlsx?mode=scan&language=vie%2Beng', poll: '/api/pdf-to-xlsx?mode=scan', result: '/api/pdf-to-xlsx/result?mode=scan', file: 'scan.pdf', queue: 'scan-pdf-to-xlsx', magic: 'PK' },
  { kind: 'pptx', route: '/api/pdf-to-pptx?layout=wide', poll: '/api/pdf-to-pptx', result: '/api/pdf-to-pptx/result', file: 'pptx.pdf', queue: 'pdf-to-pptx', magic: 'PK' },
  { kind: 'editable-pptx', route: '/api/pdf-to-pptx?mode=editable&layout=portrait', poll: '/api/pdf-to-pptx?mode=editable', result: '/api/pdf-to-pptx/result?mode=editable', file: 'pptx.pdf', queue: 'pdf-to-editable-pptx', magic: 'PK' },
  { kind: 'media', route: '/api/video?tool=compress&preset=quality', poll: '/api/video', result: '/api/video/result', file: 'video.mp4', queue: 'video-mp4', magic: null },
  { kind: 'office', route: '/api/word', poll: '/api/word', result: '/api/word/result', file: 'office.docx', queue: 'word-to-pdf', magic: '%PDF-' },
];

async function jobMetrics(spec, key) {
  const id = createHash('sha256').update(key).digest('hex');
  const { stdout } = await exec('docker', ['exec', prefix + '-redis', 'redis-cli', '--raw', 'HMGET', `bull:${spec.queue}:${id}`, 'timestamp', 'processedOn', 'finishedOn', 'data', 'returnvalue']);
  const [created, started, finished, raw, returned] = stdout.trim().split('\n');
  const data = JSON.parse(raw);
  return { createdAt: Number(created), startedAt: Number(started), finishedAt: Number(finished), queueMs: Number(started) - Number(created), runMs: Number(finished) - Number(started), processingVersion: data.processingVersion ?? null,
    resourcePolicy: data.resourcePolicy ?? null, id, output: JSON.parse(returned) };
}

function checkXlsx(output, status) {
  assert.equal(status.tables, 1);
  assert.equal(status.joinedTables, 5);
  assert.equal(status.repeatedHeaders, 5);
  assert.equal(status.typedCells, 18);
  const zip = unzipSync(output);
  const workbook = strFromU8(zip['xl/workbook.xml']);
  const table = workbook.match(/<sheet\b[^>]+>/g).find(tag => tag.includes('name="Trang 1 - Bảng 1"'));
  assert.ok(table);
  const sheetId = table.match(/sheetId="(\d+)"/)[1];
  const xml = strFromU8(zip[`xl/worksheets/sheet${sheetId}.xml`]);
  for (let index = 0; index < 6; index++) {
    const row = index + 2;
    assert.match(xml, new RegExp(`<c r="A${row}"[^>]*t="inlineStr"[^>]*><is><t>00${12 + index}</t>`));
    assert.match(xml, new RegExp(`<c r="B${row}"[^>]*><v>${1250000.5 + index * 1000000}</v>`));
    assert.match(xml, new RegExp(`<c r="C${row}"[^>]*><v>0\\.${125 + index * 10}</v>`));
  }
  const source = strFromU8(zip['xl/worksheets/sheet1.xml']);
  assert.ok(source.includes('1, 2, 3, 4, 5, 6'));
  assert.match(strFromU8(zip['xl/worksheets/sheet2.xml']), /6\.250\.000,50/);
  assert.ok(!Object.values(zip).some(bytes => strFromU8(bytes).includes('<f>')));
}

async function complete(spec, round) {
  const cookie = await session(), key = token();
  const large = round === 1 && !['media', 'office'].includes(spec.kind);
  const input = await readFile(join(root, 'fixtures', large ? 'large-' + spec.kind + '.pdf' : spec.file));
  const chunked = (round + specs.indexOf(spec)) % 2 === 0;
  const start = performance.now();
  const upload = await send(spec.route, cookie, key, input, chunked);
  assert.equal(upload.status, 202, `${spec.kind}: ${upload.body}`);
  let status;
  const deadline = Date.now() + 300_000;
  do {
    const response = await send(spec.poll, cookie, key);
    assert.equal(response.status, 200);
    status = JSON.parse(response.body);
    assert.ok(['queued', 'running', 'ready'].includes(status.state), `${spec.kind}: ${response.body}`);
    if (status.state !== 'ready') await sleep(200);
  } while (status.state !== 'ready' && Date.now() < deadline);
  assert.equal(status.state, 'ready', spec.kind);
  const output = await send(spec.result, cookie, key);
  assert.equal(output.status, 200);
  assert.ok(output.body.length > 100);
  if (spec.magic) assert.equal(output.body.subarray(0, spec.magic.length).toString(), spec.magic);
  else assert.equal(output.body.subarray(4, 8).toString(), 'ftyp');
  if (['xlsx', 'scan-xlsx'].includes(spec.kind)) checkXlsx(output.body, status);
  if (spec.kind === 'pptx' || spec.kind === 'editable-pptx') assert.equal(status.slides, 5);
  if (spec.kind === 'editable-pptx') assert.equal(status.fallbackPages, 3);
  await writeFile(join(root, 'results', `${round}-${spec.kind}.${spec.file.split('.').at(-1) === 'mp4' ? 'mp4' : spec.kind === 'office' || spec.kind === 'ocr' ? 'pdf' : spec.kind.includes('xlsx') ? 'xlsx' : spec.kind === 'docx' ? 'docx' : 'pptx'}`), output.body);
  const metrics = await jobMetrics(spec, key);
  const expectedVersions = { ocr: 'region-v1', docx: 'smart-v1', xlsx: 'data-v1', 'scan-xlsx': 'data-v1', pptx: null, 'editable-pptx': 'smart-v1', media: null, office: null };
  assert.equal(metrics.processingVersion, expectedVersions[spec.kind], spec.kind);
  if (['media', 'office'].includes(spec.kind)) assert.equal(metrics.resourcePolicy, null);
  else {
    assert.equal(metrics.resourcePolicy.version, 'resource-v1', spec.kind);
    assert.equal(metrics.resourcePolicy.kind, { ocr: 'ocr', docx: 'docx', xlsx: 'xlsx', 'scan-xlsx': 'scanXlsx', pptx: 'pptxImage', 'editable-pptx': 'pptxEditable' }[spec.kind]);
  }
  if (spec.kind === 'office') {
    const { stdout } = await exec('docker', ['exec', prefix + '-office', 'pdfinfo', `/data/jobs/${metrics.id}/${metrics.output.file}`]);
    assert.match(stdout, /Pages:\s+12\b/);
  }
  if (spec.kind === 'media') {
    const { stdout } = await exec('docker', ['exec', prefix + '-media', 'ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', `/data/media/${metrics.id}/${metrics.output.file}`]);
    assert.ok(Number(stdout) >= 11.9 && Number(stdout) <= 12.1, stdout);
  }
  return { round, kind: spec.kind, inputBytes: input.length, outputBytes: output.body.length, elapsedMs: performance.now() - start,
    chunked, atCurrentByteCeiling: large, status, ...metrics };
}

async function cgroup(name) {
  const { stdout } = await exec('docker', ['exec', name, 'sh', '-c', 'cat /sys/fs/cgroup/memory.current /sys/fs/cgroup/memory.peak /sys/fs/cgroup/memory.events /sys/fs/cgroup/memory.stat /sys/fs/cgroup/cpu.stat /sys/fs/cgroup/pids.current']);
  const lines = stdout.trim().split('\n');
  const result = { current: Number(lines[0]), peak: Number(lines[1]), pids: Number(lines.at(-1)) };
  for (const line of lines.slice(2, -1)) {
    const [key, value] = line.split(/\s+/);
    if (['anon', 'file', 'shmem', 'oom', 'oom_kill', 'usage_usec', 'nr_throttled', 'throttled_usec'].includes(key)) result[key] = Number(value);
  }
  return result;
}

async function sample() {
  const pairs = await Promise.all(containers.map(async name => [name, await cgroup(name)]));
  return { at: Date.now(), containers: Object.fromEntries(pairs) };
}

if (action === 'load') {
  const samples = [await sample()];
  let sampling = true;
  const monitor = (async () => {
    while (sampling) { await sleep(250); if (sampling) samples.push(await sample()); }
  })();
  let jobs;
  try {
    const rounds = Number(process.env.TEST_RESOURCE_ROUNDS ?? 2);
    assert.ok(Number.isInteger(rounds) && rounds >= 2 && rounds <= 4);
    jobs = await Promise.all(Array.from({ length: rounds }, (_, round) => specs.map(spec => complete(spec, round))).flat());
    await sleep(3000);
  } finally { sampling = false; await monitor; }
  samples.push(await sample());
  const ordered = jobs.map(job => job.elapsedMs).sort((a, b) => a - b);
  const percentile = fraction => ordered[Math.ceil(ordered.length * fraction) - 1];
  const times = key => jobs.map(job => job[key]).sort((a, b) => a - b);
  const timing = key => { const values = times(key); return { p50: values[Math.ceil(values.length * .5) - 1], p95: values[Math.ceil(values.length * .95) - 1] }; };
  let active = 0, peakActive = 0;
  for (const [, delta] of jobs.flatMap(job => [[job.startedAt, 1], [job.finishedAt, -1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1])) { active += delta; peakActive = Math.max(peakActive, active); }
  const peaks = Object.fromEntries(containers.map(name => [name, Math.max(...samples.map(s => s.containers[name].current))]));
  const kernelPeaks = Object.fromEntries(containers.map(name => [name, samples.at(-1).containers[name].peak]));
  const baseline = samples[0], idle = samples.at(-1);
  for (const name of containers) {
    assert.equal(idle.containers[name].oom_kill - baseline.containers[name].oom_kill, 0, name);
    assert.equal(idle.containers[name].oom - baseline.containers[name].oom, 0, name);
  }
  const result = { localOnly: true, simultaneousSubmission: true, jobsPerQueue: jobs.length / specs.length, jobCount: jobs.length, peakActiveJobs: peakActive, p50Ms: percentile(.5), p95Ms: percentile(.95), queueMs: timing('queueMs'), runMs: timing('runMs'),
    sampledConcurrentAggregatePeak: Math.max(...samples.map(s => Object.values(s.containers).reduce((total, x) => total + x.current, 0))),
    sumIndividualSampledPeaks: Object.values(peaks).reduce((a, b) => a + b), sampledPeaks: peaks, kernelPeaks,
    baseline, idle, jobs, samples };
  await writeFile(join(root, 'load.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ jobCount: jobs.length, p50Ms: result.p50Ms, p95Ms: result.p95Ms, aggregatePeak: result.sampledConcurrentAggregatePeak, samples: samples.length }));
} else if (action === 'bytes') {
  const capabilities = await (await fetch(base + '/api/capabilities')).json();
  const limit = capabilities.pdfResources.limits.pptxImage.maxBytes;
  assert.ok(limit >= 100_000 && limit <= 30_000_000);
  const source = await readFile(join(root, 'fixtures/native.pdf'));
  const results = [];
  for (const chunked of [false, true]) for (const size of [limit - 1, limit, limit + 1]) {
    const payload = Buffer.alloc(size, 32); source.copy(payload);
    const cookie = await session(), key = token();
    const result = await send('/api/pdf-to-pptx', cookie, key, payload, chunked);
    assert.equal(result.status, size > limit ? 413 : 202, result.body.toString());
    results.push({ chunked, size, status: result.status });
    if (result.status === 202) {
      let value;
      do { const response = await send('/api/pdf-to-pptx', cookie, key); value = JSON.parse(response.body); if (value.state === 'queued' || value.state === 'running') await sleep(200); }
      while (value.state === 'queued' || value.state === 'running');
      assert.equal(value.state, 'ready', JSON.stringify(value));
      assert.equal(value.slides, 1);
    }
  }
  await writeFile(join(root, 'byte-boundaries.json'), JSON.stringify({ limit, results }, null, 2));
  console.log('PASS known and missing Content-Length: near/exact accepted; above rejected');
} else if (action === 'abort') {
  const cookie = await session(), key = token();
  const id = createHash('sha256').update(key).digest('hex');
  await new Promise(resolve => {
    const req = request(new URL('/api/pdf-to-pptx', base), { method: 'POST', headers: {
      cookie, 'x-job-token': key, 'content-type': 'application/pdf', 'transfer-encoding': 'chunked',
    } });
    req.on('error', resolve);
    req.write(Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(65536, 32)]));
    setTimeout(() => { req.destroy(); resolve(); }, 150);
  });
  await sleep(1500);
  const files = await readdir(join(root, 'data/pptx', id)).catch(error => error.code === 'ENOENT' ? [] : Promise.reject(error));
  assert.ok(!files.includes('source') && !files.some(file => file.startsWith('upload-')), files);
  const sessionId = cookie.split('=')[1];
  const { stdout } = await exec('docker', ['exec', prefix + '-redis', 'redis-cli', '--raw', 'ZSCORE', `quota:${sessionId}:active`, 'pptx:' + id]);
  assert.equal(stdout.trim(), '');
  const invalidKey = token();
  const invalid = await send('/api/pdf-to-pptx', cookie, invalidKey, Buffer.alloc(1024, 33), true);
  assert.equal(invalid.status, 422);
  assert.equal((await send('/api/pdf-to-pptx/result', cookie, invalidKey)).status, 404);
  const invalidId = createHash('sha256').update(invalidKey).digest('hex');
  const invalidFiles = await readdir(join(root, 'data/pptx', invalidId)).catch(error => error.code === 'ENOENT' ? [] : Promise.reject(error));
  assert.ok(!invalidFiles.includes('source') && !invalidFiles.some(file => file.startsWith('upload-')), invalidFiles);
  await writeFile(join(root, 'abort.json'), JSON.stringify({ uploadCancelled: true, stagingClean: true, quotaReleased: true, invalidSignature: invalid.status, noPartialResult: true }, null, 2));
  console.log('PASS aborted chunked upload and invalid signature: no source/stage/quota leak or partial result');
} else throw new Error('Expected load, bytes or abort');
