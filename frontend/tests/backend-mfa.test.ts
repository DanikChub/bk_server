import assert from "node:assert/strict";
import { test } from "node:test";
import { authenticatorCodeSchema } from "../src/server/auth/mfa";

test("login accepts six-digit authenticator codes and generated recovery codes", () => {
  assert.equal(authenticatorCodeSchema.safeParse("012345").success, true);
  assert.equal(authenticatorCodeSchema.safeParse("ABCDE-23456").success, false);
  assert.equal(authenticatorCodeSchema.safeParse("23456-BCDFG").success, true);
  assert.equal(authenticatorCodeSchema.safeParse("2345-BCDFG").success, false);
  assert.equal(authenticatorCodeSchema.safeParse("23456-bcdfg").success, false);
});
