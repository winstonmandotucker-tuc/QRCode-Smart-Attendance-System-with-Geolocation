import assert from "node:assert/strict";
import test from "node:test";
import { friendlyError, normalizeText, validateMatricNumber, validateStudentName } from "../src/utils/validation.js";

test("normalizes whitespace without changing case", () => {
  assert.equal(normalizeText("  Ada   Lovelace  "), "Ada Lovelace");
});

test("accepts constrained matriculation identifiers", () => {
  assert.equal(validateMatricNumber("csc/2026/001"), true);
  assert.equal(validateMatricNumber("=cmd|' /C calc'!A0"), false);
  assert.equal(validateMatricNumber("A".repeat(33)), false);
});

test("requires a bounded student name", () => {
  assert.equal(validateStudentName("Ada Lovelace"), true);
  assert.equal(validateStudentName("A"), false);
  assert.equal(validateStudentName("A".repeat(121)), false);
});

test("does not expose unexpected backend error details", () => {
  assert.equal(
    friendlyError(new Error("relation private.payroll does not exist"), "Request failed."),
    "Request failed."
  );
  assert.equal(
    friendlyError(new Error("attendance window is closed")),
    "attendance window is closed"
  );
});
