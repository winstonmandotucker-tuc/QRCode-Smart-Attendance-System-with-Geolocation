import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const supabaseSlot = vi.hoisted(() => ({
  current: null,
}));
const accessSlot = vi.hoisted(() => ({
  current: null,
}));

vi.mock("../src/utils/supabaseClient", () => ({
  supabase: {
    auth: {
      signUp: (...args) => supabaseSlot.current.auth.signUp(...args),
      signInWithPassword: (...args) =>
        supabaseSlot.current.auth.signInWithPassword(...args),
    },
  },
}));

vi.mock("../src/auth/useAccess", () => ({
  useAccess: () => accessSlot.current,
}));

vi.mock("react-hot-toast", () => ({
  default: { success: vi.fn(), error: vi.fn() },
}));

import LoginLecturer from "../src/page/LoginLecturer";
import PendingApproval from "../src/page/PendingApproval";
import RegisterLecturer from "../src/page/RegisterLecturer";

function LocationProbe() {
  const location = useLocation();
  return <p data-testid="pathname">{location.pathname}</p>;
}

function renderAuth(page, { path = "/loginLecturer", state } = {}) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: path, state }]}>
      <Routes>
        <Route path={path} element={page} />
        <Route path="/admin" element={<LocationProbe />} />
        <Route path="/admin/people" element={<LocationProbe />} />
        <Route path="/lecturer" element={<LocationProbe />} />
        <Route path="/classSchedule" element={<LocationProbe />} />
        <Route path="/account/pending" element={<LocationProbe />} />
        <Route path="/account/denied" element={<LocationProbe />} />
      </Routes>
    </MemoryRouter>,
  );
}

function fillRegistration({
  fullName = "  Ada   Lovelace ",
  email = " ADA@EXAMPLE.EDU ",
  phoneNumber = " +232 76 000 000 ",
  password = "a secure pass",
  confirmPassword = password,
} = {}) {
  fireEvent.change(screen.getByLabelText("Full name"), { target: { value: fullName } });
  fireEvent.change(screen.getByLabelText("School email"), { target: { value: email } });
  fireEvent.change(screen.getByLabelText("Phone number"), { target: { value: phoneNumber } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: password } });
  fireEvent.change(screen.getByLabelText("Confirm password"), { target: { value: confirmPassword } });
}

beforeEach(() => {
  supabaseSlot.current = {
    auth: {
      signUp: vi.fn().mockResolvedValue({ data: { user: { id: "lecturer-1" } }, error: null }),
      signInWithPassword: vi.fn().mockResolvedValue({ data: {}, error: null }),
    },
  };
  accessSlot.current = {
    refresh: vi.fn().mockResolvedValue({
      role: "lecturer",
      status: "active",
    }),
  };
});

describe("lecturer registration", () => {
  it("normalizes registration details and confirms the pending review route", async () => {
    renderAuth(<RegisterLecturer />, { path: "/registerLecturer" });
    fillRegistration();
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    await waitFor(() => expect(supabaseSlot.current.auth.signUp).toHaveBeenCalledTimes(1));
    expect(supabaseSlot.current.auth.signUp).toHaveBeenCalledWith({
      email: "ada@example.edu",
      password: "a secure pass",
      options: { data: { account_intent: "lecturer", full_name: "Ada Lovelace", phone_number: "+23276000000" } },
    });
    expect((await screen.findByTestId("pathname")).textContent).toBe("/account/pending");
  });

  it("shows separate email-confirmation and administrator-review requirements after signup", () => {
    accessSlot.current = { ...accessSlot.current, state: "anonymous" };
    render(
      <MemoryRouter initialEntries={[{ pathname: "/account/pending", state: { registrationSubmitted: true } }]}>
        <Routes>
          <Route path="/account/pending" element={<PendingApproval />} />
          <Route path="/loginLecturer" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText(/confirm your email/i)).toBeTruthy();
    expect(screen.getByText(/administrator review/i)).toBeTruthy();
  });

  it("reports one accessible summary with linked password errors", () => {
    renderAuth(<RegisterLecturer />, { path: "/registerLecturer" });
    fillRegistration({ password: "short", confirmPassword: "different" });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect(screen.getByRole("alert").textContent).toMatch(/12 characters/i);
    expect(screen.getByLabelText("Password").getAttribute("aria-describedby")).toContain("password-error");
    expect(screen.getByLabelText("Confirm password").getAttribute("aria-describedby")).toContain("confirmPassword-error");
    expect(supabaseSlot.current.auth.signUp).not.toHaveBeenCalled();
  });

  it("locks duplicate registration submits while the request is pending", async () => {
    let resolveSignup;
    supabaseSlot.current.auth.signUp.mockReturnValue(
      new Promise((resolve) => { resolveSignup = resolve; }),
    );
    renderAuth(<RegisterLecturer />, { path: "/registerLecturer" });
    fillRegistration();

    const submit = screen.getByRole("button", { name: "Create account" });
    fireEvent.click(submit);
    fireEvent.click(submit);
    expect(supabaseSlot.current.auth.signUp).toHaveBeenCalledTimes(1);

    resolveSignup({ data: { user: { id: "lecturer-1" } }, error: null });
    expect((await screen.findByTestId("pathname")).textContent).toBe("/account/pending");
  });

  it("keeps unexpected registration backend details out of the UI", async () => {
    supabaseSlot.current.auth.signUp.mockResolvedValue({
      data: { user: null },
      error: new Error("relation private.staff_payroll does not exist"),
    });
    renderAuth(<RegisterLecturer />, { path: "/registerLecturer" });
    fillRegistration();
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect((await screen.findByRole("alert")).textContent).toContain("Unable to create your account");
    expect(screen.queryByText(/staff_payroll/i)).toBeNull();
  });
});

describe("lecturer login", () => {
  function fillLogin() {
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: " ADA@EXAMPLE.EDU " } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "a secure pass" } });
  }

  it.each([
    ["admin", "active", "/admin"],
    ["lecturer", "active", "/lecturer"],
    ["lecturer", "pending", "/account/pending"],
    ["lecturer", "suspended", "/account/denied"],
  ])("routes a %s %s account from refreshed access", async (role, status, destination) => {
    accessSlot.current.refresh.mockResolvedValue({ role, status });
    renderAuth(<LoginLecturer />);
    fillLogin();
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect((await screen.findByTestId("pathname")).textContent).toBe(destination);
    expect(accessSlot.current.refresh).toHaveBeenCalledTimes(1);
    expect(supabaseSlot.current.auth.signInWithPassword).toHaveBeenCalledWith({
      email: "ada@example.edu",
      password: "a secure pass",
    });
  });

  it("uses only an allowed local return intent after active login", async () => {
    accessSlot.current.refresh.mockResolvedValue({ role: "admin", status: "active" });
    renderAuth(<LoginLecturer />, { state: { from: "/admin/people" } });
    fillLogin();
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect((await screen.findByTestId("pathname")).textContent).toBe("/admin/people");
  });

  it("rejects external, unallowlisted, and wrong-role return intents", async () => {
    accessSlot.current.refresh.mockResolvedValue({ role: "lecturer", status: "active" });
    const { unmount } = renderAuth(<LoginLecturer />, { state: { from: "//attacker.example" } });
    fillLogin();
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect((await screen.findByTestId("pathname")).textContent).toBe("/lecturer");
    unmount();

    renderAuth(<LoginLecturer />, { state: { from: "/lecturer/unexpected" } });
    fillLogin();
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect((await screen.findByTestId("pathname")).textContent).toBe("/lecturer");
    unmount();

    renderAuth(<LoginLecturer />, { state: { from: "/admin/people" } });
    fillLogin();
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect((await screen.findByTestId("pathname")).textContent).toBe("/lecturer");
  });

  it("uses a generic login error without identifying an account", async () => {
    supabaseSlot.current.auth.signInWithPassword.mockResolvedValue({
      data: {},
      error: new Error("User record for ada@example.edu is disabled"),
    });
    renderAuth(<LoginLecturer />);
    fillLogin();
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect((await screen.findByRole("alert")).textContent).toContain("We could not sign you in");
    expect(screen.queryByText(/ada@example.edu|disabled/i)).toBeNull();
  });
});
