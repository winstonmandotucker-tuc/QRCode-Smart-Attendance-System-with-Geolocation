import { fireEvent, render, screen } from "@testing-library/react";
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const accessHook = vi.hoisted(() => ({
  current: null,
}));

vi.mock("../src/auth/useAccess", () => ({
  useAccess: () => accessHook.current,
}));

import AccessRoute from "../src/component/AccessRoute";
import { DeniedAccessPage } from "../src/component/AccessState";
import PendingApproval from "../src/page/PendingApproval";

const activeAdmin = {
  user_id: "4e356267-f2aa-4d00-8cba-e758132e92d0",
  display_name: "Aminata Kamara",
  role: "admin",
  status: "active",
};

const activeLecturer = {
  ...activeAdmin,
  role: "lecturer",
};

function LocationProbe() {
  const location = useLocation();

  return (
    <div>
      <span data-testid="pathname">{location.pathname}</span>
      <span data-testid="from">{location.state?.from ?? "none"}</span>
    </div>
  );
}

function renderGuard({
  path = "/admin/people",
  roles = ["admin"],
} = {}) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path={path}
          element={
            <AccessRoute roles={roles}>
              <p>Protected workspace</p>
            </AccessRoute>
          }
        />
        <Route path="/loginLecturer" element={<LocationProbe />} />
        <Route path="/account/pending" element={<LocationProbe />} />
        <Route path="/account/denied" element={<LocationProbe />} />
        <Route path="/admin" element={<LocationProbe />} />
        <Route path="/lecturer" element={<LocationProbe />} />
        <Route path="/student" element={<LocationProbe />} />
      </Routes>
    </MemoryRouter>,
  );
}

function renderAccountPage(element, path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path={path} element={element} />
        <Route path="/loginLecturer" element={<LocationProbe />} />
        <Route path="/account/pending" element={<LocationProbe />} />
        <Route path="/account/denied" element={<LocationProbe />} />
        <Route path="/admin" element={<LocationProbe />} />
        <Route path="/lecturer" element={<LocationProbe />} />
        <Route path="/student" element={<LocationProbe />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  accessHook.current = {
    user: null,
    access: null,
    state: "loading",
    error: null,
    refresh: vi.fn(),
    signOut: vi.fn(),
  };
});

describe("AccessRoute", () => {
  it("keeps stale access hidden while authorization is loading", () => {
    accessHook.current = {
      ...accessHook.current,
      access: activeAdmin,
    };

    renderGuard();

    expect(screen.getByRole("main").getAttribute("aria-busy")).toBe("true");
    expect(screen.queryByText("Protected workspace")).toBeNull();
  });

  it("redirects anonymous users to login with the protected pathname", () => {
    accessHook.current = {
      ...accessHook.current,
      state: "anonymous",
    };

    renderGuard();

    expect(screen.getByTestId("pathname").textContent).toBe(
      "/loginLecturer",
    );
    expect(screen.getByTestId("from").textContent).toBe("/admin/people");
  });

  it("renders children for an active explicitly allowed role", () => {
    accessHook.current = {
      ...accessHook.current,
      user: { id: activeAdmin.user_id },
      access: activeAdmin,
      assurance: "aal2",
      state: "ready",
    };

    renderGuard();

    expect(screen.getByText("Protected workspace")).toBeTruthy();
  });

  it("redirects an active wrong-role user to their own workspace", () => {
    accessHook.current = {
      ...accessHook.current,
      user: { id: activeAdmin.user_id },
      access: activeAdmin,
      state: "ready",
    };

    renderGuard({ path: "/lecturer", roles: ["lecturer"] });

    expect(screen.getByTestId("pathname").textContent).toBe("/admin");
  });

  it("fails closed when a wrong-role destination is the current route", () => {
    accessHook.current = {
      ...accessHook.current,
      user: { id: activeAdmin.user_id },
      access: activeAdmin,
      state: "ready",
    };

    renderGuard({ path: "/admin", roles: ["lecturer"] });

    expect(screen.getByTestId("pathname").textContent).toBe(
      "/account/denied",
    );
  });

  it("redirects a pending lecturer to the approval page", () => {
    accessHook.current = {
      ...accessHook.current,
      user: { id: activeLecturer.user_id },
      access: { ...activeLecturer, status: "pending" },
      state: "ready",
    };

    renderGuard({ path: "/classSchedule", roles: ["lecturer"] });

    expect(screen.getByTestId("pathname").textContent).toBe(
      "/account/pending",
    );
  });

  it.each(["suspended", "rejected"])(
    "redirects a %s account to denial",
    (status) => {
      accessHook.current = {
        ...accessHook.current,
        user: { id: activeLecturer.user_id },
        access: { ...activeLecturer, status },
        state: "ready",
      };

      renderGuard({ path: "/previousClass", roles: ["lecturer"] });

      expect(screen.getByTestId("pathname").textContent).toBe(
        "/account/denied",
      );
    },
  );

  it("offers a retry without rendering protected content after an RPC error", () => {
    const refresh = vi.fn();
    accessHook.current = {
      ...accessHook.current,
      user: { id: activeAdmin.user_id },
      state: "error",
      error: new Error("RPC unavailable"),
      refresh,
    };

    renderGuard();

    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.queryByText("Protected workspace")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("fails closed when the provider denies a malformed access row", () => {
    accessHook.current = {
      ...accessHook.current,
      user: { id: activeAdmin.user_id },
      state: "denied",
    };

    renderGuard();

    expect(screen.getByTestId("pathname").textContent).toBe(
      "/account/denied",
    );
  });
});

describe("account-state pages", () => {
  it("shows pending approval only to an authenticated pending lecturer", () => {
    accessHook.current = {
      ...accessHook.current,
      user: { id: activeLecturer.user_id },
      access: { ...activeLecturer, status: "pending" },
      state: "ready",
    };

    renderAccountPage(<PendingApproval />, "/account/pending");

    expect(
      screen.getByRole("heading", { name: "Registration under review" }),
    ).toBeTruthy();
  });

  it("lets a pending lecturer check approval again", () => {
    const refresh = vi.fn();
    accessHook.current = {
      ...accessHook.current,
      user: { id: activeLecturer.user_id },
      access: { ...activeLecturer, status: "pending" },
      state: "ready",
      refresh,
    };

    renderAccountPage(<PendingApproval />, "/account/pending");

    fireEvent.click(screen.getByRole("button", { name: "Check again" }));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("lets a pending lecturer sign out through the access provider", () => {
    const signOut = vi.fn();
    accessHook.current = {
      ...accessHook.current,
      user: { id: activeLecturer.user_id },
      access: { ...activeLecturer, status: "pending" },
      state: "ready",
      signOut,
    };

    renderAccountPage(<PendingApproval />, "/account/pending");

    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it("redirects an active account away from the pending page without looping", () => {
    accessHook.current = {
      ...accessHook.current,
      user: { id: activeLecturer.user_id },
      access: activeLecturer,
      state: "ready",
    };

    renderAccountPage(<PendingApproval />, "/account/pending");

    expect(screen.getByTestId("pathname").textContent).toBe("/lecturer");
  });

  it("fails a non-lecturer pending account closed instead of redirecting to itself", () => {
    accessHook.current = {
      ...accessHook.current,
      user: { id: activeAdmin.user_id },
      access: { ...activeAdmin, status: "pending" },
      state: "ready",
    };

    renderAccountPage(<PendingApproval />, "/account/pending");

    expect(screen.getByTestId("pathname").textContent).toBe(
      "/account/denied",
    );
  });

  it("keeps suspended users on a stable denied page", () => {
    accessHook.current = {
      ...accessHook.current,
      user: { id: activeLecturer.user_id },
      access: { ...activeLecturer, status: "suspended" },
      state: "ready",
    };

    renderAccountPage(<DeniedAccessPage />, "/account/denied");

    expect(
      screen.getByRole("heading", { name: "Account access unavailable" }),
    ).toBeTruthy();
    expect(screen.queryByTestId("pathname")).toBeNull();
  });

  it("lets a denied user refresh access and sign out", () => {
    const refresh = vi.fn();
    const signOut = vi.fn();
    accessHook.current = {
      ...accessHook.current,
      user: { id: activeLecturer.user_id },
      access: { ...activeLecturer, status: "suspended" },
      state: "ready",
      refresh,
      signOut,
    };

    renderAccountPage(<DeniedAccessPage />, "/account/denied");

    fireEvent.click(screen.getByRole("button", { name: "Check again" }));
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it("shows no account actions while access is unresolved", () => {
    renderAccountPage(<PendingApproval />, "/account/pending");

    expect(screen.getByRole("main").getAttribute("aria-busy")).toBe("true");
    expect(screen.queryByRole("button", { name: "Check again" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Sign out" })).toBeNull();
  });

  it("offers one retry and one sign-out action after an account RPC error", () => {
    const refresh = vi.fn();
    const signOut = vi.fn();
    accessHook.current = {
      ...accessHook.current,
      user: { id: activeLecturer.user_id },
      state: "error",
      error: new Error("RPC unavailable"),
      refresh,
      signOut,
    };

    renderAccountPage(<PendingApproval />, "/account/pending");

    const retryButtons = screen.getAllByRole("button", { name: "Try again" });
    const signOutButtons = screen.getAllByRole("button", { name: "Sign out" });
    expect(retryButtons).toHaveLength(1);
    expect(signOutButtons).toHaveLength(1);
    fireEvent.click(retryButtons[0]);
    fireEvent.click(signOutButtons[0]);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it("keeps malformed active access on a stable denied page", () => {
    accessHook.current = {
      ...accessHook.current,
      user: { id: activeAdmin.user_id },
      access: { ...activeAdmin, role: "owner" },
      state: "ready",
    };

    renderAccountPage(<DeniedAccessPage />, "/account/denied");

    expect(
      screen.getByRole("heading", { name: "Account access unavailable" }),
    ).toBeTruthy();
    expect(screen.queryByTestId("pathname")).toBeNull();
  });

  it("does not preserve an account-state URL as anonymous return intent", () => {
    accessHook.current = {
      ...accessHook.current,
      state: "anonymous",
    };

    renderAccountPage(<DeniedAccessPage />, "/account/denied");

    expect(screen.getByTestId("pathname").textContent).toBe(
      "/loginLecturer",
    );
    expect(screen.getByTestId("from").textContent).toBe("none");
  });
});
