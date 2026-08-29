import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import process from "node:process";
import test from "node:test";

const packageJson = JSON.parse(readFileSync("package.json", "utf8"));

test("package exposes the identity database verifier as an opt-in script", () => {
  assert.equal(
    packageJson.scripts["test:identity-db"],
    "node scripts/verify-identity-access-db.js",
  );
  assert.doesNotMatch(packageJson.scripts.test, /identity-db/);
});

test("identity database verifier fails closed before invoking psql", () => {
  const result = spawnSync(
    process.execPath,
    ["scripts/verify-identity-access-db.js"],
    {
      cwd: process.cwd(),
      encoding: "utf8",
      env: {
        PATH: process.env.PATH,
        IDENTITY_TEST_DATABASE_URL: "postgresql://user:secret@example.test/test_db",
      },
    },
  );

  assert.equal(result.status, 1);
  assert.match(result.stderr, /IDENTITY_DB_VERIFY_CONFIRM/);
  assert.doesNotMatch(result.stderr, /secret/);
});

test("identity database verifier rejects remote and production-looking targets", async () => {
  const { validateVerificationEnvironment } = await import(
    "../scripts/verify-identity-access-db.js"
  );

  const confirmed = {
    IDENTITY_DB_VERIFY_CONFIRM: "identity-access-test-database",
  };

  assert.throws(
    () =>
      validateVerificationEnvironment({
        ...confirmed,
        IDENTITY_TEST_DATABASE_URL: "postgresql://user:pw@db.example.test/test_db",
      }),
    /IDENTITY_DB_VERIFY_ALLOW_REMOTE_TEST/,
  );

  assert.throws(
    () =>
      validateVerificationEnvironment({
        ...confirmed,
        IDENTITY_DB_VERIFY_ALLOW_REMOTE_TEST: "identity-access-remote-test-database",
        IDENTITY_TEST_DATABASE_URL: "postgresql://user:pw@db.example.test/production",
      }),
    /production-looking/i,
  );
});

test("identity database verifier keeps credentials out of psql arguments", async () => {
  const { buildPsqlArguments, validateVerificationEnvironment } = await import(
    "../scripts/verify-identity-access-db.js"
  );
  const databaseUrl = validateVerificationEnvironment({
    IDENTITY_DB_VERIFY_CONFIRM: "identity-access-test-database",
    IDENTITY_TEST_DATABASE_URL: "postgresql://user:secret@127.0.0.1:54322/postgres",
  });
  const args = buildPsqlArguments();

  assert.equal(databaseUrl, "postgresql://user:secret@127.0.0.1:54322/postgres");
  assert.deepEqual(args, [
    "-X",
    "--set=ON_ERROR_STOP=1",
    "--file=test/sql/identity_access_verification.sql",
  ]);
  assert.doesNotMatch(args.join(" "), /secret|postgresql:\/\//);
});
