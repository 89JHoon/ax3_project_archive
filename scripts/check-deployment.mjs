import assert from "node:assert/strict";
const site = new URL(
  process.argv[2] || process.env.SITE_ORIGIN || "http://localhost:3013",
);
const local = ["localhost", "127.0.0.1", "[::1]"].includes(site.hostname);
assert.ok(
  (local || site.protocol === "https:") &&
    !site.username &&
    !site.password &&
    site.pathname === "/" &&
    !site.search &&
    !site.hash,
  "사이트 원본 주소를 확인하세요.",
);
async function check(path, status = 200) {
  const response = await fetch(new URL(path, site), {
    redirect: "manual",
    signal: AbortSignal.timeout(15000),
  });
  assert.equal(response.status, status, path + " 응답 오류");
  console.log(path, status);
  return response;
}
for (const path of ["/", "/login", "/admin", "/me", "/notifications"])
  await check(path);
assert.equal((await (await check("/api/health")).json()).status, "ok");
const archive = await (await check("/api/archive")).json();
assert.ok(Array.isArray(archive.items) && archive.topics.length >= 6);
const auth = await check("/api/auth/config");
assert.ok(
  (await auth.json()).clientId?.endsWith(".apps.googleusercontent.com"),
  "Google 클라이언트 설정을 확인하세요.",
);
const cookie = auth.headers.get("set-cookie") || "";
assert.match(cookie, /httponly/i);
if (!local) assert.match(cookie, /;\s*secure/i);
await check("/api/manage", 403);
await check("/api/manage/dashboard", 403);
await check("/api/me", 401);
await check("/api/notifications", 401);
console.log("기본 연결 및 인증 경계 점검 완료");
