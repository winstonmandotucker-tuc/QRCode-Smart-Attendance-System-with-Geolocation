import assert from "node:assert/strict";
import test from "node:test";
import {
  getFreshPosition,
  mapAttendanceError,
  validateAttendanceIdentity,
} from "../src/utils/attendance.js";

test("normalizes a valid attendance identity", () => {
  assert.deepEqual(
    validateAttendanceIdentity({ name: "  Mariama   Conteh ", matricNumber: " csc/2023/041 ", role: "admin" }),
    {
      values: { name: "Mariama Conteh", matricNumber: "CSC/2023/041" },
      errors: {},
      isValid: true,
    }
  );
});

test("returns field-specific identity errors", () => {
  assert.deepEqual(validateAttendanceIdentity({ name: "A", matricNumber: "?" }), {
    values: { name: "A", matricNumber: "?" },
    errors: {
      name: "Enter your full name using 2–120 characters.",
      matricNumber: "Use 3–32 letters, numbers, /, _ or -.",
    },
    isValid: false,
  });
});

test("rejects geolocation outside a secure context", async () => {
  await assert.rejects(
    getFreshPosition({}, false, "school.example"),
    /Location requires a secure HTTPS connection/
  );
});

test("rejects a missing geolocation API", async () => {
  await assert.rejects(getFreshPosition(undefined, true, "school.example"), /not available/);
});

test("returns only fresh numeric location evidence", async () => {
  let receivedOptions;
  const geolocation = {
    getCurrentPosition(success, _failure, options) {
      receivedOptions = options;
      success({ coords: { latitude: 8.48, longitude: -13.23, accuracy: 12, altitude: 99 } });
    },
  };
  assert.deepEqual(await getFreshPosition(geolocation, true, "school.example"), {
    latitude: 8.48,
    longitude: -13.23,
    accuracy: 12,
  });
  assert.deepEqual(receivedOptions, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
});

test("maps expected attendance failures without exposing backend details", () => {
  assert.deepEqual(mapAttendanceError({ code: 1 }), {
    kind: "permission",
    message: "Location permission is required to mark attendance.",
  });
  assert.equal(mapAttendanceError(new Error("attendance window is closed")).kind, "closed");
  assert.equal(mapAttendanceError(new Error("attendance has already been recorded for this student")).kind, "duplicate");
  assert.deepEqual(mapAttendanceError(new Error("relation private.payroll missing")), {
    kind: "unknown",
    message: "Attendance could not be recorded. Please try again.",
  });
});
