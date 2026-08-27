import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";

const CONFIRMATION = "identity-access-test-database";
const REMOTE_CONFIRMATION = "identity-access-remote-test-database";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

function looksProductionLike(value) {
  return /(?:^|[-_.])(prod(?:uction)?|live)(?:$|[-_.])/i.test(value);
}

export function validateVerificationEnvironment(env) {
  if (env.IDENTITY_DB_VERIFY_CONFIRM !== CONFIRMATION) {
    throw new Error(
      `set IDENTITY_DB_VERIFY_CONFIRM=${CONFIRMATION} to confirm this is a disposable test database`,
    );
  }

  const databaseUrl = env.IDENTITY_TEST_DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("IDENTITY_TEST_DATABASE_URL is required; DATABASE_URL is intentionally ignored");
  }

  let target;
  try {
    target = new URL(databaseUrl);
  } catch {
    throw new Error("IDENTITY_TEST_DATABASE_URL must be a valid PostgreSQL connection URL");
  }

  if (!new Set(["postgres:", "postgresql:"]).has(target.protocol)) {
    throw new Error("IDENTITY_TEST_DATABASE_URL must use postgres:// or postgresql://");
  }

  const databaseName = decodeURIComponent(target.pathname.slice(1));
  if (looksProductionLike(target.hostname) || looksProductionLike(databaseName)) {
    throw new Error("refusing a production-looking database target");
  }

  if (
    !LOCAL_HOSTS.has(target.hostname) &&
    env.IDENTITY_DB_VERIFY_ALLOW_REMOTE_TEST !== REMOTE_CONFIRMATION
  ) {
    throw new Error(
      `remote test databases also require IDENTITY_DB_VERIFY_ALLOW_REMOTE_TEST=${REMOTE_CONFIRMATION}`,
    );
  }

  return databaseUrl;
}

export function buildPsqlArguments() {
  return [
    "-X",
    "--set=ON_ERROR_STOP=1",
    "--file=test/sql/identity_access_verification.sql",
  ];
}

export function runVerification(env = process.env, spawn = spawnSync) {
  let databaseUrl;
  try {
    databaseUrl = validateVerificationEnvironment(env);
  } catch (error) {
    console.error(`Identity database verification refused: ${error.message}`);
    return 1;
  }

  const result = spawn("psql", buildPsqlArguments(), {
    cwd: resolve(import.meta.dirname, ".."),
    env: {
      ...env,
      DATABASE_URL: "",
      IDENTITY_TEST_DATABASE_URL: "",
      PGDATABASE: databaseUrl,
    },
    stdio: "inherit",
  });

  if (result.error) {
    const detail = result.error.code === "ENOENT"
      ? "psql is not installed or not available on PATH"
      : result.error.message;
    console.error(`Identity database verification failed: ${detail}`);
    return 1;
  }

  return result.status ?? 1;
}

const invokedUrl = process.argv[1]
  ? pathToFileURL(resolve(process.argv[1])).href
  : undefined;

if (import.meta.url === invokedUrl) {
  process.exitCode = runVerification();
}
