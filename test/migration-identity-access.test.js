import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

const migrationName = readdirSync("supabase/migrations").find((name) =>
  name.endsWith("_identity_access_foundation.sql"),
);

assert.ok(migrationName, "identity access migration is missing");

const sql = readFileSync(`supabase/migrations/${migrationName}`, "utf8");

function functionBody(functionName) {
  const declarationPattern = new RegExp(
    `create(?: or replace)? function public\\.${functionName}\\s*\\(`,
    "i",
  );
  const declaration = declarationPattern.exec(sql);
  assert.ok(declaration, `public.${functionName}() is not defined by the migration`);

  const bodyStart = sql.indexOf("as $$", declaration.index);
  assert.notEqual(bodyStart, -1, `public.${functionName}() has no SQL body`);

  const bodyEnd = sql.indexOf("$$;", bodyStart + 5);
  assert.notEqual(bodyEnd, -1, `public.${functionName}() body is not terminated`);

  return sql.slice(bodyStart + 5, bodyEnd);
}

test("identity migration protects every new authorization table with RLS", () => {
  for (const table of ["profiles", "user_roles", "student_roster", "audit_events"]) {
    assert.match(
      sql,
      new RegExp(`alter table public\\.${table} enable row level security`, "i"),
    );
    assert.match(
      sql,
      new RegExp(
        `revoke all on[\\s\\S]*public\\.${table}[\\s\\S]*from anon, authenticated`,
        "i",
      ),
    );
  }
});

test("identity migration exposes only the explicit access RPCs", () => {
  assert.match(
    sql,
    /revoke all on function public\.bootstrap_first_admin\(uuid,\s*text\) from public, anon, authenticated/i,
  );
  assert.match(
    sql,
    /grant execute on function public\.get_my_access\(\) to authenticated/i,
  );
  assert.match(
    sql,
    /grant execute on function public\.get_admin_access_summary\(\) to authenticated/i,
  );
  assert.match(
    sql,
    /grant execute on function public\.review_lecturer\(uuid,\s*boolean,\s*text\) to authenticated/i,
  );
  assert.doesNotMatch(sql, /raw_user_meta_data[^;]+(?:role|admin)/i);
});

test("legacy class creation rejects pending and suspended lecturers inside the definer", () => {
  const body = functionBody("create_class_session");
  const guard = /private\.has_active_role\('lecturer'::public\.app_role\)/i.exec(body);
  const mutation = /insert into public\.classes/i.exec(body);

  assert.ok(guard, "create_class_session() lacks an active-lecturer guard");
  assert.ok(mutation, "create_class_session() no longer creates a class");
  assert.ok(
    guard.index < mutation.index,
    "create_class_session() must authorize before inserting a class",
  );
  assert.match(body, /errcode\s*=\s*'42501'/i);
});

test("legacy class and attendance owner policies require an active lecturer", () => {
  for (const policy of [
    "classes_owner_read",
    "classes_owner_update",
    "attendance_owner_read",
  ]) {
    assert.match(
      sql,
      new RegExp(`drop policy if exists ${policy} on public\\.`, "i"),
      `${policy} is not replaced`,
    );
  }

  const activeLecturerGuards = sql.match(
    /private\.has_active_role\('lecturer'::public\.app_role\)/gi,
  );
  assert.ok(
    activeLecturerGuards && activeLecturerGuards.length >= 4,
    "class creation and all three owner policies must require an active lecturer",
  );
});

test("administrator bootstrap verifies the session caller inside its definer body", () => {
  const body = functionBody("bootstrap_first_admin");
  const callerCheck = /session_user\s*<>\s*'postgres'/i.exec(body);
  const roleMutation = /insert into public\.user_roles/i.exec(body);

  assert.ok(callerCheck, "bootstrap_first_admin() relies only on grants");
  assert.ok(roleMutation, "bootstrap_first_admin() no longer creates the admin role");
  assert.ok(
    callerCheck.index < roleMutation.index,
    "bootstrap_first_admin() must verify its caller before changing roles",
  );
  assert.match(body, /errcode\s*=\s*'42501'/i);
});
