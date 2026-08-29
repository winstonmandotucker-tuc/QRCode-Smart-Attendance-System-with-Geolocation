import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const accessHook = vi.hoisted(() => ({ current: null }));

vi.mock("../src/auth/useAccess", () => ({
  useAccess: () => accessHook.current,
}));

vi.mock("../src/utils/supabaseClient", () => ({
  supabase: { from: vi.fn(), rpc: vi.fn() },
}));

import AdminPeople from "../src/page/AdminPeople";

function createClient(addRoster) {
  const query = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    order: vi.fn(() => Promise.resolve({ data: [], error: null })),
  };
  return {
    from: vi.fn(() => query),
    rpc: vi.fn((name, args) => {
      if (name === "add_student_roster_entry") return addRoster(args);
      return Promise.resolve({ data: null, error: new Error("Unexpected RPC") });
    }),
  };
}

function renderPeople(client) {
  return render(<MemoryRouter><AdminPeople client={client} /></MemoryRouter>);
}

function fillRoster({ studentId = "stu/2026/001", fullName = " Kadiatu   Conteh ", email = " KADIATU@SCHOOL.EDU ", phone = "+232 76 000 000" } = {}) {
  fireEvent.change(screen.getByLabelText("Student ID"), { target: { value: studentId } });
  fireEvent.change(screen.getByLabelText("Student full name"), { target: { value: fullName } });
  fireEvent.change(screen.getByLabelText("Verified school email"), { target: { value: email } });
  fireEvent.change(screen.getByLabelText("Verified school phone"), { target: { value: phone } });
}

beforeEach(() => {
  accessHook.current = {
    access: { display_name: "Administrator", role: "admin", status: "active" },
    signOut: vi.fn(),
  };
});

describe("administrator roster entry", () => {
  it("normalizes a valid entry and tells administrators that activation needs a matching verified contact", async () => {
    const addRoster = vi.fn().mockResolvedValue({ data: 42, error: null });
    const client = createClient(addRoster);
    renderPeople(client);
    await screen.findByText("No lecturers are awaiting review");

    expect(screen.getByText(/matching verified school email or phone/i)).toBeTruthy();
    fillRoster();
    fireEvent.click(screen.getByRole("button", { name: "Add roster entry" }));

    await waitFor(() => expect(addRoster).toHaveBeenCalledWith({
      p_student_id: "STU/2026/001",
      p_full_name: "Kadiatu Conteh",
      p_email: "kadiatu@school.edu",
      p_phone_number: "+23276000000",
    }));
    expect(await screen.findByText("Roster entry added.")).toBeTruthy();
  });

  it("blocks invalid roster details before any RPC", async () => {
    const addRoster = vi.fn();
    renderPeople(createClient(addRoster));
    await screen.findByText("No lecturers are awaiting review");

    fillRoster({ studentId: "=BAD", fullName: "A", email: "", phone: "" });
    fireEvent.click(screen.getByRole("button", { name: "Add roster entry" }));

    expect((await screen.findByRole("alert")).textContent).toContain("verified school email or phone");
    expect(addRoster).not.toHaveBeenCalled();
  });

  it("keeps duplicate and server errors private and preserves entered details", async () => {
    const addRoster = vi.fn().mockResolvedValue({ data: null, error: new Error("duplicate key student_roster_student_id_key") });
    renderPeople(createClient(addRoster));
    await screen.findByText("No lecturers are awaiting review");

    fillRoster();
    fireEvent.click(screen.getByRole("button", { name: "Add roster entry" }));

    expect((await screen.findByRole("alert")).textContent).toContain("Unable to add this roster entry");
    expect(screen.queryByText(/duplicate key/i)).toBeNull();
    expect(screen.getByLabelText("Student ID").value).toBe("stu/2026/001");
  });
});
