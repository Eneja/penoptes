'use strict';

// UCDP's GED API requires an access token. Without one every request answers
// 401, and both UCDP writers then keep an empty conflict:ucdp-events:v1.
// UCDP publishes the same annual and monthly candidate releases as public
// downloads on ucdp.uu.se, with the same columns as the API. This module
// serves those files in the API's page shape, so the shared window, merge and
// publication logic works unchanged when the API refuses the request.

const { inflateRaw } = require('node:zlib');
const { Readable } = require('node:stream');

const DOWNLOAD_ORIGIN = 'https://ucdp.uu.se/downloads';
const PAGE_SIZE = 1000;
const USER_AGENT = 'Mozilla/5.0 (compatible; PanoptesFeedFetcher/1.0; +https://app.panoptes.space)';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
// The annual archive is about 39 MB and ucdp.uu.se serves each connection
// slowly, so it is downloaded as parallel byte ranges.
const RANGE_PARTS = 8;
const RANGE_TIMEOUT_MS = 200_000;
const FILE_TIMEOUT_MS = 60_000;
// Annual rows older than this are outside every trailing window the writers build.
const ANNUAL_RETAIN_YEARS = 3;

const cache = new Map();

function httpError(message, status) {
  return Object.assign(new Error(message), { status });
}

/** Download URL and kind for an API version string, or null for versions UCDP does not publish as files. */
function downloadForVersion(version) {
  const text = String(version || '');
  const annual = /^(\d{2})\.1$/.exec(text);
  if (annual) {
    return { kind: 'annual', url: `${DOWNLOAD_ORIGIN}/ged/ged${annual[1]}1-csv.zip` };
  }
  const candidate = /^(\d{2})\.0\.(\d{1,2})$/.exec(text);
  if (candidate && Number(candidate[2]) >= 1 && Number(candidate[2]) <= 12) {
    return { kind: 'candidate', url: `${DOWNLOAD_ORIGIN}/candidateged/GEDEvent_v${candidate[1]}_0_${Number(candidate[2])}.csv` };
  }
  return null;
}

async function fetchBuffer(fetchImpl, url, { timeoutMs, headers = {}, expectedStatus = [200] } = {}) {
  const response = await fetchImpl(url, {
    headers: { 'User-Agent': USER_AGENT, ...headers },
    signal: AbortSignal.timeout(timeoutMs),
    redirect: 'follow',
  });
  if (!expectedStatus.includes(response.status)) {
    await response.arrayBuffer().catch(() => {});
    throw httpError(`UCDP download ${url}: HTTP ${response.status}`, response.status);
  }
  return { status: response.status, headers: response.headers, body: Buffer.from(await response.arrayBuffer()) };
}

async function downloadArchive(fetchImpl, url) {
  const probe = await fetchBuffer(fetchImpl, url, {
    timeoutMs: FILE_TIMEOUT_MS,
    headers: { Range: 'bytes=0-0' },
    expectedStatus: [200, 206],
  });
  if (probe.status === 200) return probe.body;
  const total = Number(String(probe.headers.get('content-range') || '').split('/')[1]);
  if (!Number.isSafeInteger(total) || total <= 0) {
    return (await fetchBuffer(fetchImpl, url, { timeoutMs: RANGE_TIMEOUT_MS })).body;
  }
  const size = Math.ceil(total / RANGE_PARTS);
  const parts = await Promise.all(Array.from({ length: RANGE_PARTS }, async (_unused, index) => {
    const start = index * size;
    const end = Math.min(total - 1, start + size - 1);
    if (start > end) return Buffer.alloc(0);
    const part = await fetchBuffer(fetchImpl, url, {
      timeoutMs: RANGE_TIMEOUT_MS,
      headers: { Range: `bytes=${start}-${end}` },
      expectedStatus: [206],
    });
    if (part.body.length !== end - start + 1) {
      throw new Error(`UCDP download ${url}: range ${start}-${end} returned ${part.body.length} bytes`);
    }
    return part.body;
  }));
  return Buffer.concat(parts);
}

/** The first file of a ZIP archive, inflated. Sizes come from the central directory, which also covers archives written with data descriptors. */
function unzipFirstFile(zip) {
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65_557); i--) {
    if (zip.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('UCDP archive has no central directory');
  const centralOffset = zip.readUInt32LE(eocd + 16);
  if (zip.readUInt32LE(centralOffset) !== 0x02014b50) throw new Error('UCDP archive central directory is malformed');
  const method = zip.readUInt16LE(centralOffset + 10);
  const compressedSize = zip.readUInt32LE(centralOffset + 20);
  const localOffset = zip.readUInt32LE(centralOffset + 42);
  if (zip.readUInt32LE(localOffset) !== 0x04034b50) throw new Error('UCDP archive local header is malformed');
  const dataStart = localOffset + 30 + zip.readUInt16LE(localOffset + 26) + zip.readUInt16LE(localOffset + 28);
  const compressed = zip.subarray(dataStart, dataStart + compressedSize);
  if (method === 0) return Promise.resolve(compressed);
  if (method !== 8) return Promise.reject(new Error(`UCDP archive uses unsupported compression method ${method}`));
  return new Promise((resolve, reject) => {
    inflateRaw(compressed, { maxOutputLength: 1024 * 1024 * 1024 }, (error, result) => (error ? reject(error) : resolve(result)));
  });
}

/** Parse CSV text into row objects, honouring quoted fields that contain commas, quotes or line breaks. */
async function parseCsvRows(buffer, keepRow = () => true) {
  const rows = [];
  let headers = null;
  let record = [];
  let field = '';
  let quoted = false;
  let pendingQuote = false;

  const endField = () => { record.push(field); field = ''; };
  const endRecord = () => {
    endField();
    if (!headers) {
      headers = record.map((name, index) => (index === 0 ? name.replace(/^\uFEFF/, '') : name));
    } else if (record.length > 1 || record[0] !== '') {
      const row = {};
      headers.forEach((name, index) => { row[name] = record[index] ?? ''; });
      if (keepRow(row)) rows.push(row);
    }
    record = [];
  };

  const stream = Readable.from(buffer).setEncoding('utf8');
  for await (const chunk of stream) {
    for (let i = 0; i < chunk.length; i++) {
      const ch = chunk[i];
      if (pendingQuote) {
        pendingQuote = false;
        if (ch === '"') { field += '"'; continue; }
        quoted = false;
      }
      if (quoted) {
        if (ch === '"') pendingQuote = true;
        else field += ch;
        continue;
      }
      if (ch === '"' && field === '') quoted = true;
      else if (ch === ',') endField();
      else if (ch === '\n') endRecord();
      else if (ch !== '\r') field += ch;
    }
  }
  if (pendingQuote) quoted = false;
  if (field !== '' || record.length > 0) endRecord();
  if (!headers || !headers.includes('id') || !headers.includes('date_start')) {
    throw new Error('UCDP download is not a GED event CSV');
  }
  return rows;
}

async function loadVersion(fetchImpl, version, nowMs) {
  const download = downloadForVersion(version);
  if (!download) throw httpError(`UCDP has no download for version ${version}`, 404);
  if (download.kind === 'annual') {
    const archive = await downloadArchive(fetchImpl, download.url);
    const csv = await unzipFirstFile(archive);
    const cutoff = `${new Date(nowMs).getUTCFullYear() - ANNUAL_RETAIN_YEARS}-01-01`;
    return parseCsvRows(csv, (row) => String(row.date_start || '') >= cutoff);
  }
  const file = await fetchBuffer(fetchImpl, download.url, { timeoutMs: FILE_TIMEOUT_MS });
  return parseCsvRows(file.body);
}

function cachedVersion(fetchImpl, version, nowMs) {
  const hit = cache.get(version);
  if (hit && nowMs - hit.at < CACHE_TTL_MS) return hit.promise;
  const promise = loadVersion(fetchImpl, version, nowMs);
  cache.set(version, { at: nowMs, promise });
  promise.catch(() => {
    if (cache.get(version)?.promise === promise) cache.delete(version);
  });
  return promise;
}

function filterByDate(rows, query) {
  const start = query?.StartDate ? String(query.StartDate).slice(0, 10) : '';
  const end = query?.EndDate ? String(query.EndDate).slice(0, 10) : '';
  if (!start && !end) return rows;
  return rows.filter((row) => {
    const day = String(row.date_start || '').slice(0, 10);
    return (!start || day >= start) && (!end || day <= end);
  });
}

/**
 * A page fetcher with the signature of the API fetchers in the UCDP writers:
 * (version, page, timeoutMs, query) -> { Result, TotalPages, TotalCount }.
 */
function createUcdpDownloadFetcher({ fetchImpl = (...args) => globalThis.fetch(...args), now = Date.now, pageSize = PAGE_SIZE } = {}) {
  return async (version, page, _timeoutMs, query = {}) => {
    const rows = filterByDate(await cachedVersion(fetchImpl, String(version), now()), query);
    const index = Math.max(0, Number(page) || 0);
    return {
      Result: rows.slice(index * pageSize, (index + 1) * pageSize),
      TotalPages: Math.max(1, Math.ceil(rows.length / pageSize)),
      TotalCount: rows.length,
    };
  };
}

/**
 * Use the API while it answers, and the public downloads when it refuses the
 * request for lack of a token or fails. A download that is also unavailable
 * rethrows the API error, keeping its status for the unpublished-release check.
 */
function withUcdpDownloadFallback(apiFetch, { downloadFetch = createUcdpDownloadFetcher(), logger = console } = {}) {
  let announced = false;
  return async (version, page, timeoutMs, query = {}) => {
    try {
      return await apiFetch(version, page, timeoutMs, query);
    } catch (apiError) {
      if (apiError?.code === 'UCDP_FETCH_DEADLINE') throw apiError;
      try {
        const result = await downloadFetch(version, page, timeoutMs, query);
        if (!announced) {
          announced = true;
          logger.warn(`  UCDP API unavailable (${apiError?.message || apiError}); reading UCDP's public downloads instead`);
        }
        return result;
      } catch (downloadError) {
        if (Number(apiError?.status) === 400 || Number(apiError?.status) === 404) throw apiError;
        if (Number(downloadError?.status) === 404) throw Object.assign(downloadError, { status: 404 });
        throw apiError;
      }
    }
  };
}

function clearUcdpDownloadCache() {
  cache.clear();
}

module.exports = {
  createUcdpDownloadFetcher,
  withUcdpDownloadFallback,
  downloadForVersion,
  parseCsvRows,
  unzipFirstFile,
  clearUcdpDownloadCache,
};
