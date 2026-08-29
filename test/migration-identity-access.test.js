import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

const migrationName = readdirSync("supabase/migrations").find((name) =>
  name.endsWith("_identity_access_foundation.sql"),
);

assert.ok(migrationName, "identity access migration is missing");

const sql = readFileSync(`supabase/migrations/${migrationName}`, "utf8");

function reviewHardeningSql() {
  const hardeningMigration = readdirSync("supabase/migrations").find((name) =>
    name.endsWith("_harden_lecturer_review.sql"),
  );
  assert.ok(hardeningMigration, "lecturer review hardening migration is missing");
  return readFileSync(`supabase/migrations/${hardeningMigration}`, "utf8");
}

function studentActivationSql() {
  const activationMigration = readdirSync("supabase/migrations").find((name) =>
    name.endsWith("_student_account_activation.sql"),
  );
  assert.ok(activationMigration, "student activation migration is missing");
  return readFileSync(`supabase/migrations/${activationMigration}`, "utf8");
}

function studentContactHardeningSql() {
  const hardeningMigration = readdirSync("supabase/migrations").find((name) =>
    name.endsWith("_harden_student_roster_contact_uniqueness.sql"),
  );
  assert.ok(hardeningMigration, "student roster contact hardening migration is missing");
  return readFileSync(`supabase/migrations/${hardeningMigration}`, "utf8");
}

function functionBodyFrom(sqlText, functionName) {
  const declarationPattern = new RegExp(
    `create(?: or replace)? function public\\.${functionName}\\s*\\(`,
    "i",
  );
  const declaration = declarationPattern.exec(sqlText);
  assert.ok(declaration, `public.${functionName}() is not defined by the migration`);

  const bodyStart = sqlText.indexOf("as $$", declaration.index);
  assert.notEqual(bodyStart, -1, `public.${functionName}() has no SQL body`);

  const bodyEnd = sqlText.indexOf("$$;", bodyStart + 5);
  assert.notEqual(bodyEnd, -1, `public.${functionName}() body is not terminated`);

  return sqlText.slice(bodyStart + 5, bodyEnd);
}

function functionBody(functionName) {
  return functionBodyFrom(sql, functionName);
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

test("later migration makes lecturer review pending-only and replay-safe", () => {
  const hardeningSql = reviewHardeningSql();
  const update = /update public\.profiles[\s\S]*?where[\s\S]*?p\.status\s*=\s*'pending'::public\.account_status[\s\S]*?;/i.exec(hardeningSql);
  const audit = /insert into public\.audit_events/i.exec(hardeningSql);

  assert.match(hardeningSql, /create or replace function public\.review_lecturer\(\s*p_lecturer_id uuid,\s*p_approved boolean,\s*p_note text\s*\)/i);
  assert.match(hardeningSql, /security definer\s+set search_path\s*=\s*''/i);
  assert.match(hardeningSql, /private\.has_active_role\('admin'::public\.app_role\)/i);
  assert.match(hardeningSql, /char_length\(v_note\)\s*>\s*500/i);
  assert.match(hardeningSql, /raise exception 'lecturer review state conflict' using errcode\s*=\s*'22023'/i);
  assert.ok(update, "review update must atomically require pending status");
  assert.ok(audit && update.index < audit.index, "review audit must follow the successful conditional update");
  assert.match(hardeningSql, /revoke all on function public\.review_lecturer\(uuid,\s*boolean,\s*text\) from public, anon, authenticated/i);
  assert.match(hardeningSql, /grant execute on function public\.review_lecturer\(uuid,\s*boolean,\s*text\) to authenticated/i);
});

test("student activation is authenticated-only, roster-backed, and replay-safe", () => {
  const activationSql = studentActivationSql();
  const body = functionBodyFrom(activationSql, "activate_student_account");
  const normalize = /upper\(trim\(coalesce\(p_student_id,\s*''\)\)\)/i.exec(body);
  const caller = /auth\.uid\(\)/i.exec(body);
  const rosterLock = /from public\.student_roster[\s\S]*for update/i.exec(body);
  const linkedGuard = /user_id is null/i.exec(body);
  const role = /(?:insert into|update) public\.user_roles/i.exec(body);
  const audit = /insert into public\.audit_events/i.exec(body);

  assert.match(activationSql, /create or replace function public\.activate_student_account\(\s*p_student_id text\s*\)/i);
  assert.match(activationSql, /security definer\s+set search_path\s*=\s*''/i);
  assert.match(activationSql, /revoke all on function public\.activate_student_account\(text\) from public, anon, authenticated/i);
  assert.match(activationSql, /grant execute on function public\.activate_student_account\(text\) to authenticated/i);
  assert.ok(normalize, "activation must normalize the supplied student identifier");
  assert.ok(caller, "activation must derive the authenticated caller from auth.uid()");
  assert.ok(rosterLock, "activation must lock the matched roster row for concurrent requests");
  assert.ok(linkedGuard, "activation must reject roster rows already linked to another user");
  assert.ok(role && audit && role.index < audit.index, "activation must assign the student role before auditing success");
  assert.match(body, /email_confirmed_at is not null/i);
  assert.match(body, /phone_confirmed_at is not null/i);
  assert.match(body, /r\.email\s*=\s*lower\(u\.email\)/i);
  assert.match(body, /r\.phone_number\s*=\s*private\.normalize_phone\(u\.phone\)/i);
  assert.match(body, /p\.status\s*=\s*'pending'::public\.account_status/i);
  assert.match(body, /'student'::public\.app_role/i);
  assert.match(body, /'activate_student_account'/i);
  assert.doesNotMatch(body, /raw_(?:user|app)_meta_data/i);
  assert.doesNotMatch(body, /verification_token/i);
});

test("roster entry validates canonical identifiers and contacts inside its definer", () => {
  const body = functionBodyFrom(studentActivationSql(), "add_student_roster_entry");

  assert.match(body, /v_student_id\s*!~\s*'\^\[A-Z0-9\]\[A-Z0-9\/_-\]\{2,31\}\$'/i);
  assert.match(body, /char_length\(v_full_name\)\s*<\s*2/i);
  assert.match(body, /char_length\(v_full_name\)\s*>\s*120/i);
  assert.match(body, /v_email\s*!~\s*'\^\[\^\\s@\]\+@\[\^\\s@\]\+\\\.\[\^\\s@\]\+\$'/i);
  assert.match(body, /v_phone_number\s*!~\s*'\^\\\+\?\[0-9\]\{7,24\}\$'/i);
  assert.match(body, /v_email is null and v_phone_number is null/i);
});

test("later migration aborts on existing eligible canonical contact duplicates", () => {
  const hardeningSql = studentContactHardeningSql();
  const preflight = /do \$contact_preflight\$[\s\S]*?\$contact_preflight\$;/i.exec(hardeningSql);
  const firstIndex = /create unique index/i.exec(hardeningSql);

  assert.ok(preflight, "contact hardening lacks a preflight block");
  assert.ok(firstIndex && preflight.index < firstIndex.index, "duplicate preflight must run before index creation");
  assert.match(preflight[0], /lower\(trim\(email\)\)[\s\S]*group by[\s\S]*having count\(\*\)\s*>\s*1/i);
  assert.match(preflight[0], /private\.normalize_phone\(phone_number\)[\s\S]*group by[\s\S]*having count\(\*\)\s*>\s*1/i);
  assert.match(preflight[0], /status\s*=\s*'pending'::public\.account_status/i);
  assert.match(preflight[0], /user_id is null/i);
  assert.match(preflight[0], /raise exception[\s\S]*v_duplicate_email_routes[\s\S]*v_duplicate_phone_routes/i);
  assert.doesNotMatch(preflight[0], /delete from|update public\.student_roster|insert into public\.student_roster/i);
});

test("later migration enforces canonical uniqueness only for eligible roster contacts", () => {
  const hardeningSql = studentContactHardeningSql();

  assert.match(studentActivationSql(), /create or replace function private\.normalize_phone\(p_phone text\)[\s\S]*?immutable/i);
  assert.match(hardeningSql, /create unique index student_roster_eligible_email_unique[\s\S]*on public\.student_roster\s*\(\(lower\(trim\(email\)\)\)\)[\s\S]*where status\s*=\s*'pending'::public\.account_status[\s\S]*and user_id is null[\s\S]*and email is not null/i);
  assert.match(hardeningSql, /create unique index student_roster_eligible_phone_unique[\s\S]*on public\.student_roster\s*\(\(private\.normalize_phone\(phone_number\)\)\)[\s\S]*where status\s*=\s*'pending'::public\.account_status[\s\S]*and user_id is null[\s\S]*and phone_number is not null/i);
});

test("later activation requires a uniquely identifying verified contact route", () => {
  const hardeningSql = studentContactHardeningSql();
  const body = functionBodyFrom(hardeningSql, "activate_student_account");

  assert.match(body, /lower\(trim\(r\.email\)\)\s*=\s*v_verified_email/i);
  assert.match(body, /private\.normalize_phone\(r\.phone_number\)\s*=\s*v_verified_phone/i);
  assert.match(body, /lower\(trim\(e\.email\)\)\s*=\s*v_verified_email[\s\S]*count\(\*\)[\s\S]*=\s*1/i);
  assert.match(body, /select count\(\*\)[\s\S]*from public\.student_roster p[\s\S]*private\.normalize_phone\(p\.phone_number\)\s*=\s*v_verified_phone[\s\S]*\)\s*=\s*1/i);
  assert.match(body, /for update of r/i);
  assert.match(body, /raise exception 'student activation unavailable' using errcode = '22023'/i);
  assert.doesNotMatch(body, /raw_(?:user|app)_meta_data/i);
});

test("later roster insertion maps canonical contact collisions to one generic error", () => {
  const hardeningSql = studentContactHardeningSql();
  const body = functionBodyFrom(hardeningSql, "add_student_roster_entry");

  assert.match(body, /exception\s+when unique_violation then\s+raise exception 'invalid student roster entry' using errcode = '22023'/i);
  assert.doesNotMatch(body, /duplicate email|duplicate phone|already exists/i);
  assert.match(hardeningSql, /revoke all on function public\.add_student_roster_entry\(text, text, text, text\) from public, anon, authenticated/i);
  assert.match(hardeningSql, /grant execute on function public\.add_student_roster_entry\(text, text, text, text\) to authenticated/i);
});
