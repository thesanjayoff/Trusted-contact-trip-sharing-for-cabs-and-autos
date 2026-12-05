# Threat model — Payana Thunai

This is a short, honest description of what Payana Thunai protects against,
how, and — just as importantly — what it does **not** protect against. It
supplements official emergency services (112 India, Tamil Nadu Police Kaaval
Uthavi); it is never a substitute for them.

## What we're protecting

The thing that matters most is the live location and trip details of a
traveller, while they're in transit, from anyone except the specific
contacts they chose for that specific trip.

## Actors

- **Traveller**: owns the phone, starts/stops sharing, chooses contacts.
- **Trusted contact**: opens a link, views a live trip, never controls it.
- **Relay operator**: runs the server that contacts' browsers poll. Should
  be assumed curious-but-not-malicious for the design to make sense, but the
  architecture is built so that even a *compromised* relay cannot read a
  single trip's location.
- **Network attacker**: on-path between phone, relay, and viewer.
- **Someone with physical or social access to the traveller's phone**: a
  coercive partner, a stalker, anyone who can pick up the phone or extract a
  forwarded link. This is the hardest and most important case for a personal
  safety app, and the one most of this document is about.

## Design and what it buys you

1. **End-to-end encryption, keys only on the traveller's device.**
   Each trip gets a fresh random symmetric key (`tweetnacl.secretbox`,
   XSalsa20-Poly1305) generated on the phone. Every location update is
   sealed with that key before it ever leaves the device. See
   `packages/core/src/crypto/tripCrypto.ts`.
   - **Buys you**: the relay, anyone who breaches the relay's database, and
     any network observer sees only ciphertext. They cannot recover a
     single coordinate.

2. **The key lives only in the URL fragment.**
   A share link looks like `https://viewer/.../t/<shareToken>#k=<key>&p=<prefix>`.
   Everything after `#` is never sent to any server by a standards-compliant
   browser — not the relay, not any CDN, not an analytics beacon (there are
   none). See `packages/core/src/link/shareLink.ts`.
   - **Buys you**: the relay operator can serve the viewer page and relay
     ciphertext, but structurally never receives the decryption key.
   - **Does not buy you**: if the link is pasted somewhere that *does* log
     full URLs (some chat apps, browser history sync, some corporate proxies
     doing URL rewriting) the fragment can leak. We can't fully prevent
     this; we keep links short-lived and revocable to limit the blast
     radius, and never put the key in the path or query string ourselves.

3. **Nonces never repeat; replayed updates are rejected.**
   Each encrypted update carries a strictly increasing counter baked into
   its nonce. Both the relay (for ordering) and the viewer (for display)
   reject any counter they've already seen or that moves backwards.
   - **Buys you**: someone who captures a ciphertext blob cannot replay it
     later to make a stale location look current, and cannot cause
     a decryption collision by nonce reuse.

4. **Every share expires, and the traveller can always kill it instantly.**
   A hard default (6h) and an absolute server-side ceiling (24h) apply even
   if nothing else happens. Revoking from the app, the persistent
   notification, or a home-screen shortcut deletes the server-side location
   history immediately. See `services/relay/src/store.ts`.
   - **Buys you**: no permanent surveillance capability exists even in
     principle — not technically, not as a toggle someone could find.

5. **No accounts, no contact-book upload, no third-party SDKs.**
   The relay never learns who the traveller or contacts are. Contacts are
   stored locally on the traveller's device only.
   - **Buys you**: there's no account database to breach, no advertising
     ID, no cross-app tracking graph to join this app's data into.

## What this does *not* protect against

Be direct about this, because false confidence is itself a safety risk:

- **A compromised, unlocked, or physically accessed phone.** If someone can
  unlock the traveller's phone, they can open the app, see active shares,
  or read messages containing a link. Encryption protects data in transit
  and at rest on the relay — not the endpoints holding the key. This is why
  the app has no hidden/disguised mode and no way to fake "stopped sharing"
  (see Principle 2) — a coercive person checking the phone sees the truth,
  which is a deliberate trade-off: no silent duress mode exists to be
  discovered and exploited.
- **A contact forwarding their link to someone else.** Once a contact has a
  working link, Payana Thunai cannot technically stop them from sharing the
  URL further (that would require DRM-like tech that doesn't meaningfully
  exist for a web page). The traveller's mitigation is social — pick
  contacts you trust — and architectural — a visible "who currently has
  access" list and instant revoke (Principle 4) let a traveller see and cut
  off any share, including one they regret.
- **Shoulder surfing.** Someone standing behind the traveller or a contact
  can read location data off the screen directly; no software fixes this.
- **Metadata at the relay.** The relay cannot read trip content, but it
  necessarily sees *some* metadata to do its job: the approximate times and
  frequency of requests, and that some device is polling some `shareToken`.
  We minimize this (no accounts, no IP logging beyond what's needed for
  rate limiting, short retention) but we don't claim it's zero.
- **A malicious or legally compelled relay operator going further than the
  protocol allows.** The relay *could*, in principle, be modified to log
  raw request bodies before they're ever decrypted — it would still only
  ever see ciphertext, so this doesn't expose location, but we name the
  limit of the guarantee: it's "the operator cannot read your location,"
  not "the operator is proven trustworthy in every other respect."
- **A vulnerability in the traveller's or contact's own device or browser.**
  Out of scope for an application-layer threat model; keep devices updated.
- **Denial of service against 112 or the police themselves.** Payana Thunai
  is a supplement. If official emergency lines are down or unreachable,
  this app cannot fix that, and we say so in-product every time 112 is
  mentioned.

## Abuse and coercion scenarios we specifically designed against

| Scenario | Mitigation |
|---|---|
| Someone installs the app on another person's phone to track them | No hidden install path hides this (app icon and name are normal); starting a trip always shows the persistent sharing indicator; the in-app Safety Check screen lists every active share and every app with location permission, for a traveller to audit their own phone. |
| A partner demands the traveller "prove" they're not sharing | There is no fake "sharing stopped" state — Principle 2 bans a duress mode that lies about state. We offer **Silent SOS** instead: a way to alert contacts quietly without pretending nothing is happening on-device (the phone still visibly shows SOS is active, because a screen that lies under inspection is itself a risk once discovered). |
| A contact tries to extend their own access or re-enable a stopped share | Contacts have no write access at all — every relay write endpoint requires the traveller-only `writeToken`; contacts only ever hold the read-only `shareToken` + decryption key. |
| Guessing or enumerating trip links | Tokens are 20+ bytes of CSPRNG randomness (≈160 bits), far beyond brute-force range; the relay has no listing/search endpoint; both read and write endpoints are rate-limited. |
| A trip's data lingering after it's no longer relevant | Revoke/end delete location history immediately; a sweep job deletes anything past expiry; trip metadata rows themselves are hard-deleted ~24h after becoming inactive. |

## Reporting

This is a volunteer/portfolio-stage project, not a fielded product. If you
find a security issue, please open an issue in this repository describing
it; there is no bug bounty.
