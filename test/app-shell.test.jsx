import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const accessHook = vi.hoisted(() => ({
  current: null,
}));

vi.mock("../src/auth/useAccess", () => ({
  useAccess: () => accessHook.current,
}));

vi.mock("../src/utils/supabaseClient", () => ({
  supabase: { from: vi.fn() },
}));

import AppShell from "../src/component/AppShell";
import LecturerDashboard from "../src/page/LecturerDashboard";

const access = {
  user_id: "4e356267-f2aa-4d00-8cba-e758132e92d0",
  display_name: "Aminata Kamara",
  role: "lecturer",
  status: "active",
};

function renderShell(initialEntry = "/lecturer") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AppShell
        role="lecturer"
        navigation={[
          { label: "Dashboard", to: "/lecturer" },
          { label: "Schedule class", to: "/classSchedule" },
        ]}
      >
        <h1>Lecturer workspace</h1>
      </AppShell>
    </MemoryRouter>,
  );
}

function createClient(result) {
  const query = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    order: vi.fn(() => Promise.resolve(result)),
  };

  return {
    from: vi.fn(() => query),
  };
}

beforeEach(() => {
  accessHook.current = {
    user: { id: access.user_id },
    access,
    state: "ready",
    signOut: vi.fn().mockResolvedValue({ error: null }),
  };
});

describe("AppShell", () => {
  it("provides a skip link, one main landmark, and a visible role", () => {
    renderShell();

    expect(screen.getByRole("link", { name: "Skip to main content" })).toBeTruthy();
    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(screen.getByText("Lecturer")).toBeTruthy();
  });

  it("marks the current page and keeps mobile navigation keyboard reachable", () => {
    renderShell();

    expect(screen.getByRole("link", { name: "Dashboard" }).getAttribute("aria-current")).toBe("page");

    const menuButton = screen.getByRole("button", { name: "Open navigation" });
    menuButton.focus();
    fireEvent.click(menuButton);

    expect(screen.getByRole("complementary", { name: "Mobile navigation" })).toBeTruthy();
    expect(screen.getAllByRole("link", { name: "Schedule class" })[0]).toBeTruthy();
  });

  it("offers a user menu that signs out through the access provider", async () => {
    const signOut = vi.fn().mockResolvedValue({ error: null });
    accessHook.current = { ...accessHook.current, signOut };
    renderShell();

    fireEvent.click(screen.getByRole("button", { name: "Open user menu" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Sign out" }));

    await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1));
  });
});

describe("LecturerDashboard", () => {
  it("announces loading while owned classes are loading", () => {
    const client = {
      from: vi.fn(() => {
        const query = {
          select: vi.fn(() => query),
          eq: vi.fn(() => query),
          order: vi.fn(() => new Promise(() => {})),
        };
        return query;
      }),
    };

    render(
      <MemoryRouter>
        <LecturerDashboard client={client} />
      </MemoryRouter>,
    );

    expect(screen.getByRole("status").textContent).toContain("Loading your classes");
  });

  it("guides lecturers to schedule their first class when none exist", async () => {
    render(
      <MemoryRouter>
        <LecturerDashboard client={createClient({ data: [], error: null })} />
      </MemoryRouter>,
    );

    expect(await screen.findByText("No classes scheduled yet")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Schedule a class" })).toBeTruthy();
  });

  it("shows a safe retry state when the class query fails", async () => {
    const client = createClient({ data: null, error: new Error("Database unavailable") });
    render(
      <MemoryRouter>
        <LecturerDashboard client={client} />
      </MemoryRouter>,
    );

    expect((await screen.findByRole("alert")).textContent).toContain("Unable to load your classes");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(client.from).toHaveBeenCalledTimes(2));
  });

  it("renders owned classes with attendance counts and active status", async () => {
    const client = createClient({
      data: [
        {
          course_id: "class-1",
          course_code: "CSC 401",
          course_title: "Software Engineering",
          location_name: "Lab 2",
          starts_at: "2026-08-28T10:00:00.000Z",
          ends_at: "2026-08-28T12:00:00.000Z",
          attendance: [{ count: 18 }],
        },
      ],
      error: null,
    });

    render(
      <MemoryRouter>
        <LecturerDashboard client={client} now={new Date("2026-08-28T10:30:00.000Z")} />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Software Engineering")).toBeTruthy();
    expect(screen.getByText("Active now")).toBeTruthy();
    expect(screen.getByText("18 attendees")).toBeTruthy();
  });

  it("keeps ended classes out of today and upcoming", async () => {
    const client = createClient({
      data: [
        {
          course_id: "past-class",
          course_code: "CSC 210",
          course_title: "Past Algorithms Class",
          location_name: "Lab 1",
          starts_at: "2026-08-27T08:00:00.000Z",
          ends_at: "2026-08-27T10:00:00.000Z",
          attendance: [{ count: 20 }],
        },
        {
          course_id: "future-class",
          course_code: "CSC 410",
          course_title: "Upcoming Security Class",
          location_name: "Lab 3",
          starts_at: "2026-08-29T10:00:00.000Z",
          ends_at: "2026-08-29T12:00:00.000Z",
          attendance: [{ count: 0 }],
        },
      ],
      error: null,
    });

    render(
      <MemoryRouter>
        <LecturerDashboard client={client} now={new Date("2026-08-28T10:30:00.000Z")} />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Upcoming Security Class")).toBeTruthy();
    expect(screen.queryByText("Past Algorithms Class")).toBeNull();
  });
});
