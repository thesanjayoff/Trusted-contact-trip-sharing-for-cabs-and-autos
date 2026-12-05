import { describe, it, expect } from "vitest";
import {
  createAreYouOkContext,
  reduceAreYouOk,
  isPromptExpired,
  shouldSuggestFurtherEscalation,
} from "../src/stateMachine/areYouOkMachine.js";

const T0 = 1_700_000_000_000;

describe("areYouOkMachine", () => {
  it("moves idle -> prompting -> idle when the traveller says I'm OK", () => {
    let ctx = createAreYouOkContext(30);
    ctx = reduceAreYouOk(ctx, { type: "detectionTrigger", reason: "unexpected_stop", at: T0 });
    expect(ctx.state).toBe("prompting");

    ctx = reduceAreYouOk(ctx, { type: "imOk", at: T0 + 5_000 });
    expect(ctx.state).toBe("idle");
    expect(ctx.history[0]).toMatchObject({ reason: "unexpected_stop", outcome: "im_ok" });
  });

  it("escalates on timeout once the countdown passes", () => {
    let ctx = createAreYouOkContext(30);
    ctx = reduceAreYouOk(ctx, { type: "detectionTrigger", reason: "signal_loss", at: T0 });
    expect(isPromptExpired(ctx, T0 + 10_000)).toBe(false);
    expect(isPromptExpired(ctx, T0 + 31_000)).toBe(true);

    ctx = reduceAreYouOk(ctx, { type: "timeout", at: T0 + 31_000 });
    expect(ctx.state).toBe("escalated");
    expect(ctx.history[0].outcome).toBe("escalated");
  });

  it("escalates immediately when the traveller taps 'I need help'", () => {
    let ctx = createAreYouOkContext(30);
    ctx = reduceAreYouOk(ctx, { type: "detectionTrigger", reason: "route_deviation", at: T0 });
    ctx = reduceAreYouOk(ctx, { type: "needHelp", at: T0 + 2_000 });
    expect(ctx.state).toBe("escalated");
  });

  it("extends the countdown without changing state", () => {
    let ctx = createAreYouOkContext(30);
    ctx = reduceAreYouOk(ctx, { type: "detectionTrigger", reason: "route_deviation", at: T0 });
    const deadlineBefore = ctx.promptDeadlineAt!;
    ctx = reduceAreYouOk(ctx, { type: "extend", at: T0 + 2_000, extraSeconds: 60 });
    expect(ctx.state).toBe("prompting");
    expect(ctx.promptDeadlineAt).toBe(deadlineBefore + 60_000);
  });

  it("manual SOS bypasses the prompt and escalates directly", () => {
    let ctx = createAreYouOkContext(30);
    ctx = reduceAreYouOk(ctx, { type: "manualSos", at: T0 });
    expect(ctx.state).toBe("escalated");
    expect(ctx.triggerReason).toBe("manual_sos");
  });

  it("does not reopen a prompt while already escalated", () => {
    let ctx = createAreYouOkContext(30);
    ctx = reduceAreYouOk(ctx, { type: "manualSos", at: T0 });
    ctx = reduceAreYouOk(ctx, { type: "detectionTrigger", reason: "unexpected_stop", at: T0 + 1_000 });
    expect(ctx.state).toBe("escalated");
  });

  it("suggests further escalation only after a no-ack window with zero acks", () => {
    let ctx = createAreYouOkContext(30);
    ctx = reduceAreYouOk(ctx, { type: "manualSos", at: T0 });
    expect(shouldSuggestFurtherEscalation(ctx, T0 + 60_000)).toBe(false);
    expect(shouldSuggestFurtherEscalation(ctx, T0 + 200_000)).toBe(true);

    ctx = reduceAreYouOk(ctx, { type: "contactAcknowledged", at: T0 + 10_000, contactId: "c1" });
    expect(shouldSuggestFurtherEscalation(ctx, T0 + 200_000)).toBe(false);
  });
});
