import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

const migrationName = readdirSync("supabase/migrations").find((name) =>
  name.endsWith("_mfa_admin_lifecycle_student_intent.sql"),
);

assert.ok(migrationName, "MFA/admin lifecycle migration is missing");

const sql = readFileSync(`supabase/migrations/${migrationName}`, "utf8");

function functionBody(functionName) {
  const declaration = new RegExp(
    `create(?: or replace)? function (?:private|public)\\.${functionName}\\s*\\(`,
    "i",
  ).exec(sql);
  assert.ok(declaration, `${functionName}() is not defined`);
  const start = sql.indexOf("as $$", declaration.index);
  const end = sql.indexOf("$$;", start + 5);
  assert.notEqual(start, -1, `${functionName}() has no body`);
  assert.notEqual(end, -1, `${functionName}() body is not terminated`);
  return sql.slice(start + 5, end);
}

test("MFA helper makes active-admin AAL2 the database authorization boundary", () => {
  const helper = functionBody("has_active_admin_aal2");
  assert.match(sql, /security definer\s+set search_path\s*=\s*''/i);
  assert.match(helper, /auth\.jwt\(\)\s*->>\s*'aal'\)?\s*=\s*'aal2'/i);
  assert.match(helper, /private\.has_active_role\('admin'::public\.app_role\)/i);
  assert.match(sql, /profiles_read_self_or_admin[\s\S]*private\.has_active_admin_aal2\(\)/i);
  assert.match(sql, /student_roster_read_linked_or_admin[\s\S]*private\.has_active_admin_aal2\(\)/i);
  assert.match(sql, /audit_events_read_admin[\s\S]*private\.has_active_admin_aal2\(\)/i);

  for (const name of [
    "get_admin_access_summary",
    "review_lecturer",
    "add_student_roster_entry",
    "set_account_suspension",
  ]) {
    const body = functionBody(name);
    const guard = /private\.has_active_admin_aal2\(\)/i.exec(body);
    const mutation = /(?:update|insert into|return query)/i.exec(body);
    assert.ok(guard, `${name}() must require active-admin AAL2`);
    assert.ok(mutation && guard.index < mutation.index, `${name}() must authorize before work`);
  }
});

test("suspension RPC is AAL2-only, bounded, audited, and compare-and-set", () => {
  const body = functionBody("set_account_suspension");
  assert.match(sql, /create or replace function public\.set_account_suspension\(\s*p_user_id uuid,\s*p_suspended boolean,\s*p_note text\s*\)/i);
  assert.match(sql, /revoke all on function public\.set_account_suspension\(uuid, boolean, text\) from public, anon, authenticated/i);
  assert.match(sql, /grant execute on function public\.set_account_suspension\(uuid, boolean, text\) to authenticated/i);
  assert.match(body, /char_length\(v_note\)\s*>\s*500/i);
  assert.match(body, /p\.status\s*=\s*v_expected_status/i);
  assert.match(body, /raise exception 'account state conflict' using errcode\s*=\s*'22023'/i);
  assert.match(body, /insert into public\.audit_events/i);
  assert.match(body, /'set_account_suspension'/i);
});

test("account-intent trigger allows only student or lecturer candidates and never creates student lecturer rows", () => {
  const body = functionBody("handle_new_account");
  assert.match(sql, /drop trigger if exists on_auth_user_created on auth\.users/i);
  assert.match(sql, /create trigger on_auth_user_created[\s\S]*execute procedure public\.handle_new_account\(\)/i);
  assert.match(body, /raw_user_meta_data\s*->>\s*'account_intent'/i);
  assert.match(body, /v_intent\s+not in\s*\('lecturer',\s*'student'\)/i);
  assert.match(body, /if v_intent = 'lecturer' then[\s\S]*insert into public\.lecturers/i);
  assert.match(body, /else[\s\S]*'student'::public\.app_role/i);
  assert.doesNotMatch(body, /(?:role|status).*raw_user_meta_data/i);
});

test("student activation accepts a pending student candidate and only preserves the legacy pending lecturer path", () => {
  const body = functionBody("activate_student_account");
  assert.match(body, /r\.role in \('student'::public\.app_role,\s*'lecturer'::public\.app_role\)/i);
  assert.match(body, /set role = 'student'::public\.app_role/i);
  assert.match(body, /p\.status = 'pending'::public\.account_status/i);
  assert.doesNotMatch(body, /raw_(?:user|app)_meta_data/i);
});
