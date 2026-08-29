import { Navigate, useLocation } from "react-router-dom";
import { resolveAccessDestination } from "../auth/access";
import { useAccess } from "../auth/useAccess";
import AccessState, {
  AccessErrorState,
  LoadingAccessState,
} from "../component/AccessState";

export default function PendingApproval() {
  const { access, state, refresh, signOut } = useAccess();
  const location = useLocation();

  if (location.state?.registrationSubmitted === true) {
    return (
      <AccessState
        title="Registration submitted"
        message="Confirm your email if your school requires it. Your lecturer account also needs administrator review before you can use teaching tools."
      />
    );
  }

  if (state === "loading") {
    return <LoadingAccessState />;
  }

  if (state === "error") {
    return <AccessErrorState onRetry={refresh} onSignOut={signOut} />;
  }

  if (state === "anonymous") {
    return <Navigate to="/loginLecturer" replace />;
  }

  if (
    state === "ready" &&
    access?.role === "lecturer" &&
    access?.status === "pending"
  ) {
    return (
      <AccessState
        title="Registration under review"
        message="Your lecturer account is waiting for administrator approval. Check again after your school reviews it."
        onRetry={refresh}
        retryLabel="Check again"
        onSignOut={signOut}
      />
    );
  }

  if (state === "ready" && access?.status === "active") {
    return <Navigate to={resolveAccessDestination(access)} replace />;
  }

  return <Navigate to="/account/denied" replace />;
}
