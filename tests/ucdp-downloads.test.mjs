import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const downloads = require('../scripts/shared/ucdp-downloads.cjs');

const HEADER = 'id,type_of_violence,side_a,source_article,latitude,longitude,country,date_start,best';

function csv(rows) {
  return [HEADER, ...rows].join('\n') + '\n';
}

function zipWithDescriptor(name, content) {
  const compressed = deflateRawSync(content);
  const nameBytes = Buffer.from(name);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(8, 8);
  local.writeUInt16LE(0x8, 6);
  local.writeUInt16LE(nameBytes.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(compressed.length, 20);
  central.writeUInt32LE(content.length, 24);
  central.writeUInt16LE(nameBytes.length, 28);
  const localSize = 30 + nameBytes.length + compressed.length;
  central.writeUInt32LE(0, 42);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(localSize, 16);
  return Buffer.concat([local, nameBytes, compressed, central, nameBytes, eocd]);
}

function response(status, body, headers = {}) {
  return new Response(body, { status, headers });
}

test('download URLs follow the annual and monthly candidate version names', () => {
  assert.deepEqual(downloads.downloadForVersion('26.1'), {
    kind: 'annual',
    url: 'https://ucdp.uu.se/downloads/ged/ged261-csv.zip',
  });
  assert.deepEqual(downloads.downloadForVersion('26.0.11'), {
    kind: 'candidate',
    url: 'https://ucdp.uu.se/downloads/candidateged/GEDEvent_v26_0_11.csv',
  });
  assert.equal(downloads.downloadForVersion('26.01.26.09'), null);
});

test('CSV parsing keeps quoted commas, quotes and line breaks inside a field', async () => {
  const rows = await downloads.parseCsvRows(Buffer.from(csv([
    '1,3,Government,"Outlet, 2026-01-08, ""Quoted""\nheadline",9.08,7.53,Nigeria,2026-01-07 00:00:00.000,1',
    '2,1,Army,Plain,10.5,7.4,Nigeria,2026-01-08 00:00:00.000,2',
  ])));
  assert.equal(rows.length, 2);
  assert.equal(rows[0].source_article, 'Outlet, 2026-01-08, "Quoted"\nheadline');
  assert.equal(rows[0].country, 'Nigeria');
  assert.equal(rows[1].id, '2');
});

test('archives written with data descriptors are inflated from the central directory', async () => {
  const content = Buffer.from(csv(['7,1,Army,Plain,12.0,8.6,Nigeria,2025-12-01 00:00:00.000,3']));
  const inflated = await downloads.unzipFirstFile(zipWithDescriptor('GEDEvent_v26_1.csv', content));
  assert.equal(inflated.toString('utf8'), content.toString('utf8'));
});

test('candidate downloads are served as API-shaped pages and missing releases answer 404', async () => {
  downloads.clearUcdpDownloadCache();
  const rows = Array.from({ length: 1500 }, (_, i) => `${i},1,Army,Plain,9,8,Nigeria,2026-11-${String((i % 28) + 1).padStart(2, '0')} 00:00:00.000,1`);
  const requested = [];
  const fetchImpl = async (url) => {
    requested.push(url);
    if (url.endsWith('GEDEvent_v26_0_11.csv')) return response(200, csv(rows));
    return response(404, 'not found');
  };
  const fetchPage = downloads.createUcdpDownloadFetcher({ fetchImpl });
  const first = await fetchPage('26.0.11', 0);
  const second = await fetchPage('26.0.11', 1);
  assert.equal(first.TotalCount, 1500);
  assert.equal(first.TotalPages, 2);
  assert.equal(first.Result.length, 1000);
  assert.equal(second.Result.length, 500);
  assert.equal(requested.filter((url) => url.endsWith('GEDEvent_v26_0_11.csv')).length, 1);
  await assert.rejects(fetchPage('26.0.12', 0), (error) => error.status === 404);
});

test('annual downloads honour the StartDate and EndDate filters', async () => {
  downloads.clearUcdpDownloadCache();
  const content = Buffer.from(csv([
    '1,1,Army,Plain,9,8,Nigeria,2025-09-01 00:00:00.000,1',
    '2,1,Army,Plain,9,8,Nigeria,2025-12-15 00:00:00.000,1',
    '3,1,Army,Plain,9,8,Nigeria,2024-01-15 00:00:00.000,1',
  ]));
  const archive = zipWithDescriptor('GEDEvent_v26_1.csv', content);
  const fetchImpl = async (_url, init) => {
    const range = init?.headers?.Range;
    if (!range) return response(200, archive);
    const [start, end] = range.replace('bytes=', '').split('-').map(Number);
    const last = Math.min(end, archive.length - 1);
    return response(206, archive.subarray(start, last + 1), {
      'content-range': `bytes ${start}-${last}/${archive.length}`,
    });
  };
  const fetchPage = downloads.createUcdpDownloadFetcher({ fetchImpl, now: () => Date.parse('2026-12-22') });
  const page = await fetchPage('26.1', 0, undefined, { StartDate: '2025-08-24', EndDate: '2025-12-31' });
  assert.deepEqual(page.Result.map((row) => row.id), ['1', '2']);
});

test('the API is used when it answers and public downloads replace a token refusal', async () => {
  const calls = [];
  const ok = downloads.withUcdpDownloadFallback(
    async () => ({ Result: [{ id: 'api' }] }),
    { downloadFetch: async () => { calls.push('download'); return { Result: [] }; } },
  );
  assert.deepEqual((await ok('26.1', 0)).Result, [{ id: 'api' }]);
  assert.deepEqual(calls, []);

  const refused = downloads.withUcdpDownloadFallback(
    async () => { throw Object.assign(new Error('UCDP GED API error (26.1, page 0): 401'), { status: 401 }); },
    { downloadFetch: async () => ({ Result: [{ id: 'download' }] }), logger: { warn() {} } },
  );
  assert.deepEqual((await refused('26.1', 0)).Result, [{ id: 'download' }]);
});

test('an unpublished candidate keeps the API status when its download is missing too', async () => {
  const fetchPage = downloads.withUcdpDownloadFallback(
    async () => { throw Object.assign(new Error('UCDP GED API error (26.0.12, page 0): 400'), { status: 400 }); },
    { downloadFetch: async () => { throw Object.assign(new Error('missing'), { status: 404 }); }, logger: { warn() {} } },
  );
  await assert.rejects(fetchPage('26.0.12', 0), (error) => error.status === 400);
});
