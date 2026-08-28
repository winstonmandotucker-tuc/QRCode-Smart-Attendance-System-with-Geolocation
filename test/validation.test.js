import assert from "node:assert/strict";
import test from "node:test";
import {
  friendlyError,
  normalizeEmail,
  normalizePhone,
  normalizeText,
  validateLecturerRegistration,
  validateMatricNumber,
  validateStudentName,
} from "../src/utils/validation.js";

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

test("normalizes lecturer registration contact details before validation", () => {
  assert.equal(normalizeEmail("  ADA@EXAMPLE.EDU "), "ada@example.edu");
  assert.equal(normalizePhone(" +232 76 000 000 "), "+23276000000");
  assert.deepEqual(
    validateLecturerRegistration({
      fullName: "  Ada   Lovelace ",
      email: " ADA@EXAMPLE.EDU ",
      phoneNumber: " +232 76 000 000 ",
      password: "a secure pass",
      confirmPassword: "a secure pass",
    }),
    {},
  );
});

test("rejects a short password and a mismatched lecturer registration password", () => {
  const errors = validateLecturerRegistration({
    fullName: "Ada Lovelace",
    email: "ada@example.edu",
    phoneNumber: "+23276000000",
    password: "short",
    confirmPassword: "different",
  });

  assert.match(errors.password, /12 characters/i);
  assert.match(errors.confirmPassword, /do not match/i);
});
