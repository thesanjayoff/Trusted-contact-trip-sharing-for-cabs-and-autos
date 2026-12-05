import type { AlertReason } from "../trip/types.js";

/**
 * Finite state machine for the "Are you OK?" flow.
 *
 * idle --(detectionTrigger)--> prompting --(timeout)--> escalated
 *                                 |--(imOk)--> idle
 *                                 |--(extend)--> prompting (new deadline)
 *                                 |--(needHelp)--> escalated
 * escalated --(acknowledgeByContact)--> escalated (tracks acks, no state change)
 * escalated --(travellerEndsTrip | travellerImOkAfterEscalation)--> resolved
 *
 * Any state --(manualSos)--> escalated, severity forced to "critical", bypassing the prompt.
 */
export type AreYouOkState = "idle" | "prompting" | "escalated" | "resolved";

export type AreYouOkEvent =
  | { type: "detectionTrigger"; reason: AlertReason; at: number }
  | { type: "manualSos"; at: number }
  | { type: "imOk"; at: number }
  | { type: "extend"; at: number; extraSeconds: number }
  | { type: "needHelp"; at: number }
  | { type: "timeout"; at: number }
  | { type: "contactAcknowledged"; at: number; contactId: string }
  | { type: "travellerEndsTrip"; at: number };

export interface AreYouOkContext {
  state: AreYouOkState;
  triggerReason: AlertReason | "manual_sos" | null;
  promptStartedAt: number | null;
  promptDeadlineAt: number | null;
  countdownSeconds: number;
  escalatedAt: number | null;
  acknowledgedByContactIds: string[];
  /** History of every reason that has triggered a prompt this trip, for false-alarm tuning. */
  history: { reason: string; at: number; outcome: "im_ok" | "escalated" | "sos" }[];
}

export function createAreYouOkContext(countdownSeconds: number): AreYouOkContext {
  return {
    state: "idle",
    triggerReason: null,
    promptStartedAt: null,
    promptDeadlineAt: null,
    countdownSeconds,
    escalatedAt: null,
    acknowledgedByContactIds: [],
    history: [],
  };
}

export function reduceAreYouOk(
  ctx: AreYouOkContext,
  event: AreYouOkEvent
): AreYouOkContext {
  switch (event.type) {
    case "detectionTrigger": {
      if (ctx.state === "escalated") return ctx; // already escalated, don't reopen a prompt
      return {
        ...ctx,
        state: "prompting",
        triggerReason: event.reason,
        promptStartedAt: event.at,
        promptDeadlineAt: event.at + ctx.countdownSeconds * 1000,
      };
    }
    case "manualSos": {
      return {
        ...ctx,
        state: "escalated",
        triggerReason: "manual_sos",
        escalatedAt: event.at,
        history: [...ctx.history, { reason: "manual_sos", at: event.at, outcome: "sos" }],
      };
    }
    case "imOk": {
      if (ctx.state !== "prompting") return ctx;
      return {
        ...ctx,
        state: "idle",
        triggerReason: null,
        promptStartedAt: null,
        promptDeadlineAt: null,
        history: ctx.triggerReason
          ? [...ctx.history, { reason: ctx.triggerReason, at: event.at, outcome: "im_ok" }]
          : ctx.history,
      };
    }
    case "extend": {
      if (ctx.state !== "prompting" || ctx.promptDeadlineAt === null) return ctx;
      return {
        ...ctx,
        promptDeadlineAt: ctx.promptDeadlineAt + event.extraSeconds * 1000,
      };
    }
    case "needHelp": {
      if (ctx.state !== "prompting") return ctx;
      return {
        ...ctx,
        state: "escalated",
        escalatedAt: event.at,
        history: ctx.triggerReason
          ? [...ctx.history, { reason: ctx.triggerReason, at: event.at, outcome: "escalated" }]
          : ctx.history,
      };
    }
    case "timeout": {
      if (ctx.state !== "prompting") return ctx;
      if (ctx.promptDeadlineAt !== null && event.at < ctx.promptDeadlineAt) return ctx;
      return {
        ...ctx,
        state: "escalated",
        escalatedAt: event.at,
        history: ctx.triggerReason
          ? [...ctx.history, { reason: ctx.triggerReason, at: event.at, outcome: "escalated" }]
          : ctx.history,
      };
    }
    case "contactAcknowledged": {
      if (ctx.acknowledgedByContactIds.includes(event.contactId)) return ctx;
      return {
        ...ctx,
        acknowledgedByContactIds: [...ctx.acknowledgedByContactIds, event.contactId],
      };
    }
    case "travellerEndsTrip": {
      return { ...ctx, state: "resolved" };
    }
    default:
      return ctx;
  }
}

/** True once the prompt's countdown has elapsed and a timeout event should be dispatched. */
export function isPromptExpired(ctx: AreYouOkContext, nowMs: number): boolean {
  return (
    ctx.state === "prompting" &&
    ctx.promptDeadlineAt !== null &&
    nowMs >= ctx.promptDeadlineAt
  );
}

/** Suggests escalating further (e.g. push harder / call 112 reminder) if no contact acks in time. */
export function shouldSuggestFurtherEscalation(
  ctx: AreYouOkContext,
  nowMs: number,
  noAckWindowSeconds = 180
): boolean {
  return (
    ctx.state === "escalated" &&
    ctx.escalatedAt !== null &&
    ctx.acknowledgedByContactIds.length === 0 &&
    nowMs - ctx.escalatedAt >= noAckWindowSeconds * 1000
  );
}
