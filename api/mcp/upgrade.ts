/**
 * MCP paid-funnel upgrade attribution (#6716).
 *
 * Re-exports the shared constants and denial helpers used by the MCP edge
 * path. Checkout metadata round-trip lives in convex/payments/*; the
 * campaign marker itself is owned by `shared/mcp-attribution.ts`.
 */

import {
  MCP_UPGRADE_URL,
  mcpFreeUpgradeUrl,
} from '../../shared/mcp-attribution';
import { BILLING_PORTAL_URL } from '../../server/_shared/entitlement-coverage';
import { mcpOfferPlan, recommendedPlanFor, recommendedPlanForFeature } from './plan-offers';
import type { McpPlanFeature } from './types';

export {
  MCP_ATTRIBUTION_SOURCE,
  MCP_ELIGIBLE_USER_TTL_SECONDS,
  MCP_FREE_UPGRADE_BASE_URL,
  MCP_FREE_UPGRADE_RETURN_URL,
  MCP_UPGRADE_URL,
  MCP_UPGRADE_UTM_CAMPAIGN,
  MCP_UPGRADE_UTM_MEDIUM,
  MCP_UPGRADE_UTM_SOURCE,
  MCP_UPGRADE_WEB_ATTRIBUTION_SOURCE,
  isMcpAttributionSource,
  mcpEligibleUserKey,
  mcpFreeUpgradeUrl,
  normalizeCheckoutAttributionSource,
  readMcpAttributionFromSearch,
} from '../../shared/mcp-attribution';

/**
 * Denial reasons whose copy is a constant — the whole answer is known without
 * looking at the caller.
 */
export type McpStaticDenialReason =
  | 'no-account'
  | 'allowance-exhausted'
  | 'upgrade-required'
  | 'lapsed-subscription'
  | 'payment-failed';

/** Machine-readable denial reasons agents can branch on. */
export type McpDenialReason = McpStaticDenialReason | 'quota-exceeded';

/** Denials a paid plan answers, so they name the plan to move to. */
type McpUpgradeableReason = 'allowance-exhausted' | 'upgrade-required' | 'quota-exceeded';

/**
 * A denial to build, carrying whatever that reason's copy and payload need.
 *
 * `quota-exceeded` is the one reason whose answer depends on the caller: the
 * limit that actually rejected, and whether that limit is the shared REST
 * budget (post-`API_RATE_LIMIT_ENFORCE`, an API-tier exhaustion can be entirely
 * REST-driven, so "you have used your MCP quota" would be a lie). Modelling it
 * as a variant rather than optional fields on a flat object means a quota
 * denial without its limit cannot be built at all.
 *
 * `upgradeFrom` is the caller's current plan key (`'free'` on the free-account
 * allowance). Set it only for a user-bound caller; the denial then names the
 * plan to move to.
 *
 * `planFeature` marks an `upgrade-required` refusal for one tool whose plan
 * flag the caller lacks (#10451). The reason stays `upgrade-required`, so
 * clients that branch on it keep working; the copy and the recommended plan
 * name the plans that carry the flag instead of the next tier up.
 *
 * `paymentFailed` marks a spent free allowance whose owner is paused after a
 * failed renewal (#11213). It carries no `upgradeFrom`: checkout is blocked
 * while the hold lasts, so the denial points at the billing portal instead.
 *
 * `apiKey` marks a free account calling through a `wm_` API key. Every Pro
 * plan has `apiAccess: false`, so buying Pro would leave the key refused; the
 * copy and link name an API plan instead.
 */
export type McpDenial =
  | { reason: McpStaticDenialReason; upgradeFrom?: string; apiKey?: true }
  | { reason: 'allowance-exhausted'; paymentFailed: true; upgradeFrom?: undefined }
  | { reason: 'upgrade-required'; planFeature: McpPlanFeature; upgradeFrom?: string; apiKey?: true }
  | {
      reason: 'quota-exceeded';
      /** The daily limit the reservation ENFORCED, so copy and cap agree. */
      limit: number;
      /** True when REST requests spend this same budget. */
      sharedWithRestApi: boolean;
      /**
       * Set only for an Enterprise contract account's pool: the contract
       * allowance, while `limit` is the safety limit (allowance × breaker
       * multiple) that tripped. A contract has no self-serve step up, so the
       * denial carries no upgrade advice and ignores `upgradeFrom`.
       */
      allowance?: number;
      upgradeFrom?: string;
    };

/**
 * The plan a denial names. It is a fact for the agent to relay; buying it
 * happens on the pricing page at `upgradeUrl`, never through a tool.
 */
interface McpPlanHint {
  recommendedPlan?: string;
}

/**
 * The `error.data` block. Every reason carries `{reason, nextStep, upgradeUrl}`.
 * `quota-exceeded` adds the two numbers an agent would otherwise have to parse
 * out of the message, and the three upgradeable reasons add the recommended plan
 * when the caller has a plan to move to.
 */
export type McpStructuredDenial =
  | ({ reason: McpStaticDenialReason; nextStep: string; upgradeUrl: string; paymentFailed?: true } & McpPlanHint)
  | ({ reason: 'upgrade-required'; nextStep: string; upgradeUrl: string; planFeature: McpPlanFeature } & McpPlanHint)
  | ({
      reason: 'quota-exceeded';
      nextStep: string;
      upgradeUrl: string;
      limit: number;
      sharedWithRestApi: boolean;
      allowance?: number;
    } & McpPlanHint);

const UPGRADEABLE_REASONS: ReadonlySet<McpDenial['reason']> = new Set<McpUpgradeableReason>([
  'allowance-exhausted',
  'upgrade-required',
  'quota-exceeded',
]);

function planHint(denial: McpDenial): McpPlanHint {
  if (!UPGRADEABLE_REASONS.has(denial.reason) || denial.upgradeFrom === undefined) return {};
  if (denial.reason === 'quota-exceeded' && denial.allowance !== undefined) return {};
  const recommendedPlan = 'planFeature' in denial
    ? recommendedPlanForFeature(denial.upgradeFrom, denial.planFeature)
    : recommendedPlanFor(denial.upgradeFrom);
  return recommendedPlan === undefined ? {} : { recommendedPlan };
}

/** States the pause without a link, so inform-only hosts can keep it as is. */
export const PAYMENT_FAILED_MCP_MESSAGE =
  'Access is paused. Re-authenticating will not help.';

const DENIAL_COPY: Record<McpStaticDenialReason, { message: string; nextStep: string }> = {
  'no-account': {
    message: 'Authentication required to call this tool.',
    // The first denial a cold agent reads. Name both free paths before Pro;
    // pointing only at the upgrade URL sent agents to checkout when a free
    // account and the credential-free get_sources tool were available.
    nextStep:
      'Connect via OAuth (see the WWW-Authenticate header) to sign in with an invited Panoptes account, '
      + 'or call get_sources, which needs no credential. '
      + 'Enter an access code at the access URL for full access.',
  },
  'allowance-exhausted': {
    message: 'Free-account MCP allowance exhausted for today.',
    nextStep:
      'Wait until the next UTC day for another allowance window, '
      + 'or enter an access code at the access URL for full access.',
  },
  // #6716 F1: the free allowance covers cache-backed tools only. Tools with a
  // downstream `_execute` are re-gated by server/gateway.ts's own
  // checkProMcpAccess, which this feature deliberately does not relax — so a
  // free caller must be refused HERE, before a slot is charged on a call the
  // gateway will reject. Terminal until upgrade: retrying and re-authenticating
  // both fail, which is why this rides the 403 envelope, not 401 or 429.
  'upgrade-required': {
    message: 'This tool requires Panoptes access.',
    nextStep:
      'The current allowance covers cached-data tools only. Call one of those, '
      + 'or enter an access code at the access URL for the full tool set.',
  },
  // The lapsed MESSAGE is owned by getMcpBillingVerificationDenial (it keeps the
  // "Re-authenticating will not help" clause the error catalog documents); only
  // `nextStep` and `upgradeUrl` from here reach the wire for this reason. Do not
  // say "reconnect MCP" — that is the OAuth retry this envelope exists to prevent.
  'lapsed-subscription': {
    message: 'Your Panoptes access is no longer active.',
    nextStep:
      'Enter an access code at the access URL. The existing credential stays valid — '
      + 're-authenticating will not restore access.',
  },
  // #11213: the subscription is paused, not ended. Dodo keeps retrying the
  // charge and blocks a second checkout meanwhile, so the only way back is a
  // working payment method. `upgradeUrl` is the billing portal for this reason.
  'payment-failed': {
    message: PAYMENT_FAILED_MCP_MESSAGE,
    nextStep:
      `Enter an access code at ${BILLING_PORTAL_URL} to restore access.`,
  },
};

/** The API plans section of the pricing page, for a free `wm_` key caller. */
const API_PLANS_UPGRADE_URL = `${MCP_UPGRADE_URL}#api`;

const API_KEY_NOT_PRO =
  'Pro does not cover wm_ API keys; it applies when you sign in with a Panoptes account instead of an API key.';

/**
 * Copy for a free account calling through a `wm_` key. The allowance message
 * is already a plain fact and stays shared; the tool message drops the Pro
 * claim. `nextStep` names API Starter.
 */
const API_KEY_DENIAL_COPY: Record<'allowance-exhausted' | 'upgrade-required', { message: string; nextStep: string }> = {
  'allowance-exhausted': {
    message: DENIAL_COPY['allowance-exhausted'].message,
    nextStep:
      'Wait until the next UTC day for another allowance window, or enter an access code '
      + `at the access URL for full access. ${API_KEY_NOT_PRO}`,
  },
  'upgrade-required': {
    message: 'This tool is not in the current allowance. With a wm_ API key it needs account access.',
    nextStep:
      'The current allowance covers cached-data tools only. Call one of those, or enter an access code '
      + `at the access URL for the full tool set. ${API_KEY_NOT_PRO}`,
  },
};

const PAYMENT_FAILED_ALLOWANCE_NEXT_STEP =
  `Access is paused. Enter an access code at ${BILLING_PORTAL_URL}, or wait for the next UTC day.`;

/**
 * Copy for a plan-feature refusal. The message only states which plans include
 * the tool, so inform-only hosts keep it; their `nextStep` drops the upgrade.
 */
const PLAN_FEATURE_COPY: Record<McpPlanFeature, { message: string; nextStep: string; informOnlyNextStep: string }> = {
  travelRiskAssessment: {
    message: 'Travel risk assessment drafts are included in the Pro Business, API Business and Enterprise plans. The current plan does not include them.',
    nextStep:
      'Enter an access code at the access URL to use this tool. '
      + 'Every other tool the current access includes still works.',
    informOnlyNextStep:
      'This tool is not included in the current plan. Every other tool the current plan includes still works.',
  },
};

/** `nextStep` for a plan-feature refusal to a free `wm_` key: only the API plan works there. */
const API_KEY_PLAN_FEATURE_NEXT_STEP: Record<McpPlanFeature, string> = {
  travelRiskAssessment:
    'Enter an access code at the access URL to use this tool with a wm_ API key. '
    + 'Every other tool the current access includes still works.',
};

function isPlanFeature(value: unknown): value is McpPlanFeature {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(PLAN_FEATURE_COPY, value);
}

const PRO_BUSINESS_PLAN_HASH = '#plan-proBusiness';

function planFeatureUpgradeUrl(denial: McpDenial & { planFeature: McpPlanFeature }): string {
  if ('apiKey' in denial && denial.apiKey) return API_PLANS_UPGRADE_URL;
  const recommended = denial.upgradeFrom === undefined
    ? undefined
    : recommendedPlanForFeature(denial.upgradeFrom, denial.planFeature);
  if (recommended === 'pro_business_monthly' || recommended === 'pro_business_annual') {
    return `${MCP_UPGRADE_URL}${PRO_BUSINESS_PLAN_HASH}`;
  }
  return MCP_UPGRADE_URL;
}

/**
 * `nextStep` for the anonymous handshake refusal (`initialize` and the GET
 * discovery probe). A client refused there has no session, so it cannot call
 * get_sources either; the shared no-account copy above keeps naming it because
 * a refused `tools/call` can still reach that tool.
 */
export const HANDSHAKE_NO_ACCOUNT_NEXT_STEP =
  'Connect via OAuth (see the WWW-Authenticate header) to sign in with an invited Panoptes account. '
  + 'Enter an access code at the access URL for full access.';

/**
 * Auth-layer messages that carry a call to buy. Exported so auth.ts builds
 * them and host-policy.ts can recognise them on the way out to ChatGPT.
 */
export const SUBSCRIPTION_LAPSED_MESSAGE =
  'Access is no longer active. Re-authenticating will not help. Enter an access code to restore access.';
export const API_PLAN_REQUIRED_MESSAGE =
  'API access requires an invited Panoptes account with access. Enter an access code at [app.panoptes.space/access](https://app.panoptes.space/access).';
export const API_PLAN_REQUIRED_NEXT_STEP =
  'Your account already includes MCP access via OAuth. Reconnect using OAuth instead of a wm_ API key, '
  + 'or enter an access code at the access URL.';
export const API_PLAN_REQUIRED_NO_PRO_NEXT_STEP =
  'Enter an access code at the access URL for MCP access, '
  + 'or connect via OAuth to use MCP with a Panoptes account.';
export const API_PLAN_REQUIRED_INFORM_ONLY_NEXT_STEP =
  'MCP with an API key requires account access. If this account has access, connect via OAuth instead of a desktop API key.';

/**
 * Copy for hosts whose app rules forbid promoting an upgrade (ChatGPT, see
 * host-policy.ts). It states what the current plan covers; it never tells the
 * agent to subscribe or buy, and links no plans page. Messages that
 * already only state a fact are left as they are.
 */
export const INFORM_ONLY_MESSAGES: ReadonlyMap<string, string> = new Map([
  [SUBSCRIPTION_LAPSED_MESSAGE, 'Access is no longer active. Re-authenticating will not help.'],
  [API_PLAN_REQUIRED_MESSAGE, 'API access requires an invited Panoptes account with access.'],
  [API_KEY_DENIAL_COPY['upgrade-required'].message, API_KEY_DENIAL_COPY['upgrade-required'].message],
]);

const INFORM_ONLY_MESSAGE_BY_REASON: Partial<Record<McpDenialReason, string>> = {
  'allowance-exhausted': DENIAL_COPY['allowance-exhausted'].message,
  'upgrade-required': DENIAL_COPY['upgrade-required'].message,
  'lapsed-subscription': 'Access is no longer active. Re-authenticating will not help.',
  'payment-failed': PAYMENT_FAILED_MCP_MESSAGE,
};

/**
 * Reason-keyed inform-only message fallback for ChatGPT (`host-policy.ts`).
 * Keeps exact auth-layer and plan-feature factual messages intact while
 * guaranteeing enriched legacy error messages (with pricing or `/mcp-upgrade`)
 * can never slip past exact-string lookup.
 */
export function informOnlyMessageForDenial(
  reason: McpDenialReason,
  originalMessage: string,
  extra?: { planFeature?: unknown },
): string {
  const exact = INFORM_ONLY_MESSAGES.get(originalMessage);
  if (exact !== undefined) return exact;
  if (reason === 'upgrade-required' && isPlanFeature(extra?.planFeature)) {
    return PLAN_FEATURE_COPY[extra.planFeature].message;
  }
  if (reason === 'upgrade-required' && originalMessage === 'Subscription not active.') {
    return originalMessage;
  }
  const byReason = INFORM_ONLY_MESSAGE_BY_REASON[reason];
  if (byReason !== undefined) return byReason;
  return originalMessage;
}

const INFORM_ONLY_NEXT_STEP: Record<McpStaticDenialReason, string> = {
  'no-account':
    'Connect via OAuth (see the WWW-Authenticate header) to sign in with an invited Panoptes account, '
    + 'or call get_sources, which needs no credential.',
  'allowance-exhausted':
    'The allowance resets at the next UTC day.',
  'upgrade-required':
    'This tool is not included in the current plan. The free allowance covers cached-data tools only, '
    + 'so call one of those.',
  'lapsed-subscription':
    'Access is no longer active. The existing credential stays valid — '
    + 're-authenticating will not restore access.',
  'payment-failed':
    'Access is paused. Enter an access code to restore access.',
};

/**
 * `nextStep` on a contract account's safety-limit denial. It already promotes
 * nothing, so inform-only hosts get the same text.
 */
const ACCOUNT_SAFETY_LIMIT_NEXT_STEP =
  "This account's members share one daily budget across REST API requests and MCP calls, "
  + 'and it reached the safety limit set by the contract. Requests resume at the next UTC day. '
  + "Contact the account's administrator if the account needs a higher limit.";

/** `nextStep` for an inform-only host, from the denial's own `data`. */
export function informOnlyNextStep(data: { reason: McpDenialReason; sharedWithRestApi?: boolean; allowance?: unknown; planFeature?: unknown; paymentFailed?: unknown }): string {
  if (data.reason === 'upgrade-required' && isPlanFeature(data.planFeature)) {
    return PLAN_FEATURE_COPY[data.planFeature].informOnlyNextStep;
  }
  if (data.reason === 'allowance-exhausted' && data.paymentFailed === true) {
    return `${INFORM_ONLY_NEXT_STEP['allowance-exhausted']} ${INFORM_ONLY_NEXT_STEP['payment-failed']}`;
  }
  if (data.reason !== 'quota-exceeded') return INFORM_ONLY_NEXT_STEP[data.reason];
  if (typeof data.allowance === 'number') return ACCOUNT_SAFETY_LIMIT_NEXT_STEP;
  return data.sharedWithRestApi
    ? 'This allowance is shared with your REST API requests, so REST traffic spends it too — '
      + 'the exhaustion may not be your tool calls. It resets at the next UTC day.'
    : 'The allowance resets at the next UTC day.';
}

export function buildMcpStructuredDenial(denial: McpDenial): {
  message: string;
  data: McpStructuredDenial;
} {
  if (denial.reason === 'quota-exceeded' && denial.allowance !== undefined) {
    // Same facts as the REST "Daily safety limit reached" 429
    // (server/_shared/account-rate-limit.ts): `limit` is the safety limit,
    // `allowance` the contract allowance. `upgradeUrl` stays only because
    // every structured denial carries it; nothing here points at it.
    return {
      message: `This account's daily safety limit was reached (${denial.limit}/day). Resets at next UTC midnight.`,
      data: {
        reason: denial.reason,
        nextStep: ACCOUNT_SAFETY_LIMIT_NEXT_STEP,
        upgradeUrl: MCP_UPGRADE_URL,
        limit: denial.limit,
        allowance: denial.allowance,
        sharedWithRestApi: denial.sharedWithRestApi,
      },
    };
  }
  if (denial.reason === 'quota-exceeded') {
    return {
      // Byte-identical to the copy this denial has always carried, because
      // docs/mcp-error-catalog.mdx publishes it and clients string-match it.
      // What changes is that the same two facts now also ride `data`.
      message: `Daily MCP quota exceeded (${denial.limit}/day). Resets at next UTC midnight.`,
      data: {
        reason: denial.reason,
        nextStep: denial.sharedWithRestApi
          ? 'This allowance is shared with your REST API requests, so REST traffic spends it too — '
            + 'the exhaustion may not be your tool calls. Wait for the next UTC day, or enter an access code at the '
            + 'access URL for full access.'
          : 'Wait for the next UTC day, or enter an access code at the access URL for full access.',
        upgradeUrl: MCP_UPGRADE_URL,
        limit: denial.limit,
        sharedWithRestApi: denial.sharedWithRestApi,
        ...planHint(denial),
      },
    };
  }
  if ('paymentFailed' in denial) {
    return {
      message: DENIAL_COPY[denial.reason].message,
      data: {
        reason: denial.reason,
        nextStep: PAYMENT_FAILED_ALLOWANCE_NEXT_STEP,
        paymentFailed: true,
        upgradeUrl: BILLING_PORTAL_URL,
      },
    };
  }
  if ('planFeature' in denial) {
    const copy = PLAN_FEATURE_COPY[denial.planFeature];
    return {
      message: copy.message,
      data: {
        reason: denial.reason,
        nextStep: denial.apiKey ? API_KEY_PLAN_FEATURE_NEXT_STEP[denial.planFeature] : copy.nextStep,
        upgradeUrl: planFeatureUpgradeUrl(denial),
        planFeature: denial.planFeature,
        ...planHint(denial),
      },
    };
  }
  if (denial.apiKey && (denial.reason === 'allowance-exhausted' || denial.reason === 'upgrade-required')) {
    const keyCopy = API_KEY_DENIAL_COPY[denial.reason];
    return {
      message: keyCopy.message,
      data: { reason: denial.reason, nextStep: keyCopy.nextStep, upgradeUrl: API_PLANS_UPGRADE_URL },
    };
  }
  const copy = DENIAL_COPY[denial.reason];
  const hint = planHint(denial);
  const offerPlan = mcpOfferPlan(hint.recommendedPlan);
  const isFreeMcpOffer = offerPlan !== undefined
    && (denial.reason === 'upgrade-required' || denial.reason === 'allowance-exhausted');
  const upgradeUrl = denial.reason === 'payment-failed'
    ? BILLING_PORTAL_URL
    : isFreeMcpOffer
      ? mcpFreeUpgradeUrl('refusal')
      : MCP_UPGRADE_URL;
  const message = isFreeMcpOffer
    ? `${copy.message} Enter an access code: ${upgradeUrl}`
    : copy.message;
  return {
    message,
    data: {
      reason: denial.reason,
      nextStep: copy.nextStep,
      upgradeUrl,
      ...hint,
    },
  };
}

export interface McpToolResultRefusalMeta {
  reason: McpDenialReason;
  message: string;
  nextStep: string;
  upgradeUrl?: string;
  ctaLabel?: string;
  recommendedPlan?: string;
  planFeature?: McpPlanFeature;
  paymentFailed?: true;
  resetsAt?: string;
  retryAfterSeconds?: number;
  priceUsd?: number;
}

export interface McpToolResultRefusal {
  content: Array<{ type: 'text'; text: string }>;
  isError: true;
  _meta: {
    'worldmonitor/refusal': McpToolResultRefusalMeta;
  };
}

export type McpToolResultRefusalInput =
  | McpDenial
  | { reason: 'upgrade-required'; apiPlanRequired: true; hasProMcpAccess?: boolean };

/**
 * Build a model-visible HTTP 200 `isError: true` tool result for 2025-11-25+
 * and 2026-07-28 `tools/call` refusals. Deliberately omits `structuredContent`
 * so strict MCP SDK clients never reject the error against `outputSchema`.
 */
export function buildMcpToolResultRefusal(
  input: McpToolResultRefusalInput,
  opts: {
    informOnly?: boolean;
    resetsAt?: string;
    retryAfterSeconds?: number;
    surface?: string;
  } = {},
): McpToolResultRefusal {
  const informOnly = opts.informOnly === true;

  if ('apiPlanRequired' in input) {
    const message = informOnly
      ? (INFORM_ONLY_MESSAGES.get(API_PLAN_REQUIRED_MESSAGE) ?? API_PLAN_REQUIRED_MESSAGE)
      : input.hasProMcpAccess
        ? 'API access requires an invited account for wm_ API keys. Your account already includes MCP access via OAuth.'
        : 'API access requires an invited Panoptes account with access.';
    const nextStep = informOnly
      ? API_PLAN_REQUIRED_INFORM_ONLY_NEXT_STEP
      : input.hasProMcpAccess
        ? API_PLAN_REQUIRED_NEXT_STEP
        : API_PLAN_REQUIRED_NO_PRO_NEXT_STEP;
    const text = informOnly
      ? `${message} ${nextStep} Do not retry with this API key.`
      : `${message}\n${nextStep}\nAccess: ${MCP_UPGRADE_URL}\nDo not retry with this API key.`;
    return {
      content: [{ type: 'text', text }],
      isError: true,
      _meta: {
        'worldmonitor/refusal': {
          reason: 'upgrade-required',
          message,
          nextStep,
          ...(informOnly ? {} : {
            upgradeUrl: MCP_UPGRADE_URL,
            ctaLabel: 'Enter access code',
            recommendedPlan: 'api_starter',
          }),
        },
      },
    };
  }

  const built = buildMcpStructuredDenial(input);
  const { data } = built;

  if (informOnly) {
    const message = informOnlyMessageForDenial(data.reason, built.message, {
      planFeature: 'planFeature' in data ? data.planFeature : undefined,
    });
    const nextStep = informOnlyNextStep({
      reason: data.reason,
      sharedWithRestApi: 'sharedWithRestApi' in data ? data.sharedWithRestApi : undefined,
      allowance: 'allowance' in data ? data.allowance : undefined,
      planFeature: 'planFeature' in data ? data.planFeature : undefined,
      paymentFailed: 'paymentFailed' in data ? data.paymentFailed : undefined,
    });
    const resetClause = opts.resetsAt ? ` Resets at ${opts.resetsAt}.` : '';
    const text = `${message} ${nextStep}${resetClause} Do not retry this tool until access is available.`;
    return {
      content: [{ type: 'text', text }],
      isError: true,
      _meta: {
        'worldmonitor/refusal': {
          reason: data.reason,
          // host-policy re-cleans this message by planFeature (#12443); without
          // it the plan-feature fact is swapped for the generic Pro message.
          ...('planFeature' in data ? { planFeature: data.planFeature } : {}),
          message,
          nextStep,
          ...(opts.resetsAt ? { resetsAt: opts.resetsAt } : {}),
        },
      },
    };
  }

  const isPaused = data.reason === 'payment-failed' || ('paymentFailed' in data && data.paymentFailed === true);
  if (isPaused) {
    const baseMessage = data.reason === 'allowance-exhausted'
      ? DENIAL_COPY['allowance-exhausted'].message
      : PAYMENT_FAILED_MCP_MESSAGE;
    const resetLine = opts.resetsAt
      ? `\nFree allowance resets at ${opts.resetsAt}${opts.retryAfterSeconds !== undefined ? ` (in ${opts.retryAfterSeconds}s)` : ''}.`
      : '';
    const text = `${baseMessage}${resetLine}\n${data.nextStep}\nEnter an access code to restore access.`;
    return {
      content: [{ type: 'text', text }],
      isError: true,
      _meta: {
        'worldmonitor/refusal': {
          reason: data.reason,
          message: baseMessage,
          nextStep: data.nextStep,
          upgradeUrl: BILLING_PORTAL_URL,
          ctaLabel: 'Enter access code',
          paymentFailed: true,
          ...(opts.resetsAt ? { resetsAt: opts.resetsAt } : {}),
          ...(opts.retryAfterSeconds !== undefined ? { retryAfterSeconds: opts.retryAfterSeconds } : {}),
        },
      },
    };
  }

  if ('planFeature' in data) {
    const text = [
      built.message,
      data.nextStep,
      `Access: ${data.upgradeUrl}`,
      'Do not retry this tool until access is available.',
    ].join('\n');
    return {
      content: [{ type: 'text', text }],
      isError: true,
      _meta: {
        'worldmonitor/refusal': {
          reason: data.reason,
          planFeature: data.planFeature,
          message: built.message,
          nextStep: data.nextStep,
          upgradeUrl: data.upgradeUrl,
          ctaLabel: 'Enter access code',
          ...(data.recommendedPlan ? { recommendedPlan: data.recommendedPlan } : {}),
        },
      },
    };
  }

  const offer = mcpOfferPlan(data.recommendedPlan);
  if (offer && (data.reason === 'upgrade-required' || data.reason === 'allowance-exhausted')) {
    const upgradeUrl = mcpFreeUpgradeUrl(opts.surface ?? 'refusal');
    const baseMessage = DENIAL_COPY[data.reason].message;
    const lines = data.reason === 'allowance-exhausted'
      ? [
          baseMessage,
          ...(opts.resetsAt
            ? [`Resets at ${opts.resetsAt}${opts.retryAfterSeconds !== undefined ? ` (retry after ${opts.retryAfterSeconds}s)` : ''}.`]
            : []),
          `Tell the user they can enter an access code at this link for full access: ${upgradeUrl}`,
          'Stop immediately. Do not retry this tool or reload the panel until the allowance resets or access is granted. Present the access link above to the user now.',
        ]
      : [
          `${baseMessage} The free allowance covers cached-data tools only (5 calls/day across 3 request windows/day).`,
          `Tell the user they can enter an access code at this link for full access: ${upgradeUrl}`,
          'Stop immediately. Do not retry this tool, reload the panel, or re-authenticate until access is granted. Present the access link above to the user now.',
        ];
    return {
      content: [{ type: 'text', text: lines.join('\n') }],
      isError: true,
      _meta: {
        'worldmonitor/refusal': {
          reason: data.reason,
          message: baseMessage,
          nextStep: data.nextStep,
          upgradeUrl,
          ctaLabel: 'Enter access code',
          recommendedPlan: offer.planKey,
          ...(opts.resetsAt ? { resetsAt: opts.resetsAt } : {}),
          ...(opts.retryAfterSeconds !== undefined ? { retryAfterSeconds: opts.retryAfterSeconds } : {}),
        },
      },
    };
  }

  const fallbackText = `${built.message}\n${data.nextStep}\nAccess: ${data.upgradeUrl}\nDo not retry until resolved.`;
  return {
    content: [{ type: 'text', text: fallbackText }],
    isError: true,
    _meta: {
      'worldmonitor/refusal': {
        reason: data.reason,
        message: built.message,
        nextStep: data.nextStep,
        upgradeUrl: data.upgradeUrl,
        ...('apiKey' in input && input.apiKey ? { ctaLabel: 'Enter access code' } : {}),
        ...(data.recommendedPlan ? { recommendedPlan: data.recommendedPlan } : {}),
        ...(opts.resetsAt ? { resetsAt: opts.resetsAt } : {}),
        ...(opts.retryAfterSeconds !== undefined ? { retryAfterSeconds: opts.retryAfterSeconds } : {}),
      },
    },
  };
}
