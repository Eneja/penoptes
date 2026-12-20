import { convexTest } from "convex-test";
import { afterEach, expect, test, vi } from "vitest";
import schema from "../schema";

const modules = import.meta.glob("../**/*.ts");
afterEach(() => vi.unstubAllEnvs());
const appOrigins = ["", "www.", "app.", "api.", "tech.", "finance.", "commodity.", "happy.", "energy."]
  .map(host => `https://${host}penoptes.space`);
const trusted = [...appOrigins,
  "https://worldmonitor-git-test-eliewm.vercel.app",
  "https://worldmonitor-abc123-eliewm.vercel.app",
  "tauri://localhost", "asset://localhost", "http://tauri.localhost",
  "https://tauri.localhost:444", "http://main.tauri.localhost",
  "https://tech.penoptes.space.", "https://app-penoptes-space.translate.goog",
];
const denied = [
  "https://clerk.penoptes.space", "https://abacus.penoptes.space",
  "https://unknown.penoptes.space", "http://tech.penoptes.space",
  "https://penoptes.space:8443", "https://penoptes.space.evil.test",
  "https://evil.test/penoptes.space", "https://penoptes.space/path",
  "https://user:pass@tech.penoptes.space", "https://tech.penoptes.space?query=1",
  "https://worldmonitor-abc-other.vercel.app", "https://evil.vercel.app",
  "https://tauri.localhost.evil.test", "https://localhost:99999",
  "not-an-origin.penoptes.space", "null", "", "https://tech.penoptes.space#fragment",
  "https://clerk-penoptes-space.translate.goog", "https://abacus-penoptes-space.translate.goog",
  "https://evil--penoptes-space.translate.goog", "https://penoptes.space./path",
  "https://user:pass@penoptes.space.", "https://penoptes.space.:8443",
];

test.each(trusted)("allows supported preference origin %s", async origin => {
  vi.stubEnv("NODE_ENV", "production");
  const response = await convexTest(schema, modules).fetch("/api/user-prefs", {
    method: "OPTIONS", headers: { Origin: origin },
  });
  expect(response.status).toBe(204);
  expect(response.headers.get("Access-Control-Allow-Origin")).toBe(origin);
  expect(response.headers.get("Access-Control-Allow-Headers")).toContain("Authorization");
  expect(response.headers.get("Access-Control-Allow-Credentials")).toBeNull();
  expect(response.headers.get("Vary")).toBe("Origin");
});

test.each(denied)("does not grant preference CORS to %s", async origin => {
  const t = convexTest(schema, modules);
  for (const method of ["OPTIONS", "POST"] as const) {
    const response = await t.fetch("/api/user-prefs", { method, headers: { Origin: origin } });
    expect(response.headers.get("Access-Control-Allow-Origin")).toBeNull();
    if (method === "POST") expect(response.status).toBe(401);
  }
});

test.each(["http://localhost:3000", "http://localhost:5173", "http://127.0.0.1:5173"])(
  "allows local development only when CONVEX_IS_DEV=true for %s", async origin => {
    for (const devFlag of ["true", "false", ""]) {
      vi.stubEnv("CONVEX_IS_DEV", devFlag);
      const response = await convexTest(schema, modules).fetch("/api/user-prefs", {
        method: "OPTIONS", headers: { Origin: origin },
      });
      expect(response.headers.get("Access-Control-Allow-Origin")).toBe(devFlag === "true" ? origin : null);
    }
  },
);

test("trusted origin still needs identity; authenticated write retains CORS and persists", async () => {
  const t = convexTest(schema, modules);
  const init = {
    method: "POST" as const,
    headers: { Origin: "https://tech.penoptes.space", "Content-Type": "application/json" },
    body: JSON.stringify({ variant: "full", data: { theme: "dark" }, expectedSyncVersion: 0 }),
  };
  expect((await t.fetch("/api/user-prefs", init)).status).toBe(401);
  const response = await t.withIdentity({ subject: "cors-buyer" }).fetch("/api/user-prefs", init);
  expect(response.status).toBe(200);
  expect(response.headers.get("Access-Control-Allow-Origin")).toBe(init.headers.Origin);
  expect(await t.run(ctx => ctx.db.query("userPreferences").collect())).toHaveLength(1);
});

test("CORS refusal does not replace explicit bearer identity authorization", async () => {
  const t = convexTest(schema, modules);
  const response = await t.withIdentity({ subject: "cors-buyer" }).fetch("/api/user-prefs", {
    method: "POST",
    headers: { Origin: "https://clerk.penoptes.space", "Content-Type": "application/json" },
    body: JSON.stringify({ variant: "full", data: { theme: "dark" }, expectedSyncVersion: 0 }),
  });
  expect(response.status).toBe(200);
  expect(response.headers.get("Access-Control-Allow-Origin")).toBeNull();
});
