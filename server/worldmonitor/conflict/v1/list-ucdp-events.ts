import type {
  ServerContext,
  ListUcdpEventsRequest,
  ListUcdpEventsResponse,
  UcdpViolenceEvent,
} from '../../../../src/generated/server/worldmonitor/conflict/v1/service_server';
import { getLargeRawJson } from '../../../_shared/redis';
import { markNoStoreFallbackResponse } from '../../../_shared/response-headers';
import { resolveCountryCode } from '../../../../shared/country-code-resolve';

const CACHE_KEY = 'conflict:ucdp-events:v1';

// All UCDP fetching happens on Railway (ais-relay.cjs seedUcdpEvents loop).
// This handler reads pre-seeded data from Redis only.
// Gold standard: Vercel reads, Railway writes.

export async function listUcdpEvents(
  ctx: ServerContext,
  req: ListUcdpEventsRequest,
): Promise<ListUcdpEventsResponse> {
  try {
    // The canonical feed is about 1.4 MB. The ordinary GET deadline is sized
    // for small keys and was aborting this read, which the map then treated as
    // an empty conflict layer.
    const raw = await getLargeRawJson(CACHE_KEY) as { events?: UcdpViolenceEvent[]; candidateVersion?: string | null } | null;
    if (!raw?.events?.length) return markNoStoreFallbackResponse(ctx.request, { events: [], pagination: undefined, candidateVersion: '' });
    let events = raw.events;
    if (req.country) {
      const country = resolveCountryCode(req.country);
      events = country ? events.filter((e) => resolveCountryCode(e.country) === country) : [];
    }
    return { events, pagination: undefined, candidateVersion: raw.candidateVersion ?? '' };
  } catch {
    return markNoStoreFallbackResponse(ctx.request, { events: [], pagination: undefined, candidateVersion: '' });
  }
}
