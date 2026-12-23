import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';

async function loadRelatedAssets() {
  const result = await build({
    entryPoints: ['src/services/related-assets.ts'],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    logLevel: 'silent',
    define: { 'import.meta.env': '{"DEV":false}' },
  });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0]!.text).toString('base64')}`);
}

test('Nigeria infrastructure includes country pipelines and cable landings beyond the centroid radius', async () => {
  const service = await loadRelatedAssets();
  await service.preloadInfrastructureTables();
  // Approximate Nigeria bbox center. Lagos landings and the Bonny pipeline
  // midpoint are both farther than the 300 km nearby-asset radius.
  const assets = service.getCountryInfrastructure(9.082, 8.6753, 'NG', ['pipeline', 'cable', 'datacenter', 'base', 'nuclear']);
  const pipelines = assets.filter((asset: { type: string }) => asset.type === 'pipeline');
  const cables = assets.filter((asset: { type: string }) => asset.type === 'cable');
  assert.ok(pipelines.some((asset: { id: string }) => asset.id === 'nigeria-bonny'));
  assert.ok(pipelines.some((asset: { id: string }) => asset.id === 'forcados-escravos'));
  assert.ok(cables.some((asset: { id: string }) => asset.id === 'mainone'));
  assert.ok(cables.some((asset: { id: string }) => asset.id === '2africa'));
  assert.ok(pipelines.every((asset: { distanceKm: number }) => asset.distanceKm > 300));
  assert.ok(cables.every((asset: { distanceKm: number }) => asset.distanceKm > 300));
});
