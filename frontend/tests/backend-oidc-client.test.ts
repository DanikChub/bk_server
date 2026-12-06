import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { createServer } from "node:http";
import { test } from "node:test";
import { beginOidc, beginOidcLogout, finishOidc, openOidcLogoutHint, openOidcState, safeReturnTo, sealOidcLogoutHint, sealOidcState } from "../src/server/auth/oidc-client";
import { createSessionFromOidcSubjectInTransaction } from "../src/server/auth/session";
import type { Executor } from "../src/server/db";

test("OIDC state is authenticated and return destinations stay on the application origin", () => {
  const previous = process.env.OIDC_COOKIE_KEY;
  process.env.OIDC_COOKIE_KEY = "unit-test-oidc-cookie-key-0123456789";
  try {
    const state = {
      state: "state-value",
      nonce: "nonce-value",
      verifier: "pkce-verifier",
      returnTo: "/client/tickets?status=open",
      expiresAt: Date.now() + 60_000,
    };
    const sealed = sealOidcState(state);
    assert.deepEqual(openOidcState(sealed), state);
    assert.equal(openOidcLogoutHint(sealOidcLogoutHint("signed-id-token")), "signed-id-token");
    const tampered = `${sealed.slice(0, -1)}${sealed.endsWith("a") ? "b" : "a"}`;
    assert.throws(() => openOidcState(tampered));
    assert.equal(safeReturnTo("/client/tickets?status=open#latest"), "/client/tickets?status=open#latest");
    assert.equal(safeReturnTo("//attacker.example"), "/client");
    assert.equal(safeReturnTo("https://attacker.example/"), "/client");
    assert.equal(safeReturnTo("/\\attacker.example"), "/client");
  } finally {
    if (previous === undefined) delete process.env.OIDC_COOKIE_KEY;
    else process.env.OIDC_COOKIE_KEY = previous;
  }
});

test("validated OIDC subjects become hashed local sessions only for active users and tenants", async () => {
  const userId = "00000000-0000-4000-8000-000000000123";
  const tenantId = "00000000-0000-4000-8000-000000000456";
  const writes: Array<{ sql: string; values: unknown[] }> = [];
  const db = {
    async query<T extends import("pg").QueryResultRow = Record<string, unknown>>(sql: string, values: unknown[] = []) {
      if (sql.includes("FROM \"AbpUsers\"")) {
        return { rows: [{ Id: userId, TenantId: tenantId, UserName: "client", SecurityStamp: "security-stamp", IsActive: true, LockoutEnabled: true, LockoutEnd: null, IsDeleted: false }] as T[] };
      }
      if (sql.includes("FROM \"AbpTenants\"")) return { rows: [{ Id: tenantId }] as T[] };
      if (sql.includes("INSERT INTO \"NextSessions\"")) {
        writes.push({ sql, values });
        return { rows: [] as T[] };
      }
      throw new Error(`Unexpected session bridge SQL: ${sql}`);
    },
  } as Executor;
  const result = await createSessionFromOidcSubjectInTransaction(userId, db);
  assert.match(result.token, /^[a-f0-9]{64}$/);
  assert.equal(result.tenantId, tenantId);
  assert.equal(writes.length, 1);
  assert.equal(writes[0]!.values[0], createHash("sha256").update(result.token).digest("hex"));
  assert.equal(writes[0]!.values[1], userId);
  assert.equal(writes[0]!.values[2], tenantId);
  assert.equal(writes[0]!.values[3], "security-stamp");
  assert.match(writes[0]!.sql, /interval '12 hours'/);

  for (const invalid of [
    { IsActive: false, TenantId: tenantId },
    { IsActive: true, TenantId: "missing-tenant" },
  ]) {
    let inserted = false;
    const rejectingDb = {
      async query<T extends import("pg").QueryResultRow = Record<string, unknown>>(sql: string) {
        if (sql.includes("FROM \"AbpUsers\"")) return { rows: [{ Id: userId, TenantId: invalid.TenantId, UserName: "client", SecurityStamp: "stamp", IsActive: invalid.IsActive, LockoutEnabled: false, LockoutEnd: null, IsDeleted: false }] as T[] };
        if (sql.includes("FROM \"AbpTenants\"")) return { rows: [] as T[] };
        if (sql.includes("INSERT INTO \"NextSessions\"")) inserted = true;
        return { rows: [] as T[] };
      },
    } as Executor;
    await assert.rejects(createSessionFromOidcSubjectInTransaction(userId, rejectingDb));
    assert.equal(inserted, false);
  }
});

test("OIDC RP performs discovery, PKCE code exchange, ID token validation and UserInfo subject check", async () => {
  const env = ["OIDC_ISSUER", "OIDC_SERVER_PUBLICWEB_CLIENT_SECRET", "OIDC_SERVER_PUBLICWEB_ROOT_URL", "OIDC_COOKIE_KEY", "APP_URL"] as const;
  const previous = Object.fromEntries(env.map(name => [name, process.env[name]]));
  const pair = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const kid = "rp-integration-key";
  const jwk = pair.publicKey.export({ format: "jwk" }) as JsonWebKey & { kid?: string; use?: string; alg?: string };
  Object.assign(jwk, { kid, use: "sig", alg: "RS256" });
  let issuer = "";
  let expectedChallenge = "";
  let expectedNonce = "";
  let expectedRedirect = "";
  let activeCode = "";
  let codeConsumed = false;
  let failNonce = false;
  let wrongUserInfo = false;
  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", issuer || "http://127.0.0.1");
    if (url.pathname === "/.well-known/openid-configuration") {
      response.setHeader("Content-Type", "application/json");
      response.end(JSON.stringify({
        issuer,
        authorization_endpoint: `${issuer}/authorize`,
        token_endpoint: `${issuer}/token`,
        userinfo_endpoint: `${issuer}/userinfo`,
        jwks_uri: `${issuer}/jwks`,
        end_session_endpoint: `${issuer}/logout`,
        response_types_supported: ["code"],
        subject_types_supported: ["public"],
        id_token_signing_alg_values_supported: ["RS256"],
        token_endpoint_auth_methods_supported: ["client_secret_post"],
        code_challenge_methods_supported: ["S256"],
        scopes_supported: ["openid", "profile", "email", "phone", "roles", "address", "Server"],
      }));
      return;
    }
    if (url.pathname === "/authorize") {
      expectedChallenge = url.searchParams.get("code_challenge") ?? "";
      expectedNonce = url.searchParams.get("nonce") ?? "";
      expectedRedirect = url.searchParams.get("redirect_uri") ?? "";
      activeCode = `code-${url.searchParams.get("state")}`;
      codeConsumed = false;
      const callback = new URL(expectedRedirect);
      callback.search = new URLSearchParams({ code: activeCode, state: url.searchParams.get("state") ?? "" }).toString();
      response.writeHead(302, { Location: callback.toString() }).end();
      return;
    }
    if (url.pathname === "/token") {
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(Buffer.from(chunk));
      const body = new URLSearchParams(Buffer.concat(chunks).toString());
      const verifier = body.get("code_verifier") ?? "";
      const actualChallenge = createHash("sha256").update(verifier).digest("base64url");
      if (codeConsumed || body.get("grant_type") !== "authorization_code" || body.get("code") !== activeCode || body.get("redirect_uri") !== expectedRedirect || body.get("client_id") !== "Server_PublicWeb" || body.get("client_secret") !== "integration-client-secret" || actualChallenge !== expectedChallenge) {
        response.writeHead(400).end(JSON.stringify({ error: "invalid_grant" }));
        return;
      }
      codeConsumed = true;
      const now = Math.floor(Date.now() / 1000);
      const claims = { iss: issuer, sub: "00000000-0000-4000-8000-000000000123", aud: "Server_PublicWeb", iat: now, exp: now + 300, nonce: failNonce ? "wrong-nonce" : expectedNonce };
      const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT", kid })).toString("base64url");
      const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
      const data = `${header}.${payload}`;
      const idToken = `${data}.${sign("RSA-SHA256", Buffer.from(data), pair.privateKey).toString("base64url")}`;
      response.setHeader("Content-Type", "application/json");
      response.end(JSON.stringify({ access_token: "integration-access-token", token_type: "Bearer", expires_in: 300, id_token: idToken }));
      return;
    }
    if (url.pathname === "/jwks") {
      response.setHeader("Content-Type", "application/json");
      response.end(JSON.stringify({ keys: [jwk] }));
      return;
    }
    if (url.pathname === "/userinfo") {
      if (request.headers.authorization !== "Bearer integration-access-token") {
        response.writeHead(401).end();
        return;
      }
      response.setHeader("Content-Type", "application/json");
      response.end(JSON.stringify({ sub: wrongUserInfo ? "00000000-0000-4000-8000-000000000124" : "00000000-0000-4000-8000-000000000123", preferred_username: "client" }));
      return;
    }
    response.writeHead(404).end();
  });

  try {
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    issuer = `http://127.0.0.1:${address.port}`;
    process.env.OIDC_ISSUER = issuer;
    process.env.OIDC_SERVER_PUBLICWEB_ROOT_URL = issuer;
    process.env.OIDC_SERVER_PUBLICWEB_CLIENT_SECRET = "integration-client-secret";
    process.env.OIDC_COOKIE_KEY = "integration-cookie-key-has-more-than-32-bytes";
    process.env.APP_URL = issuer;

    const flow = await beginOidc("/client/tickets?page=3");
    const authorization = new URL(flow.url);
    assert.equal(authorization.searchParams.get("code_challenge_method"), "S256");
    assert.equal(authorization.searchParams.get("scope")?.split(" ")[0], "openid");
    const authorizationResponse = await fetch(authorization, { redirect: "manual" });
    assert.equal(authorizationResponse.status, 302);
    const callback = new URL(authorizationResponse.headers.get("location")!);
    const identity = await finishOidc(callback, flow.state);
    assert.equal(identity.subject, "00000000-0000-4000-8000-000000000123");
    assert.equal(identity.returnTo, "/client/tickets?page=3");
    assert.ok(identity.idToken.split(".").length === 3);
    const logout = await beginOidcLogout(identity.idToken, "logout-state");
    assert.equal(logout.url.searchParams.get("id_token_hint"), identity.idToken);
    assert.equal(logout.url.searchParams.get("post_logout_redirect_uri"), `${issuer}/signout-callback-oidc`);
    assert.equal(logout.url.searchParams.get("state"), "logout-state");

    const badState = new URL(callback);
    badState.searchParams.set("state", "attacker-state");
    await assert.rejects(finishOidc(badState, flow.state));

    failNonce = true;
    const nonceFlow = await beginOidc("/client");
    const nonceResponse = await fetch(nonceFlow.url, { redirect: "manual" });
    await assert.rejects(finishOidc(new URL(nonceResponse.headers.get("location")!), nonceFlow.state));

    failNonce = false;
    wrongUserInfo = true;
    const userInfoFlow = await beginOidc("/client");
    const userInfoResponse = await fetch(userInfoFlow.url, { redirect: "manual" });
    await assert.rejects(finishOidc(new URL(userInfoResponse.headers.get("location")!), userInfoFlow.state));

    process.env.OIDC_ISSUER = "http://remote.example.test";
    await assert.rejects(beginOidc("/client"), /HTTPS/);
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
    for (const name of env) {
      if (previous[name] === undefined) delete process.env[name];
      else process.env[name] = previous[name];
    }
  }
});
