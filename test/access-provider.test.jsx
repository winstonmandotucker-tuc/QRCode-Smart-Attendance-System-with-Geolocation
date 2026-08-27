import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("../src/utils/supabaseClient", () => ({
  supabase: {},
}));

import AccessProvider from "../src/auth/AccessProvider";
import { useAccess } from "../src/auth/useAccess";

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

const activeAccess = {
  user_id: user.id,
  display_name: "Aminata Kamara",
  role: "admin",
  status: "active",
};

function createClient({
  getUser = vi.fn().mockResolvedValue({ data: { user }, error: null }),
  rpc = vi.fn().mockResolvedValue({ data: [activeAccess], error: null }),
  signOut = vi.fn().mockResolvedValue({ error: null }),
} = {}) {
  let authCallback;
  const unsubscribe = vi.fn();
  const getSession = vi.fn();

  return {
    client: {
      auth: {
        getUser,
        getSession,
        onAuthStateChange: vi.fn((callback) => {
          authCallback = callback;
          return { data: { subscription: { unsubscribe } } };
        }),
        signOut,
      },
      rpc,
    },
    getAuthCallback: () => authCallback,
    getSession,
    getUser,
    rpc,
    signOut,
    unsubscribe,
  };
}

function AccessProbe() {
  const { user: currentUser, access, state, error, refresh, signOut } =
    useAccess();

  return (
    <div>
      <p data-testid="state">{state}</p>
      <p data-testid="user">{currentUser?.id ?? "none"}</p>
      <p data-testid="access">{access?.role ?? "none"}</p>
      <p data-testid="error">{error?.message ?? "none"}</p>
      <button type="button" onClick={refresh}>
        Refresh
      </button>
      <button type="button" onClick={signOut}>
        Sign out
      </button>
    </div>
  );
}

function renderProvider(client) {
  return render(
    <AccessProvider client={client}>
      <AccessProbe />
    </AccessProvider>,
  );
}

describe("AccessProvider", () => {
  it("loads the authenticated user and authoritative access row", async () => {
    const fake = createClient();

    renderProvider(fake.client);

    expect(screen.getByTestId("state").textContent).toBe("loading");
    await waitFor(() =>
      expect(screen.getByTestId("state").textContent).toBe("ready"),
    );
    expect(screen.getByTestId("user").textContent).toBe(user.id);
    expect(screen.getByTestId("access").textContent).toBe("admin");
    expect(fake.getUser).toHaveBeenCalledTimes(1);
    expect(fake.getSession).not.toHaveBeenCalled();
    expect(fake.rpc).toHaveBeenCalledWith("get_my_access");
  });

  it("settles anonymous without requesting an access row", async () => {
    const fake = createClient({
      getUser: vi
        .fn()
        .mockResolvedValue({ data: { user: null }, error: null }),
    });

    renderProvider(fake.client);

    await waitFor(() =>
      expect(screen.getByTestId("state").textContent).toBe("anonymous"),
    );
    expect(screen.getByTestId("user").textContent).toBe("none");
    expect(screen.getByTestId("access").textContent).toBe("none");
    expect(fake.rpc).not.toHaveBeenCalled();
  });

  it("denies an authenticated user with no authoritative access row", async () => {
    const fake = createClient({
      rpc: vi.fn().mockResolvedValue({ data: [], error: null }),
    });

    renderProvider(fake.client);

    await waitFor(() =>
      expect(screen.getByTestId("state").textContent).toBe("denied"),
    );
    expect(screen.getByTestId("user").textContent).toBe(user.id);
    expect(screen.getByTestId("access").textContent).toBe("none");
    expect(screen.getByTestId("error").textContent).toBe("none");
  });

  it("exposes an RPC failure without discarding the authenticated user", async () => {
    const rpcError = new Error("Unable to load access");
    const fake = createClient({
      rpc: vi.fn().mockResolvedValue({ data: null, error: rpcError }),
    });

    renderProvider(fake.client);

    await waitFor(() =>
      expect(screen.getByTestId("state").textContent).toBe("error"),
    );
    expect(screen.getByTestId("user").textContent).toBe(user.id);
    expect(screen.getByTestId("access").textContent).toBe("none");
    expect(screen.getByTestId("error").textContent).toBe(rpcError.message);
  });

  it("clears stale access immediately and reloads after an auth change", async () => {
    let resolveNextUser;
    const nextUser = new Promise((resolve) => {
      resolveNextUser = resolve;
    });
    const getUser = vi
      .fn()
      .mockResolvedValueOnce({ data: { user }, error: null })
      .mockImplementationOnce(() => nextUser);
    const fake = createClient({ getUser });

    renderProvider(fake.client);
    await waitFor(() =>
      expect(screen.getByTestId("state").textContent).toBe("ready"),
    );

    act(() => {
      fake.getAuthCallback()("TOKEN_REFRESHED", { user });
    });

    expect(screen.getByTestId("state").textContent).toBe("loading");
    expect(screen.getByTestId("access").textContent).toBe("none");

    await act(async () => {
      resolveNextUser({ data: { user }, error: null });
      await nextUser;
    });

    await waitFor(() =>
      expect(screen.getByTestId("state").textContent).toBe("ready"),
    );
    expect(fake.getUser).toHaveBeenCalledTimes(2);
    expect(fake.rpc).toHaveBeenCalledTimes(2);
  });

  it("reloads authoritative access when refresh is requested", async () => {
    const refreshedAccess = {
      ...activeAccess,
      display_name: "Aminata Kamara-Cole",
      role: "lecturer",
    };
    const fake = createClient({
      rpc: vi
        .fn()
        .mockResolvedValueOnce({ data: [activeAccess], error: null })
        .mockResolvedValueOnce({ data: [refreshedAccess], error: null }),
    });

    renderProvider(fake.client);
    await waitFor(() =>
      expect(screen.getByTestId("state").textContent).toBe("ready"),
    );
    expect(screen.getByTestId("access").textContent).toBe("admin");

    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));

    await waitFor(() =>
      expect(screen.getByTestId("access").textContent).toBe("lecturer"),
    );
    expect(fake.getUser).toHaveBeenCalledTimes(2);
    expect(fake.rpc).toHaveBeenCalledTimes(2);
  });

  it("clears local access even when network sign-out fails", async () => {
    const fake = createClient({
      signOut: vi.fn().mockResolvedValue({
        error: new Error("Network unavailable"),
      }),
    });

    renderProvider(fake.client);
    await waitFor(() =>
      expect(screen.getByTestId("state").textContent).toBe("ready"),
    );

    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));

    await waitFor(() =>
      expect(screen.getByTestId("state").textContent).toBe("anonymous"),
    );
    expect(screen.getByTestId("user").textContent).toBe("none");
    expect(screen.getByTestId("access").textContent).toBe("none");
    expect(fake.signOut).toHaveBeenCalledTimes(1);
  });

  it("unsubscribes from auth events when unmounted", () => {
    const fake = createClient();
    const view = renderProvider(fake.client);

    view.unmount();

    expect(fake.unsubscribe).toHaveBeenCalledTimes(1);
  });
});

describe("useAccess", () => {
  it("throws a clear error outside AccessProvider", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    function OutsideProvider() {
      useAccess();
      return null;
    }

    try {
      expect(() => render(<OutsideProvider />)).toThrow(
        "useAccess must be used within an AccessProvider",
      );
    } finally {
      consoleError.mockRestore();
    }
  });
});
