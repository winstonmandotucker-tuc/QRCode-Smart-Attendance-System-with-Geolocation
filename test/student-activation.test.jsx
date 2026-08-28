import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const accessHook = vi.hoisted(() => ({ current: null }));

vi.mock("../src/auth/useAccess", () => ({
  useAccess: () => accessHook.current,
}));

vi.mock("../src/utils/supabaseClient", () => ({
  supabase: { rpc: vi.fn() },
}));

import StudentActivate from "../src/page/StudentActivate";
import StudentHome from "../src/page/StudentHome";

function Pathname() {
  return <output data-testid="pathname">{useLocation().pathname}</output>;
}

function renderActivation(client) {
  return render(
    <MemoryRouter initialEntries={["/student/activate"]}>
      <StudentActivate client={client} />
      <Pathname />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  accessHook.current = {
    access: { display_name: "Kadiatu Conteh", role: "student", status: "pending" },
    state: "ready",
    refresh: vi.fn(),
    signOut: vi.fn(),
  };
});

describe("StudentActivate", () => {
  it("submits only a normalized roster identifier and keeps verified contact proof server-side", async () => {
    const refresh = vi.fn().mockResolvedValue({
      user_id: "4e356267-f2aa-4d00-8cba-e758132e92d0",
      display_name: "Kadiatu Conteh",
      role: "student",
      status: "active",
    });
    accessHook.current = { ...accessHook.current, refresh };
    const client = { rpc: vi.fn().mockResolvedValue({ data: null, error: null }) };
    renderActivation(client);

    fireEvent.change(screen.getByLabelText("Student ID"), { target: { value: " stu/2026/001 " } });
    expect(screen.queryByLabelText(/email/i)).toBeNull();
    expect(screen.queryByLabelText(/phone/i)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Activate account" }));

    await waitFor(() => expect(client.rpc).toHaveBeenCalledWith("activate_student_account", {
      p_student_id: "STU/2026/001",
    }));
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId("pathname").textContent).toBe("/student");
  });

  it.each([
    ["no roster match", "We could not activate this account. Check your student ID and verified school contact, then try again."],
    ["roster already linked", "We could not activate this account. Check your student ID and verified school contact, then try again."],
  ])("shows one privacy-safe activation error for %s", async (_reason, expected) => {
    const client = {
      rpc: vi.fn().mockResolvedValue({ data: null, error: new Error("internal roster detail") }),
    };
    renderActivation(client);

    fireEvent.change(screen.getByLabelText("Student ID"), { target: { value: "STU/2026/001" } });
    fireEvent.click(screen.getByRole("button", { name: "Activate account" }));

    expect((await screen.findByRole("alert")).textContent).toContain(expected);
    expect(screen.queryByText("internal roster detail")).toBeNull();
  });

  it("locks repeated activation submits while the authoritative request is pending", async () => {
    let resolveActivation;
    const client = {
      rpc: vi.fn(() => new Promise((resolve) => { resolveActivation = resolve; })),
    };
    renderActivation(client);

    fireEvent.change(screen.getByLabelText("Student ID"), { target: { value: "STU/2026/001" } });
    const submit = screen.getByRole("button", { name: "Activate account" });
    fireEvent.click(submit);
    fireEvent.click(submit);

    expect(client.rpc).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Activating account…" }).disabled).toBe(true);
    resolveActivation({ data: null, error: new Error("denied") });
    await screen.findByRole("alert");
  });

  it("does not claim activation when the access refresh is not an active student row", async () => {
    const refresh = vi.fn().mockResolvedValue({
      user_id: "4e356267-f2aa-4d00-8cba-e758132e92d0",
      display_name: "Kadiatu Conteh",
      role: "student",
      status: "pending",
    });
    accessHook.current = { ...accessHook.current, refresh };
    const client = { rpc: vi.fn().mockResolvedValue({ data: null, error: null }) };
    renderActivation(client);

    fireEvent.change(screen.getByLabelText("Student ID"), { target: { value: "STU/2026/001" } });
    fireEvent.click(screen.getByRole("button", { name: "Activate account" }));

    expect((await screen.findByRole("alert")).textContent).toContain("We could not confirm account activation");
    expect(screen.getByTestId("pathname").textContent).toBe("/student/activate");
  });
});

describe("StudentHome", () => {
  it("provides an authenticated student workspace empty state", () => {
    accessHook.current = {
      access: { display_name: "Kadiatu Conteh", role: "student", status: "active" },
      signOut: vi.fn(),
    };
    render(<MemoryRouter><StudentHome /></MemoryRouter>);

    expect(screen.getByRole("heading", { name: "Your attendance" })).toBeTruthy();
    expect(screen.getByText("No attendance activity yet")).toBeTruthy();
    expect(screen.getByText("Student workspace")).toBeTruthy();
  });
});
