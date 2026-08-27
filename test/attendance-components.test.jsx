import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AttendanceSessionCard from "../src/component/AttendanceSessionCard";
import AttendanceForm from "../src/component/AttendanceForm";
import LocationVerification from "../src/component/LocationVerification";
import AttendanceReceipt from "../src/component/AttendanceReceipt";

const session = {
  course_code: "CSC 401",
  course_title: "Software Engineering",
  location_name: "LT 2, Main Campus",
  ends_at: "2026-08-27T10:15:00.000Z",
  radius_m: 50,
};

describe("attendance presentation", () => {
  it("renders trusted public session details", () => {
    render(<AttendanceSessionCard session={session} />);
    expect(screen.getByRole("heading", { name: "Software Engineering" })).toBeTruthy();
    expect(screen.getByText("CSC 401")).toBeTruthy();
    expect(screen.getByText("LT 2, Main Campus")).toBeTruthy();
    expect(screen.getByText("50 metres")).toBeTruthy();
  });

  it("associates field errors and prevents a second submit", () => {
    const onSubmit = vi.fn((event) => event.preventDefault());
    render(
      <AttendanceForm
        values={{ name: "A", matricNumber: "?" }}
        errors={{ name: "Enter your full name.", matricNumber: "Enter a valid number." }}
        isSubmitting
        onChange={() => {}}
        onSubmit={onSubmit}
        errorMessage="Location permission is required."
      />
    );
    expect(screen.getByLabelText("Full name").getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByLabelText("Matriculation number").getAttribute("aria-describedby")).toBe("matricNumber-error");
    expect(screen.getByRole("alert").textContent).toContain("Location permission is required.");
    expect(screen.getByRole("button").disabled).toBe(true);
    fireEvent.click(screen.getByRole("button"));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("announces location verification", () => {
    render(<LocationVerification />);
    expect(screen.getByRole("status").textContent).toContain("Verifying your location");
  });

  it("renders the server-backed attendance receipt", () => {
    render(
      <AttendanceReceipt
        student={{ name: "Mariama Conteh", matricNumber: "CSC/2023/041" }}
        receipt={{ course_code: "CSC 401", course_title: "Software Engineering", recorded_at: "2026-08-27T09:58:00.000Z" }}
      />
    );
    expect(screen.getByRole("heading", { name: "Attendance recorded" })).toBeTruthy();
    expect(screen.getByText("Mariama Conteh")).toBeTruthy();
    expect(screen.getByText("CSC/2023/041")).toBeTruthy();
    expect(screen.getByText("CSC 401 — Software Engineering")).toBeTruthy();
  });
});
