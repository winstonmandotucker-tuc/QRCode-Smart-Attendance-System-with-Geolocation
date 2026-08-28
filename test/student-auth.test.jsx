import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const supabaseSlot = vi.hoisted(() => ({ current: null }));
const accessSlot = vi.hoisted(() => ({ current: null }));

vi.mock("../src/utils/supabaseClient", () => ({
  supabase: {
    auth: {
      signUp: (...args) => supabaseSlot.current.auth.signUp(...args),
      signInWithPassword: (...args) => supabaseSlot.current.auth.signInWithPassword(...args),
    },
  },
}));
vi.mock("../src/auth/useAccess", () => ({ useAccess: () => accessSlot.current }));
vi.mock("react-hot-toast", () => ({ default: { success: vi.fn() } }));

import LoginStudent from "../src/page/LoginStudent";
import RegisterStudent from "../src/page/RegisterStudent";

function Pathname() { return <output data-testid="pathname">{useLocation().pathname}</output>; }

function renderStudent(page, path) {
  return render(<MemoryRouter initialEntries={[path]}><Routes>
    <Route path={path} element={page} />
    <Route path="/student/activate" element={<Pathname />} />
    <Route path="/student" element={<Pathname />} />
  </Routes></MemoryRouter>);
}

beforeEach(() => {
  supabaseSlot.current = { auth: {
    signUp: vi.fn().mockResolvedValue({ data: { user: { id: "student-1" } }, error: null }),
    signInWithPassword: vi.fn().mockResolvedValue({ data: {}, error: null }),
  } };
  accessSlot.current = { refresh: vi.fn().mockResolvedValue({ role: "student", status: "pending" }) };
});

describe("student authentication journey", () => {
  it("creates only a bounded student activation candidate", async () => {
    renderStudent(<RegisterStudent />, "/student/register");
    fireEvent.change(screen.getByLabelText("Full name"), { target: { value: " Kadiatu Conteh " } });
    fireEvent.change(screen.getByLabelText("School email"), { target: { value: " KADIATU@example.edu " } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "a secure password" } });
    fireEvent.change(screen.getByLabelText("Confirm password"), { target: { value: "a secure password" } });
    fireEvent.click(screen.getByRole("button", { name: "Create student account" }));

    await waitFor(() => expect(supabaseSlot.current.auth.signUp).toHaveBeenCalledWith({
      email: "kadiatu@example.edu",
      password: "a secure password",
      options: { data: { account_intent: "student", full_name: "Kadiatu Conteh" } },
    }));
    expect((await screen.findByTestId("pathname")).textContent).toBe("/student/activate");
  });

  it("routes a verified student candidate to activation after generic login", async () => {
    renderStudent(<LoginStudent />, "/student/login");
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "kadiatu@example.edu" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "a secure password" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect((await screen.findByTestId("pathname")).textContent).toBe("/student/activate");
  });
});
