import { describe, it, expect } from "vitest";
import { buildShareLink, parseShareLink, linkPartsFromKeyBytes } from "../src/link/shareLink.js";
import { generateTripKey, generateNoncePrefix } from "../src/crypto/tripCrypto.js";

describe("shareLink", () => {
  it("round-trips a share link and keeps the key out of the path", () => {
    const key = generateTripKey();
    const prefix = generateNoncePrefix();
    const parts = linkPartsFromKeyBytes("tok123", key, prefix);
    const link = buildShareLink("https://viewer.example.com", parts);

    expect(link).toContain("/t/tok123#");
    const [path, fragment] = link.split("#");
    expect(path).not.toContain(parts.tripKeyB64Url);
    expect(fragment).toContain(parts.tripKeyB64Url);

    const parsed = parseShareLink(link);
    expect(parsed).toEqual(parts);
  });

  it("returns null for a malformed link", () => {
    expect(parseShareLink("https://viewer.example.com/not-a-trip")).toBeNull();
    expect(parseShareLink("not a url at all")).toBeNull();
  });
});
