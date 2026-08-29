import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const accessHook = vi.hoisted(() => ({ current: null }));

vi.mock("../src/auth/useAccess", () => ({
  useAccess: () => accessHook.current,
}));

vi.mock("../src/utils/supabaseClient", () => ({
  supabase: { from: vi.fn(), rpc: vi.fn() },
}));

import AdminDashboard from "../src/page/AdminDashboard";
import AdminPeople from "../src/page/AdminPeople";

const pendingLecturer = {
  user_id: "4e356267-f2aa-4d00-8cba-e758132e92d0",
  display_name: "Aminata Kamara",
  status: "pending",
  user_roles: { role: "lecturer" },
};

const activeLecturer = { ...pendingLecturer, status: "active" };

function createClient({ summary, people, review, suspension } = {}) {
  const query = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    order: vi.fn(() => Promise.resolve(people ?? { data: [], error: null })),
    maybeSingle: vi.fn(() => Promise.resolve(summary ?? { data: null, error: null })),
  };

  return {
    from: vi.fn(() => query),
    rpc: vi.fn((name, args) => {
      if (name === "get_admin_access_summary") {
        return Promise.resolve(summary ?? { data: null, error: null });
      }
      if (name === "review_lecturer") {
        return review ? review(args) : Promise.resolve({ data: null, error: null });
      }
      if (name === "set_account_suspension") {
        return suspension ? suspension(args) : Promise.resolve({ data: "suspended", error: null });
      }
      return Promise.resolve({ data: null, error: new Error("Unexpected RPC") });
    }),
  };
}

function renderDashboard(client) {
  return render(<MemoryRouter><AdminDashboard client={client} /></MemoryRouter>);
}

function renderPeople(client) {
  return render(<MemoryRouter><AdminPeople client={client} /></MemoryRouter>);
}

beforeEach(() => {
  accessHook.current = {
    access: { display_name: "Administrator", role: "admin", status: "active" },
    signOut: vi.fn(),
  };
});

describe("AdminDashboard", () => {
  it("shows an accessible summary loading state", () => {
    const client = { rpc: vi.fn(() => new Promise(() => {})) };
    renderDashboard(client);
    expect(screen.getByRole("status").textContent).toContain("Loading institution access summary");
  });

  it("renders only aggregate access metrics", async () => {
    renderDashboard(createClient({
      summary: { data: [{ pending_lecturers: 2, active_lecturers: 5, active_students: 91, suspended_accounts: 1 }], error: null },
    }));

    expect(await screen.findByText("Pending lecturers")).toBeTruthy();
    expect(screen.getByText("91")).toBeTruthy();
    expect(screen.queryByText(/@/)).toBeNull();
    expect(screen.queryByText(/\+232/)).toBeNull();
  });

  it("gives an empty-state next step when every account metric is zero", async () => {
    renderDashboard(createClient({
      summary: { data: [{ pending_lecturers: 0, active_lecturers: 0, active_students: 0, suspended_accounts: 0 }], error: null },
    }));
    expect(await screen.findByText("No access activity yet")).toBeTruthy();
  });

  it("offers safe retry guidance when the aggregate RPC fails", async () => {
    const client = createClient({ summary: { data: null, error: new Error("database connection string") } });
    renderDashboard(client);
    expect((await screen.findByRole("alert")).textContent).toContain("Unable to load the access summary");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(client.rpc).toHaveBeenCalledTimes(2));
  });
});

describe("AdminPeople", () => {
  it("shows pending lecturers without exposing contact details", async () => {
    renderPeople(createClient({ people: { data: [pendingLecturer], error: null } }));
    expect(await screen.findByText("Aminata Kamara")).toBeTruthy();
    expect(screen.getAllByText("Pending")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Approve Aminata Kamara" })).toBeTruthy();
    const lecturerRow = screen.getByText("Aminata Kamara").closest("[role='listitem']");
    expect(lecturerRow).toBeTruthy();
    expect(within(lecturerRow).queryByText(/phone/i)).toBeNull();
    expect(within(lecturerRow).queryByText(/email/i)).toBeNull();
  });

  it("requires confirmation, bounds the note, prevents repeated review, and updates the row", async () => {
    let resolveReview;
    const review = vi.fn(() => new Promise((resolve) => { resolveReview = resolve; }));
    const client = createClient({ people: { data: [pendingLecturer], error: null }, review });
    renderPeople(client);

    fireEvent.click(await screen.findByRole("button", { name: "Approve Aminata Kamara" }));
    const dialog = screen.getByRole("dialog", { name: "Approve Aminata Kamara" });
    const note = screen.getByLabelText(/Decision note/);
    fireEvent.change(note, { target: { value: "x".repeat(501) } });
    expect(note.value).toHaveLength(500);
    fireEvent.click(screen.getByRole("button", { name: "Confirm approval" }));
    expect(screen.getByRole("button", { name: "Recording decision…" }).disabled).toBe(true);
    expect(screen.getByRole("button", { name: "Cancel" }).disabled).toBe(true);

    resolveReview({ data: null, error: null });
    await waitFor(() => expect(review).toHaveBeenCalledWith({
      p_lecturer_id: pendingLecturer.user_id,
      p_approved: true,
      p_note: "x".repeat(500),
    }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getAllByText("Active")).toHaveLength(2);
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Lecturers" }));
    expect(dialog).toBeTruthy();
  });

  it("loops focus through enabled dialog controls", async () => {
    renderPeople(createClient({ people: { data: [pendingLecturer], error: null } }));
    const trigger = await screen.findByRole("button", { name: "Approve Aminata Kamara" });
    fireEvent.click(trigger);

    const dialog = screen.getByRole("dialog", { name: "Approve Aminata Kamara" });
    const confirm = screen.getByRole("button", { name: "Confirm approval" });
    const note = screen.getByLabelText(/Decision note/);
    expect(document.activeElement).toBe(confirm);

    fireEvent.keyDown(dialog, { key: "Tab" });
    expect(document.activeElement).toBe(note);
    fireEvent.keyDown(dialog, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(confirm);
  });

  it("closes on Escape only while idle and restores the trigger focus", async () => {
    let resolveReview;
    const client = createClient({
      people: { data: [pendingLecturer], error: null },
      review: vi.fn(() => new Promise((resolve) => { resolveReview = resolve; })),
    });
    renderPeople(client);
    const trigger = await screen.findByRole("button", { name: "Reject Aminata Kamara" });
    fireEvent.click(trigger);
    let dialog = screen.getByRole("dialog", { name: "Reject Aminata Kamara" });

    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(trigger);

    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("button", { name: "Confirm rejection" }));
    dialog = screen.getByRole("dialog", { name: "Reject Aminata Kamara" });
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(screen.getByRole("dialog", { name: "Reject Aminata Kamara" })).toBeTruthy();
    resolveReview({ data: null, error: null });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("confirms a rejection and keeps the pending row when review is rejected by the server", async () => {
    const client = createClient({
      people: { data: [pendingLecturer], error: null },
      review: vi.fn(() => Promise.resolve({ data: null, error: new Error("permission detail") })),
    });
    renderPeople(client);
    fireEvent.click(await screen.findByRole("button", { name: "Reject Aminata Kamara" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm rejection" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Unable to record this decision");
    expect(screen.getAllByText("Pending")).toHaveLength(2);
  });

  it("guides administrators when no lecturers are awaiting review", async () => {
    renderPeople(createClient({ people: { data: [], error: null } }));
    expect(await screen.findByText("No lecturers are awaiting review")).toBeTruthy();
  });

  it("confirms and records an active-to-suspended lifecycle action once", async () => {
    const suspension = vi.fn().mockResolvedValue({ data: "suspended", error: null });
    renderPeople(createClient({ people: { data: [activeLecturer], error: null }, suspension }));

    fireEvent.click(await screen.findByRole("button", { name: "Suspend Aminata Kamara" }));
    expect(screen.getByRole("dialog", { name: "Suspend Aminata Kamara" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Decision note/), { target: { value: "Access review" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirm suspension" }));

    await waitFor(() => expect(suspension).toHaveBeenCalledWith({
      p_user_id: activeLecturer.user_id,
      p_suspended: true,
      p_note: "Access review",
    }));
    expect((await screen.findAllByText("Suspended")).length).toBeGreaterThan(1);
  });
});
