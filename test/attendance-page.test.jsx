import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("../src/utils/supabaseClient", () => ({ supabase: { rpc } }));

import Attendance from "../src/page/Attendance";

const session = {
  course_code: "CSC 401",
  course_title: "Software Engineering",
  location_name: "LT 2, Main Campus",
  ends_at: "2026-08-27T10:15:00.000Z",
  radius_m: 50,
};

const renderAttendance = (entry) => render(
  <MemoryRouter initialEntries={[entry]}>
    <Routes><Route path="/attendance" element={<Attendance />} /></Routes>
  </MemoryRouter>
);

describe("attendance page", () => {
  beforeEach(() => {
    rpc.mockReset();
    Object.defineProperty(window, "isSecureContext", { configurable: true, value: true });
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: { getCurrentPosition: (success) => success({ coords: { latitude: 8.48, longitude: -13.23, accuracy: 9 } }) },
    });
  });

  it("explains an incomplete QR code without calling Supabase", async () => {
    renderAttendance("/attendance");
    expect((await screen.findByRole("alert")).textContent).toContain("incomplete");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("renders a validated attendance session", async () => {
    rpc.mockResolvedValueOnce({ data: [session], error: null });
    renderAttendance("/attendance?session=abc&token=secret");
    expect(await screen.findByRole("heading", { name: "Software Engineering" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Verify location & mark attendance" })).toBeTruthy();
  });

  it("shows a server-backed receipt after successful verification", async () => {
    rpc
      .mockResolvedValueOnce({ data: [session], error: null })
      .mockResolvedValueOnce({ data: [{ recorded_at: "2026-08-27T09:58:00.000Z", distance_m: 7, course_code: "CSC 401", course_title: "Software Engineering" }], error: null });
    renderAttendance("/attendance?session=abc&token=secret");
    fireEvent.change(await screen.findByLabelText("Full name"), { target: { name: "name", value: "Mariama Conteh" } });
    fireEvent.change(screen.getByLabelText("Matriculation number"), { target: { name: "matricNumber", value: "CSC/2023/041" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify location & mark attendance" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Attendance recorded" })).toBeTruthy());
    expect(screen.getByText("Mariama Conteh")).toBeTruthy();
    expect(rpc).toHaveBeenLastCalledWith("mark_attendance", expect.objectContaining({ p_accuracy_m: 9 }));
  });
});
