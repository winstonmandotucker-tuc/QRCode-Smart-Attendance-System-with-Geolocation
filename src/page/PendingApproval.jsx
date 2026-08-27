import { Navigate } from "react-router-dom";
import { resolveAccessDestination } from "../auth/access";
import { useAccess } from "../auth/useAccess";
import AccessState, {
  AccessErrorState,
  LoadingAccessState,
} from "../component/AccessState";

export default function PendingApproval() {
  const { access, state, refresh } = useAccess();

  if (state === "loading") {
    return <LoadingAccessState />;
  }

  if (state === "error") {
    return <AccessErrorState onRetry={refresh} />;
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
        message="Your lecturer account is waiting for administrator approval. You can sign in after your school approves it."
      />
    );
  }

  if (state === "ready" && access?.status === "active") {
    return <Navigate to={resolveAccessDestination(access)} replace />;
  }

  return <Navigate to="/account/denied" replace />;
}
