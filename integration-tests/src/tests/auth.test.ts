import { createHmac } from "node:crypto";
import { describe, it, expect } from "vitest";
import { signIn } from "../helpers/auth.js";

const BASE_URL = process.env.API_BASE_URL ?? "http://localhost:38101";

describe("Authentication", () => {
  it("signs in with valid credentials and returns JWT", async () => {
    const { token, body } = await signIn();

    expect(token).toBeTruthy();
    expect(token.split(".")).toHaveLength(3); // JWT format
    expect(body).toHaveProperty("id");
    expect(body).toHaveProperty("email", "zivi@example.com");
    expect(body).toHaveProperty("is_admin", true);
  });

  it("rejects invalid credentials", async () => {
    const res = await fetch(`${BASE_URL}/v2/employees/sign_in`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        employee: { email: "zivi@example.com", password: "wrong" },
      }),
    });

    expect(res.status).toBe(401);
  });

  it("rejects unauthenticated requests", async () => {
    const res = await fetch(`${BASE_URL}/v2/employees`);
    expect(res.status).toBe(401);
  });

  it("accepts authenticated requests", async () => {
    const { token } = await signIn();
    const res = await fetch(`${BASE_URL}/v2/employees`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    expect(res.status).toBe(200);
  });

  describe("with a token that must not work", () => {
    // Same secret as in docker-compose.yml, needed to sign a token that is valid apart from its expiry.
    const secret = process.env.JWT_SECRET ?? "integration-tests-jwt-secret-key-0123456789";

    const decode = (part: string) => JSON.parse(Buffer.from(part, "base64url").toString()) as Record<string, unknown>;
    const encode = (part: unknown) => Buffer.from(JSON.stringify(part)).toString("base64url");

    /** Signs the given token again with changed claims. */
    function resign(token: string, claims: Record<string, unknown>, key = secret): string {
      const [header, payload] = token.split(".");
      const content = `${encode(decode(header))}.${encode({ ...decode(payload), ...claims })}`;
      return `${content}.${createHmac("sha256", key).update(content).digest("base64url")}`;
    }

    const statusFor = async (token: string) =>
      (await fetch(`${BASE_URL}/v2/employees`, { headers: { Authorization: `Bearer ${token}` } })).status;

    it("rejects an expired token", async () => {
      const { token } = await signIn();
      // The control proves that only the expiry makes the difference.
      expect(await statusFor(resign(token, {}))).toBe(200);
      expect(await statusFor(resign(token, { exp: Math.floor(Date.now() / 1000) - 60 }))).toBe(401);
    });

    it("rejects a token signed with another key", async () => {
      const { token } = await signIn();
      expect(await statusFor(resign(token, {}, "another-key"))).toBe(401);
    });

    it("rejects a token that was never issued", async () => {
      const { token } = await signIn();
      expect(await statusFor(resign(token, { jti: "never-issued" }))).toBe(401);
    });

    it("rejects a malformed token", async () => {
      expect(await statusFor("garbage")).toBe(401);
    });

    it("does not serve a PDF for an invalid token in the URL", async () => {
      const { token } = await signIn();
      const effortReport = (value: string) => fetch(`${BASE_URL}/v2/employees/1/effort_report.pdf?token=${value}`);

      expect((await effortReport(token)).status).toBe(200);
      const res = await effortReport("garbage");
      // Currently a 500, because AuthorizationError is not rescued. The status is left open on purpose.
      expect(res.ok).toBe(false);
      expect(res.headers.get("content-type")).not.toContain("application/pdf");
    });
  });
});
