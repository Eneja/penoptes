import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import {
  MCP_CANONICAL_ENDPOINT,
  MCP_CANONICAL_ORIGIN,
  MCP_PRODUCTION_ALIAS_LABELS,
  MCP_RETIRED_ALIAS_LABELS,
  MCP_SERVED_ALIAS_LABELS,
  MCP_PRODUCT_PATHS,
  isMcpAliasRequest,
  mcpCanonicalLocation,
  normalizeMcpHost,
} from '../shared/mcp-host-policy.ts';

describe('shared/mcp-host-policy', () => {
  it('does not classify the canonical apex, localhost, preview, or unknown hosts', () => {
    for (const path of MCP_PRODUCT_PATHS) {
      assert.equal(isMcpAliasRequest('panoptes.space', path), false, path);
    }
    assert.equal(isMcpAliasRequest('localhost', '/mcp'), false);
    assert.equal(isMcpAliasRequest('127.0.0.1', '/mcp'), false);
    assert.equal(isMcpAliasRequest('worldmonitor-feature.vercel.app', '/mcp'), false);
    assert.equal(isMcpAliasRequest('staging.panoptes.space', '/mcp'), false);
    assert.equal(isMcpAliasRequest('app.panoptes.space', '/docs/mcp'), false);
  });

  it('splits the production aliases into served and retired labels', () => {
    assert.deepEqual([...MCP_SERVED_ALIAS_LABELS], ['api', 'app', 'www']);
    assert.deepEqual(
      [...MCP_RETIRED_ALIAS_LABELS].sort(),
      MCP_PRODUCTION_ALIAS_LABELS.filter((label) => !['api', 'app', 'www'].includes(label)).sort(),
    );
  });

  it('serves the transport paths on served aliases but keeps their well-known cards on the policy', () => {
    for (const label of MCP_SERVED_ALIAS_LABELS) {
      const host = `${label}.panoptes.space`;
      assert.equal(isMcpAliasRequest(host, '/mcp'), false);
      assert.equal(isMcpAliasRequest(host, '/api/mcp'), false);
      assert.equal(isMcpAliasRequest(`${label.toUpperCase()}.panoptes.space:443.`, '/mcp'), false);
      assert.equal(isMcpAliasRequest(host, '/.well-known/mcp'), true);
      assert.equal(isMcpAliasRequest(host, '/.well-known/mcp.json'), true);
    }
  });

  it('classifies retired production aliases on every product path', () => {
    for (const label of MCP_RETIRED_ALIAS_LABELS) {
      for (const path of MCP_PRODUCT_PATHS) {
        assert.equal(
          isMcpAliasRequest(`${label}.panoptes.space`, path),
          true,
          `${label} ${path}`,
        );
      }
    }
  });

  it('strips a trailing DNS dot and a port before matching', () => {
    assert.equal(normalizeMcpHost('WWW.panoptes.space:443.'), 'www.panoptes.space');
    assert.equal(normalizeMcpHost('APP.panoptes.space:443.'), 'app.panoptes.space');
    assert.equal(isMcpAliasRequest('tech.panoptes.space.', '/mcp'), true);
    assert.equal(isMcpAliasRequest('WWW.panoptes.space:443.', '/mcp'), false);
  });

  it('maps /api/mcp to the canonical endpoint and keeps well-known paths', () => {
    assert.equal(mcpCanonicalLocation('/api/mcp'), MCP_CANONICAL_ENDPOINT);
    assert.equal(mcpCanonicalLocation('/mcp'), MCP_CANONICAL_ENDPOINT);
    assert.equal(mcpCanonicalLocation('/.well-known/mcp'), `${MCP_CANONICAL_ORIGIN}/.well-known/mcp`);
    assert.equal(
      mcpCanonicalLocation('/.well-known/mcp.json'),
      `${MCP_CANONICAL_ORIGIN}/.well-known/mcp.json`,
    );
  });
});
