import assert from "node:assert/strict";
import test from "node:test";
import {
  ACCESS_ROLES,
  ACCESS_STATUSES,
  canAccess,
  resolveAccessDestination,
} from "../src/auth/access.js";

test("routes active roles to their home", () => {
  assert.equal(
    resolveAccessDestination({ role: "admin", status: "active" }),
    "/admin",
  );
  assert.equal(
    resolveAccessDestination({ role: "lecturer", status: "active" }),
    "/lecturer",
  );
  assert.equal(
    resolveAccessDestination({ role: "student", status: "active" }),
    "/student",
  );
});

test("routes anonymous users to login", () => {
  assert.equal(resolveAccessDestination(null), "/loginLecturer");
});

test("routes pending accounts to approval and denied statuses away from workspaces", () => {
  assert.equal(
    resolveAccessDestination({ role: "lecturer", status: "pending" }),
    "/account/pending",
  );
  assert.equal(
    resolveAccessDestination({ role: "lecturer", status: "suspended" }),
    "/account/denied",
  );
  assert.equal(
    resolveAccessDestination({ role: "lecturer", status: "rejected" }),
    "/account/denied",
  );
});

test("routes malformed or unknown access records to denial", () => {
  assert.equal(resolveAccessDestination({}), "/account/denied");
  assert.equal(
    resolveAccessDestination({ role: "owner", status: "active" }),
    "/account/denied",
  );
  assert.equal(
    resolveAccessDestination({ role: "admin", status: "unknown" }),
    "/account/denied",
  );
});

test("denies missing or unknown roles before status-specific routing", () => {
  for (const access of [
    { status: "pending" },
    { role: "owner", status: "pending" },
    { role: null, status: "pending" },
    { role: "owner", status: "suspended" },
    { role: "owner", status: "rejected" },
  ]) {
    assert.equal(resolveAccessDestination(access), "/account/denied");
  }
});

test("allows only active accounts whose role is explicitly listed", () => {
  assert.equal(
    canAccess({
      access: { role: "admin", status: "active" },
      roles: ["admin"],
    }),
    true,
  );
  assert.equal(
    canAccess({
      access: { role: "admin", status: "active" },
      roles: ["lecturer"],
    }),
    false,
  );
  assert.equal(
    canAccess({
      access: { role: "admin", status: "suspended" },
      roles: ["admin"],
    }),
    false,
  );
  assert.equal(canAccess({ access: null, roles: ["admin"] }), false);
  assert.equal(
    canAccess({
      access: { role: "admin", status: "active" },
      roles: null,
    }),
    false,
  );
});

test("exports immutable role and status vocabulary", () => {
  assert.deepEqual(ACCESS_ROLES, ["admin", "lecturer", "student"]);
  assert.deepEqual(ACCESS_STATUSES, [
    "pending",
    "active",
    "suspended",
    "rejected",
  ]);
  assert.equal(Object.isFrozen(ACCESS_ROLES), true);
  assert.equal(Object.isFrozen(ACCESS_STATUSES), true);
});
