import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mapGdeltExportToConflictEvents } from '../scripts/_conflict-gdelt-bulk.mjs';
import { fetchPublicFirmsGlobal, FIRMS_PUBLIC_GLOBAL_FILES } from '../scripts/wildfire/firms-area.mjs';

function gdeltRow(overrides) {
  const fields = Array(61).fill('');
  Object.assign(fields, {
    0: '1339276968', 25: '1', 26: '181', 28: '18', 29: '4',
    51: '4', 52: 'Abuja, Abuja Federal Capital Territory, Nigeria', 53: 'NI',
    56: '9.08333', 57: '7.53333', 59: '20261222200000',
    60: 'https://www.premiumtimesng.com/news/x',
  }, overrides);
  return fields.join('\t');
}

test('GDELT conflict events keep the action coordinates the map needs', () => {
  const [located, unlocated, invalid] = mapGdeltExportToConflictEvents([
    gdeltRow({}),
    gdeltRow({ 0: '2', 51: '0', 56: '', 57: '' }),
    gdeltRow({ 0: '3', 56: '95', 57: '7.5' }),
  ].join('\n'));
  assert.deepEqual(located.location, { latitude: 9.08333, longitude: 7.53333 });
  assert.equal(located.locationName, 'Abuja, Abuja Federal Capital Territory, Nigeria');
  assert.equal(unlocated.location, undefined);
  assert.equal(invalid.location, undefined);
});

test('public FIRMS files provide worldwide detections without a MAP_KEY', async () => {
  const now = Date.parse('2026-12-22T12:00:00Z');
  const viirs = [
    'latitude,longitude,bright_ti4,scan,track,acq_date,acq_time,satellite,confidence,version,bright_ti5,frp,daynight',
    '9.10,7.40,330.1,0.4,0.4,2026-12-22,0100,N20,nominal,2.0NRT,290,12.5,N',
    '10.20,8.10,390.0,0.4,0.4,2026-12-22,0200,N20,high,2.0NRT,300,95,D',
    '11.00,9.00,300.0,0.4,0.4,2026-12-19,0200,N20,low,2.0NRT,280,1,D',
  ].join('\n');
  const modis = [
    'latitude,longitude,brightness,scan,track,acq_date,acq_time,satellite,confidence,version,bright_t31,frp,daynight',
    '9.10,7.40,301.6,1.5,1.2,2026-12-22,0030,A,42,6.1NRT,269.6,20.1,N',
    '-3.10,30.10,320.0,1.5,1.2,2026-12-22,0045,A,91,6.1NRT,280,30,N',
  ].join('\n');
  const requested = [];
  const fetchFn = async (url) => {
    requested.push(url);
    if (url.includes('modis')) return new Response(modis);
    if (url.includes('suomi')) return new Response(viirs.split('\n')[0]);
    if (url.includes('noaa-21')) return new Response('unavailable', { status: 503 });
    return new Response(viirs);
  };
  const result = await fetchPublicFirmsGlobal({ fetchFn, now: () => now, logger: { log() {}, error() {} } });
  assert.equal(requested.length, FIRMS_PUBLIC_GLOBAL_FILES.length);
  assert.ok(requested.every((url) => !url.includes('/api/area/csv/')));
  // The detection older than 24 hours is dropped.
  assert.equal(result.fireDetections.length, 4);
  const byId = Object.fromEntries(result.fireDetections.map((d) => [d.id, d]));
  assert.equal(byId['9.10-7.40-2026-12-22-0100'].confidence, 'FIRE_CONFIDENCE_NOMINAL');
  assert.equal(byId['10.20-8.10-2026-12-22-0200'].possibleExplosion, true);
  assert.equal(byId['-3.10-30.10-2026-12-22-0045'].confidence, 'FIRE_CONFIDENCE_HIGH');
  assert.equal(byId['-3.10-30.10-2026-12-22-0045'].brightness, 320);
  assert.equal(result._firmsFulfilledCalls, 3);
  assert.equal(result._firmsFailedCalls, 0);
});

test('the wildfire seeder reads the public files when no FIRMS key is configured', () => {
  const source = readFileSync(new URL('../scripts/seed-fire-detections.mjs', import.meta.url), 'utf8');
  assert.match(source, /apiKey\s*\?\s*fetchAllFirmsRegions\(apiKey, \{ diagnosticContext \}\)\s*:\s*fetchPublicFirmsGlobal\(\)/);
  assert.doesNotMatch(source, /is required but not set\. Refusing to run/);
});
