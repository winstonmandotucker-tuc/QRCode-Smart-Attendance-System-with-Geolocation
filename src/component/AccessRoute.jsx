import { Navigate, useLocation } from "react-router-dom";
import { canAccess, resolveAccessDestination } from "../auth/access";
import { useAccess } from "../auth/useAccess";
import {
  AccessErrorState,
  LoadingAccessState,
  MfaRequiredState,
} from "./AccessState";

/* eslint-disable react/prop-types */

export default function AccessRoute({ children, roles }) {
  const { access, assurance, state, refresh, signOut } = useAccess();
  const location = useLocation();

  if (state === "loading") {
    return <LoadingAccessState />;
  }

  if (state === "error") {
    return <AccessErrorState onRetry={refresh} />;
  }

  if (state === "anonymous") {
    return (
      <Navigate
        to={roles?.includes("student") ? "/student/login" : "/loginLecturer"}
        replace
        state={{ from: location.pathname }}
      />
    );
  }

  if (state !== "ready" || access === null) {
    return <Navigate to="/account/denied" replace />;
  }

  if (canAccess({ access, roles })) {
    if (access.role === "admin" && assurance !== "aal2") {
      return <MfaRequiredState onSignOut={signOut} />;
    }
    return children;
  }

  const destination = resolveAccessDestination(access);
  return (
    <Navigate
      to={destination === location.pathname ? "/account/denied" : destination}
      replace
    />
  );
}
