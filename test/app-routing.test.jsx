import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { createMemoryRouter } from "react-router-dom";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const clientSlot = vi.hoisted(() => ({ current: null }));
const NativeRequest = globalThis.Request;
const originalConsoleError = console.error;
let consoleError;

class RouterTestRequest extends NativeRequest {
  constructor(input, init = {}) {
    const { signal, ...compatibleInit } = init;
    super(input, compatibleInit);
    if (signal) {
      Object.defineProperty(this, "signal", { value: signal });
    }
  }
}

vi.mock("../src/utils/supabaseClient", () => ({
  supabase: {
    auth: {
      getUser: (...args) => clientSlot.current.auth.getUser(...args),
      getSession: (...args) => clientSlot.current.auth.getSession(...args),
      mfa: {
        getAuthenticatorAssuranceLevel: (...args) =>
          clientSlot.current.auth.mfa.getAuthenticatorAssuranceLevel(...args),
      },
      onAuthStateChange: (...args) =>
        clientSlot.current.auth.onAuthStateChange(...args),
      signOut: (...args) => clientSlot.current.auth.signOut(...args),
    },
    rpc: (...args) => clientSlot.current.rpc(...args),
    from: (...args) => clientSlot.current.from(...args),
  },
}));

import App from "../src/App";
import { createAppRouter } from "../src/appRouter";

beforeAll(() => {
  globalThis.Request = RouterTestRequest;
  consoleError = vi.spyOn(console, "error").mockImplementation((message, ...args) => {
    if (
      typeof message === "string" &&
      message.includes("You provided a `value` prop to a form field")
    ) {
      return;
    }
    originalConsoleError.call(console, message, ...args);
  });
});

afterAll(() => {
  consoleError.mockRestore();
  globalThis.Request = NativeRequest;
});

const user = {
  id: "4e356267-f2aa-4d00-8cba-e758132e92d0",
  aud: "authenticated",
  role: "authenticated",
  email: "aminata@example.edu",
  phone: "",
  app_metadata: {},
  user_metadata: {},
  identities: [],
  created_at: "2026-08-27T12:00:00.000Z",
};

const roleHomes = {
  admin: "/admin",
  lecturer: "/lecturer",
  student: "/student",
};

function createQuery(table) {
  const query = {};
  query.select = vi.fn(() => query);
  query.eq = vi.fn(() => query);
  query.single = vi.fn().mockResolvedValue({
    data:
      table === "lecturers"
        ? {
            lecturer_id: user.id,
            full_name: "Aminata Kamara",
            phone_number: "+23276000000",
          }
        : null,
    error: null,
  });
  query.order = vi.fn().mockResolvedValue({ data: [], error: null });
  return query;
}

function createClient({ role = null, status = "active", getUser } = {}) {
  const currentUser = role ? user : null;
  const getUserMock =
    getUser ??
    vi.fn().mockResolvedValue({
      data: { user: currentUser },
      error: null,
    });
  const access = role
    ? {
        user_id: user.id,
        display_name: "Aminata Kamara",
        role,
        status,
      }
    : null;

  return {
    auth: {
      getUser: getUserMock,
      getSession: vi.fn().mockResolvedValue({
        data: { session: currentUser ? { user: currentUser } : null },
        error: null,
      }),
      mfa: {
        getAuthenticatorAssuranceLevel: vi.fn().mockResolvedValue({
          data: { currentLevel: role === "admin" ? "aal2" : "aal1" },
          error: null,
        }),
      },
      onAuthStateChange: vi.fn(() => ({
        data: { subscription: { unsubscribe: vi.fn() } },
      })),
      signOut: vi.fn().mockResolvedValue({ error: null }),
    },
    rpc: vi.fn((name) => {
      if (name === "get_my_access") {
        return Promise.resolve({ data: access ? [access] : [], error: null });
      }
      return Promise.resolve({ data: null, error: new Error("Unexpected RPC") });
    }),
    from: vi.fn((table) => createQuery(table)),
  };
}

function createPublicClient() {
  return createClient({
    getUser: vi.fn(() => new Promise(() => {})),
  });
}

async function renderRoute(path, client, { singletonClient = client } = {}) {
  const router = createAppRouter(createMemoryRouter, {
    initialEntries: [path],
  });
  clientSlot.current = singletonClient;
  const view = render(<App router={router} client={client} />);
  return { ...view, router };
}

afterEach(() => {
  cleanup();
  clientSlot.current = null;
});

const protectedRoutes = [
  {
    path: "/admin",
    role: "admin",
    marker: "Administrator workspace",
  },
  {
    path: "/admin/people",
    role: "admin",
    marker: "People and access",
  },
  {
    path: "/lecturer",
    role: "lecturer",
    marker: "Your teaching day",
  },
  {
    path: "/classSchedule",
    role: "lecturer",
    marker: "Schedule a class using the form below",
  },
  {
    path: "/previousClass",
    role: "lecturer",
    marker: "List of Previous Classes",
  },
  {
    path: "/student",
    role: "student",
    marker: "Student workspace",
  },
];

describe("application role routes", () => {
  it.each(protectedRoutes)(
    "assigns only the $role role to $path",
    async ({ path, role, marker }) => {
      const allowedView = await renderRoute(path, createClient({ role }));
      expect(await screen.findByText(marker)).toBeTruthy();
      expect(allowedView.router.state.location.pathname).toBe(path);
      allowedView.unmount();

      for (const wrongRole of Object.keys(roleHomes).filter(
        (candidate) => candidate !== role,
      )) {
        const deniedView = await renderRoute(
          path,
          createClient({ role: wrongRole }),
        );
        await waitFor(() =>
          expect(deniedView.router.state.location.pathname).toBe(
            roleHomes[wrongRole],
          ),
        );
        deniedView.unmount();
      }
    },
  );
});

it("redirects the legacy class-details URL to the lecturer dashboard", async () => {
  const view = await renderRoute("/classDetails", createClient({ role: "lecturer" }));

  await waitFor(() =>
    expect(view.router.state.location.pathname).toBe("/lecturer"),
  );
  expect(await screen.findByRole("heading", { name: "Your teaching day" })).toBeTruthy();
});

describe("application account and public routes", () => {
  it("renders the pending account page through the real provider", async () => {
    await renderRoute(
      "/account/pending",
      createClient({ role: "lecturer", status: "pending" }),
    );

    expect(
      await screen.findByRole("heading", {
        name: "Registration under review",
      }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Check again" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeTruthy();
  });

  it("renders the denied account page through the real provider", async () => {
    await renderRoute(
      "/account/denied",
      createClient({ role: "lecturer", status: "suspended" }),
    );

    expect(
      await screen.findByRole("heading", {
        name: "Account access unavailable",
      }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Check again" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeTruthy();
  });

  it("keeps attendance public", async () => {
    await renderRoute("/attendance", createPublicClient());

    expect(
      await screen.findByRole("heading", { name: "Mark attendance" }),
    ).toBeTruthy();
    expect(
      await screen.findByText(
        "This QR code is incomplete. Ask the lecturer for a new code.",
      ),
    ).toBeTruthy();
  });

  it("never presents an attendance success claim from a direct URL", async () => {
    await renderRoute("/success", createPublicClient());

    expect(screen.queryByRole("heading", { name: "Success!" })).toBeNull();
    expect(
      await screen.findByText(
        "This QR code is incomplete. Ask the lecturer for a new code.",
      ),
    ).toBeTruthy();
  });
});

it("wraps protected routes in AccessProvider before rendering children", async () => {
  let resolveUser;
  const pendingUser = new Promise((resolve) => {
    resolveUser = resolve;
  });
  const client = createClient({
    role: "admin",
    getUser: vi.fn(() => pendingUser),
  });

  const view = await renderRoute("/admin", client);
  expect(screen.getByRole("main").getAttribute("aria-busy")).toBe("true");
  expect(screen.queryByText("Administrator workspace")).toBeNull();

  await act(async () => {
    resolveUser({ data: { user }, error: null });
    await pendingUser;
  });

  expect(await screen.findByText("Administrator workspace")).toBeTruthy();
  expect(view.router.state.location.pathname).toBe("/admin");
});

it("signs out the transitional lecturer page through AccessProvider", async () => {
  const providerClient = createClient({ role: "lecturer" });
  const singletonClient = createClient({ role: "lecturer" });
  providerClient.auth.signOut.mockResolvedValue({
    error: new Error("Network unavailable"),
  });

  const view = await renderRoute("/lecturer", providerClient, {
    singletonClient,
  });
  expect(await screen.findByRole("heading", { name: "Your teaching day" })).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "Open user menu" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Sign out" }));

  await waitFor(() =>
    expect(providerClient.auth.signOut).toHaveBeenCalledTimes(1),
  );
  expect(singletonClient.auth.signOut).not.toHaveBeenCalled();
  await waitFor(() =>
    expect(view.router.state.location.pathname).toBe("/loginLecturer"),
  );
});
