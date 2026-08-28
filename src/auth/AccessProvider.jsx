import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../utils/supabaseClient";
import { ACCESS_ROLES, ACCESS_STATUSES } from "./access";
import { AccessContext } from "./useAccess";

/* eslint-disable react/prop-types */

const INITIAL_ACCESS = {
  user: null,
  access: null,
  assurance: "aal1",
  state: "loading",
  error: null,
};

async function loadAssurance(client) {
  try {
    const result = await client.auth.mfa?.getAuthenticatorAssuranceLevel?.();
    return result?.data?.currentLevel === "aal2" ? "aal2" : "aal1";
  } catch {
    return "aal1";
  }
}

function validAccessRow(data, userId) {
  if (!Array.isArray(data) || data.length !== 1) {
    return null;
  }

  const access = data[0];
  if (
    access === null ||
    typeof access !== "object" ||
    Object.getPrototypeOf(access) !== Object.prototype ||
    access.user_id !== userId ||
    typeof access.display_name !== "string" ||
    access.display_name.length < 2 ||
    access.display_name.length > 120 ||
    !ACCESS_ROLES.includes(access.role) ||
    !ACCESS_STATUSES.includes(access.status)
  ) {
    return null;
  }

  return access;
}

export default function AccessProvider({ children, client = supabase }) {
  const [snapshot, setSnapshot] = useState(INITIAL_ACCESS);
  const mountedRef = useRef(false);
  const requestIdRef = useRef(0);
  const signingOutRef = useRef(false);

  const loadAccess = useCallback(
    async ({ clear = true } = {}) => {
      const requestId = ++requestIdRef.current;

      if (clear && mountedRef.current) {
        setSnapshot((current) => ({
          user: current.user,
          access: null,
          state: "loading",
          error: null,
        }));
      }

      let userResult;
      try {
        userResult = await client.auth.getUser();
      } catch (error) {
        userResult = { data: { user: null }, error };
      }

      if (!mountedRef.current || requestId !== requestIdRef.current) {
        return null;
      }

      if (userResult.error) {
        setSnapshot({
          user: null,
          access: null,
          assurance: "aal1",
          state: "error",
          error: userResult.error,
        });
        return null;
      }

      const user = userResult.data?.user ?? null;
      if (!user) {
        setSnapshot({
          user: null,
          access: null,
          assurance: "aal1",
          state: "anonymous",
          error: null,
        });
        return null;
      }

      const assurance = await loadAssurance(client);
      let accessResult;
      try {
        accessResult = await client.rpc("get_my_access");
      } catch (error) {
        accessResult = { data: null, error };
      }

      if (!mountedRef.current || requestId !== requestIdRef.current) {
        return null;
      }

      if (accessResult.error) {
        setSnapshot({
          user,
          access: null,
          assurance,
          state: "error",
          error: accessResult.error,
        });
        return null;
      }

      const access = validAccessRow(accessResult.data, user.id);
      setSnapshot({
        user,
        access,
        assurance,
        state: access ? "ready" : "denied",
        error: null,
      });
      return access;
    },
    [client],
  );

  const refresh = useCallback(() => loadAccess(), [loadAccess]);

  const signOut = useCallback(async () => {
    signingOutRef.current = true;
    ++requestIdRef.current;
    setSnapshot({
      user: null,
      access: null,
      assurance: "aal1",
      state: "anonymous",
      error: null,
    });

    let result;
    try {
      result = await client.auth.signOut();
    } catch (error) {
      result = { error };
    } finally {
      ++requestIdRef.current;
      signingOutRef.current = false;
      if (mountedRef.current) {
        setSnapshot({
          user: null,
          access: null,
          assurance: "aal1",
          state: "anonymous",
          error: null,
        });
      }
    }

    return result;
  }, [client]);

  useEffect(() => {
    mountedRef.current = true;
    void loadAccess({ clear: false });

    const { data } = client.auth.onAuthStateChange(() => {
      if (!mountedRef.current || signingOutRef.current) {
        return;
      }

      ++requestIdRef.current;
      setSnapshot({
        user: null,
        access: null,
        assurance: "aal1",
        state: "loading",
        error: null,
      });

      queueMicrotask(() => {
        if (mountedRef.current && !signingOutRef.current) {
          void loadAccess({ clear: false });
        }
      });
    });

    return () => {
      mountedRef.current = false;
      data?.subscription?.unsubscribe();
    };
  }, [client, loadAccess]);

  const value = useMemo(
    () => ({ ...snapshot, refresh, signOut }),
    [refresh, signOut, snapshot],
  );

  return (
    <AccessContext.Provider value={value}>{children}</AccessContext.Provider>
  );
}
