import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

const accessSlot = vi.hoisted(() => ({ current: null }));

vi.mock("../src/auth/useAccess", () => ({
  useAccess: () => accessSlot.current,
}));

import AccessRoute from "../src/component/AccessRoute";

function renderAdminGuard() {
  return render(
    <MemoryRouter initialEntries={["/admin"]}>
      <Routes>
        <Route path="/admin" element={<AccessRoute roles={["admin"]}><p>Private administrator data</p></AccessRoute>} />
        <Route path="/loginLecturer" element={<p>Login</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("administrator MFA route gate", () => {
  it("fails closed at AAL1, gives an actionable MFA screen, and signs out without rendering admin data", () => {
    const signOut = vi.fn();
    accessSlot.current = {
      state: "ready",
      access: { user_id: "admin-1", display_name: "Administrator", role: "admin", status: "active" },
      assurance: "aal1",
      signOut,
    };
    renderAdminGuard();

    expect(screen.getByRole("heading", { name: "Multi-factor authentication required" })).toBeTruthy();
    expect(screen.queryByText("Private administrator data")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it("renders admin content only after AAL2 is observed", () => {
    accessSlot.current = {
      state: "ready",
      access: { user_id: "admin-1", display_name: "Administrator", role: "admin", status: "active" },
      assurance: "aal2",
      signOut: vi.fn(),
    };
    renderAdminGuard();
    expect(screen.getByText("Private administrator data")).toBeTruthy();
  });
});
