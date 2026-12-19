import { describe, expect, it } from "vitest";
import { formatCloudCreditsSummary, parseCloudAccountStatus } from "./pulsoCloud";

describe("pulsoCloud", () => {
  it("parses account payload and formats summary", () => {
    const acc = parseCloudAccountStatus({
      account: "ana@pulso.dev",
      plan: "pro",
      creditsUsed: 120,
      creditsLimit: 5000,
      creditsRemaining: 4880,
      models: ["pulso-fast", "pulso-auto", "pulso-pro"],
    });
    expect(acc).not.toBeNull();
    expect(acc?.creditsRemaining).toBe(4880);
    expect(formatCloudCreditsSummary(acc!)).toBe("ana@pulso.dev · PRO · 4880/5000");
  });

  it("returns null for invalid payloads", () => {
    expect(parseCloudAccountStatus(null)).toBeNull();
    expect(parseCloudAccountStatus({})).toBeNull();
  });
});
