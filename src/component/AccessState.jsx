import { Navigate } from "react-router-dom";
import { resolveAccessDestination } from "../auth/access";
import { useAccess } from "../auth/useAccess";
import Spinner from "./Spinner";

/* eslint-disable react/prop-types */

export default function AccessState({
  title,
  message,
  busy = false,
  error = false,
  onRetry,
  retryLabel = "Try again",
  onSignOut,
}) {
  return (
    <main
      className="min-h-screen grid place-items-center bg-slate-50 px-6"
      aria-busy={busy ? "true" : undefined}
    >
      <section
        className="w-full max-w-lg rounded-2xl bg-white p-8 text-center shadow-sm"
        role={error ? "alert" : undefined}
      >
        {busy && <Spinner />}
        <h1 className="mt-4 text-2xl font-bold text-slate-900">{title}</h1>
        <p className="mt-3 text-slate-600">{message}</p>
        {(onRetry || onSignOut) && (
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {onRetry && (
              <button
                className="btn bg-[#000D46] text-white"
                type="button"
                onClick={onRetry}
              >
                {retryLabel}
              </button>
            )}
            {onSignOut && (
              <button
                className="btn bg-transparent text-slate-900"
                type="button"
                onClick={onSignOut}
              >
                Sign out
              </button>
            )}
          </div>
        )}
      </section>
    </main>
  );
}

export function LoadingAccessState() {
  return (
    <AccessState
      busy
      title="Checking account access"
      message="Please wait while we verify your account."
    />
  );
}

export function AccessErrorState({ onRetry, onSignOut }) {
  return (
    <AccessState
      error
      title="We could not verify your access"
      message="Check your connection and try again."
      onRetry={onRetry}
      onSignOut={onSignOut}
    />
  );
}

export function MfaRequiredState({ onSignOut }) {
  return (
    <AccessState
      title="Multi-factor authentication required"
      message="Administrator actions require multi-factor authentication. Complete your school’s MFA enrollment and challenge, then sign in again."
      onSignOut={onSignOut}
    />
  );
}

function DeniedState({ suspended = false, onRetry, onSignOut }) {
  return (
    <AccessState
      title="Account access unavailable"
      message={
        suspended
          ? "Your account is suspended. Contact your school administrator for support."
          : "This account cannot open a protected workspace. Contact your school administrator for support."
      }
      onRetry={onRetry}
      retryLabel="Check again"
      onSignOut={onSignOut}
    />
  );
}

export function DeniedAccessPage() {
  const { access, state, refresh, signOut } = useAccess();

  if (state === "loading") {
    return <LoadingAccessState />;
  }

  if (state === "error") {
    return <AccessErrorState onRetry={refresh} onSignOut={signOut} />;
  }

  if (state === "anonymous") {
    return <Navigate to="/loginLecturer" replace />;
  }

  if (state === "ready" && access?.status === "active") {
    const destination = resolveAccessDestination(access);
    if (destination !== "/account/denied") {
      return <Navigate to={destination} replace />;
    }
  }

  if (
    state === "ready" &&
    access?.role === "lecturer" &&
    access?.status === "pending"
  ) {
    return <Navigate to="/account/pending" replace />;
  }

  return (
    <DeniedState
      suspended={access?.status === "suspended"}
      onRetry={refresh}
      onSignOut={signOut}
    />
  );
}
