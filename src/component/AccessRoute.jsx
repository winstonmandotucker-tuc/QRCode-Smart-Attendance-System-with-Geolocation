import { Navigate, useLocation } from "react-router-dom";
import { canAccess, resolveAccessDestination } from "../auth/access";
import { useAccess } from "../auth/useAccess";
import {
  AccessErrorState,
  LoadingAccessState,
} from "./AccessState";

/* eslint-disable react/prop-types */

export default function AccessRoute({ children, roles }) {
  const { access, state, refresh } = useAccess();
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
        to="/loginLecturer"
        replace
        state={{ from: location.pathname }}
      />
    );
  }

  if (state !== "ready" || access === null) {
    return <Navigate to="/account/denied" replace />;
  }

  if (canAccess({ access, roles })) {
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
