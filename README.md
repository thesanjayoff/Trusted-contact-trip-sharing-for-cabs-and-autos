# Payana Thunai (பயண துணை)

A consent-based, trusted-contact trip-sharing app for cabs, autos, shared
autos and buses — built for Chennai-style trips, with Tamil and English
support throughout.

**No ads. No analytics. No third-party tracking SDKs. No data sales.**
Location data exists only for the trip it was shared for, end-to-end
encrypted, and is deleted when sharing ends.

This is a from-scratch implementation built end-to-end in one extended
session: a safety-detection engine with a measured evaluation harness, an
encrypted relay, a no-account web viewer, and an Expo mobile app. It's a
working prototype, not an audited, production-hardened release — the
[Known limits](#known-limits-and-what-this-session-could-not-do) section
below is as important as everything else here.

## Core principles (enforced in code, not just policy)

1. **Traveller-only control.** Every share is opt-in, per-trip. The
   traveller picks contacts, duration, and sensitivity; nothing is shared
   by default.
2. **No hidden mode.** Sharing always shows a visible, persistent
   notification. There is no duress mode that fakes "stopped." If someone
   needs to signal for help without it showing, that's what Silent SOS is
   for — see `THREAT_MODEL.md` for why a fake-stop feature would be actively
   dangerous rather than protective.
3. **Everything expires.** Default max 6 hours, absolute relay-enforced
   ceiling 24 hours even if the app never calls back. Instant stop always
   available.
4. **Per-contact consent.** Contacts accept explicitly, can leave any time,
   and the traveller sees exactly who has access — via a `recipientToken`
   the relay cannot link to a name (see `services/relay/src/db.ts`; there is
   no label/name column, enforced by a test).
5. **End-to-end encryption.** The relay only ever sees ciphertext; the
   decryption key lives only in the URL fragment of a share link, never sent
   to any server.
6. **Honest UX.** "No data yet" and "something's wrong" are always visually
   distinct. Last-updated times are always shown. Private check-in mode
   really does share nothing live (see the commit history for a bug this
   caught and fixed in-session).
7. **112 first, always.** Every alert screen leads with "Call 112." The app
   supplements emergency services; it never replaces them, and never
   auto-dials without an explicit, off-by-default opt-in.
8. **Data minimization.** No third-party SDK, no analytics pipeline,
   nothing used for anything but the active trip.

## Architecture

```
packages/core      Pure TypeScript, no platform deps. Trip/detection model,
                    E2E crypto, the on-device TripMonitor + Are-you-OK state
                    machine, i18n (en/ta), the Chennai trip simulator, and
                    the evaluation harness. Built to dist/ and consumed as
                    a normal npm dependency by every other workspace.

services/relay      Fastify + node:sqlite. Stores ciphertext and per-contact
                    accept/leave/ack state only. Never sees a plaintext
                    coordinate. Rate-limited, auto-expiring, with a same-
                    origin tile proxy so contacts' IPs never reach a map
                    tile host directly.

apps/web-viewer     Static Vite + Leaflet page a contact opens with no
                    account and no install. Decrypts client-side using the
                    key from the URL fragment; strict CSP; no third-party
                    scripts.

apps/mobile         Expo + TypeScript app for the traveller: trip setup,
                    background location, the Are-you-OK/SOS flow, contacts,
                    safety check, settings, and a dev simulator that runs
                    synthetic trips through the real detector.
```

Everything in `packages/core` is consumed identically by all three apps —
the mobile app is the only *producer* of encrypted updates; the relay and
viewer are built around the exact same `TripUpdatePayload` contract.

### Why `packages/core` has a build step

Three different tools load it (Vite/Vitest, Fastify's `tsx`, and Expo's own
config loader / Metro), and each resolves TypeScript module paths slightly
differently. Rather than fight three different resolution rules, `core`
compiles once (`pnpm --filter @payana/core build`, wired into the repo's
`postinstall`) and everything else imports the compiled `dist/`.

## Getting started

```bash
pnpm install        # also builds @payana/core via postinstall
pnpm test           # core package test suite (34 tests)
pnpm --filter @payana/relay test            # relay integration tests (18 tests)
pnpm --filter @payana/relay dev             # relay on :8787
pnpm --filter @payana/web-viewer dev        # viewer on :5173
pnpm --filter @payana/mobile start          # Expo dev server (needs Expo Go or a simulator)
```

The mobile app's dev simulator screen (Home → "Dev simulator") runs the
same synthetic scenarios the evaluation harness uses, through the real
on-device detector, without needing a phone to actually drive anywhere.

## Evaluation

The **measured** part of this evaluation is the on-device detection
engine, scored against `packages/core`'s synthetic trip generator — 11
scenario types (clean trips, planned/unplanned detours, traffic jams,
unexpected stops, tunnel/subway signal loss, speed anomalies, trip
overrun), 40 seeded trips each, run through the exact detector code the
mobile app uses. Reproduce with:

```bash
pnpm --filter @payana/core report
```

| Sensitivity | False alarms / 100 trips | Median time to alert |
|---|---|---|
| Relaxed | 0.0 | 300s |
| Balanced | 0.7 | 120s |
| Careful | 16.4 | 20s |

Per-rule precision/recall at **balanced** (the default):

| Rule | Precision | Recall |
|---|---|---|
| route_deviation | 0.92 | 0.82 |
| unexpected_stop | 1.00 | 1.00 |
| signal_loss | 1.00 | 1.00 |
| speed_anomaly | 1.00 | 1.00 |
| trip_overrun | 1.00 | 1.00 |

Notable, honestly-reported tradeoffs:
- **Relaxed** deliberately under-detects route deviation (recall 0.42) and
  never catches `unexpected_stop` at all (recall 0.00) — it's the "I don't
  want false alarms on a trip I'm confident about" setting, not a safety
  default.
- **Careful** trades a much higher false-alarm rate (16.4/100 trips, vs.
  0.7 at balanced) for higher recall (route_deviation 0.90, unexpected_stop
  1.00) and a much faster median alert (20s vs. 120s) — appropriate for a
  late-night trip, not for daily commuting.
- `route_deviation` is the one rule that's imperfect even at balanced
  (0.92/0.82): it's inherently the hardest signal, especially once you
  factor in that the mobile app has no routing API and falls back to a
  "learned route" from the traveller's own early GPS trail (see
  `apps/mobile/src/runtime/tripRuntime.ts`) rather than true road-network
  geometry.
- `unexpected_stop`/`signal_loss`/`speed_anomaly`/`trip_overrun` all score
  perfectly on the synthetic suite — expected, since they're
  threshold-on-a-single-signal rules the generator's scenarios are designed
  to probe cleanly. Real-world GPS noise, Chennai traffic patterns the
  simulator doesn't model, and real driver behaviour will all be messier
  than this; treat these as upper bounds, not field-validated numbers.

`packages/core/test/evaluate.test.ts` encodes two regressions as unit
tests: balanced precision/recall must stay ≥0.7, and careful's recall must
never be lower than relaxed's for the same rule (an actual bug this session
hit and fixed — see the commit history on `tripMonitor.ts` and
`tripGenerator.ts`).

### What was **not** evaluated, and why

The original spec called for human-subject usability testing (10 women +
5 contacts), on-road and multi-device battery/reliability testing (5+
phones), an independent encryption/privacy audit, and adversarial
coercion-scenario testing with real people. None of that happened here —
this was a single automated session with no access to test devices, test
users, or a security review process. Reporting results for those would
mean fabricating them, which is worse than reporting nothing. What *is*
real: the crypto round-trips and rejects tampering/replay under test
(`packages/core/test/tripCrypto.test.ts`, `services/relay/test/e2eTripFlow.test.ts`,
the latter asserting the raw relay payload never contains plaintext), and
the relay schema has no field capable of storing a contact's name (also
asserted by a test). That is evidence toward the privacy claims, not a
substitute for an actual audit.

## Abuse and coercion safeguards

See `THREAT_MODEL.md` for the full actor/threat breakdown. In short, the
hardest and most important case for a personal-safety app is a coercive
partner or stalker with physical or social access to the phone — not a
network attacker. What's built in:

- **No fake-stop / duress mode.** A feature that silently shows "sharing
  stopped" while secretly continuing is a classic idea that backfires: once
  an abuser knows it exists, "prove you're not sharing" becomes an
  escalation trigger, and the moment it's discovered mid-use the app has
  actively lied to someone dangerous. Silent SOS (no sound, visible-only
  "SOS active" state, see `apps/mobile/src/services/notificationService.ts`)
  is the honest alternative: it doesn't hide anything, it just doesn't make
  noise.
- **Safety Check screen** (`apps/mobile/src/screens/SafetyCheckScreen.tsx`)
  lists every share the traveller started, in the clear, so "someone set
  this up on my phone without telling me" is checkable. It can't list other
  apps with location access — no mobile OS exposes that to a third-party
  app — so it deep-links to the phone's own Settings instead of pretending
  to.
- **"Delete everything"** is one tap away and actually deletes: local trip
  history, contacts, settings, SecureStore secrets, and — via
  `stopSharingWithEveryone` — revokes every live relay share first.
- **No contact labels ever reach the relay.** A compromised or subpoenaed
  relay has tokens and ciphertext, never a name (schema + test, as above).
- **Viewer guidance never tells a contact to confront anyone** — the
  translated `viewer.guidanceDont` string explicitly says not to.

What this does **not** solve: a phone that's already unlocked and in an
abuser's hand defeats most software protections by definition. See
`THREAT_MODEL.md`'s "what this does NOT protect against" section.

## Known limits and what this session could not do

Said plainly, not buried:

- **No real device or emulator testing.** Every mobile-app claim here is
  backed by `tsc --noEmit` passing and `expo export` successfully bundling
  for both Android and iOS (966+/969+ modules) — not by running the app.
  Background location behavior, notification permissions, the SMS
  composer, and OS-level battery behavior are unverified on a real device.
- **No destination geocoding API key.** Destination coordinates come from
  `expo-location`'s on-device `geocodeAsync` (best-effort, no key needed);
  when it can't resolve an address, the trip still runs label-only, and
  "arrival" falls back to the traveller tapping "I've arrived" plus the
  time-based overdue check, instead of geography-based auto-stop.
- **No routing/directions API**, so route-deviation detection compares
  against a "learned route" (the traveller's own early GPS trail) instead
  of true road-network geometry. Documented in `tripRuntime.ts`.
- **Number-plate OCR is a stub.** `apps/mobile/src/services/ocrService.ts`
  always returns "not recognized," by design — a real on-device model
  (ML Kit / Vision) needs a custom native dev-client build this session
  couldn't produce or test. The UI always offers manual entry.
- **Battery optimization is two-tier, not continuously adaptive**: a
  "normal" and "battery saver" sampling preset, not live turn-detection or
  per-second adaptive sampling.
- **App lock** gates the app's launch behind the device's own biometric/
  passcode check (`expo-local-authentication`) when enabled in Settings —
  but only a launch-time gate, not a re-lock-on-resume; and it silently
  does nothing on a device with no biometrics or passcode enrolled (there's
  nothing to check against), rather than locking someone out.
- **No independent security audit.** The crypto design and its tests are
  described above in detail; none of that is a substitute for a real
  review.
- **No low-end-device, multi-phone, or field battery testing**, for the
  same no-device-access reason as above.

## Repository layout

- `THREAT_MODEL.md` — full threat model, actors, and abuse/coercion scenario table.
- `packages/core` — detection engine, crypto, i18n, simulator, evaluation harness.
- `services/relay` — encrypted relay (Fastify + node:sqlite).
- `apps/web-viewer` — contact-facing, no-account web viewer.
- `apps/mobile` — traveller-facing Expo app.
