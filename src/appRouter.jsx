import { createBrowserRouter, Navigate } from "react-router-dom";
import AccessRoute from "./component/AccessRoute";
import AccessState, { DeniedAccessPage } from "./component/AccessState";
import Attendance from "./page/Attendance";
import ClassSchedule from "./page/ClassSchedule";
import LandingPage from "./page/LandingPage";
import LoginLecturer from "./page/LoginLecturer";
import PendingApproval from "./page/PendingApproval";
import PreviousClass from "./page/PreviousClass";
import LecturerDashboard from "./page/LecturerDashboard";
import RegisterLecturer from "./page/RegisterLecturer";

export const appRoutes = [
  {
    path: "/",
    element: <LandingPage />,
    index: true,
  },
  {
    path: "/registerLecturer",
    element: <RegisterLecturer />,
  },
  {
    path: "/classDetails",
    element: (
      <AccessRoute roles={["lecturer"]}>
        <Navigate to="/lecturer" replace />
      </AccessRoute>
    ),
  },
  {
    path: "/attendance",
    element: <Attendance />,
  },
  {
    path: "/loginLecturer",
    element: <LoginLecturer />,
  },
  {
    path: "/classSchedule",
    element: (
      <AccessRoute roles={["lecturer"]}>
        <ClassSchedule />
      </AccessRoute>
    ),
  },
  {
    path: "/previousClass",
    element: (
      <AccessRoute roles={["lecturer"]}>
        <PreviousClass />
      </AccessRoute>
    ),
  },
  {
    path: "/success",
    element: <Attendance />,
  },
  {
    path: "/admin",
    element: (
      <AccessRoute roles={["admin"]}>
        <AccessState
          title="Administrator workspace"
          message="This protected workspace is reserved for the next delivery step."
        />
      </AccessRoute>
    ),
  },
  {
    path: "/admin/people",
    element: (
      <AccessRoute roles={["admin"]}>
        <AccessState
          title="People and access"
          message="This protected workspace is reserved for the next delivery step."
        />
      </AccessRoute>
    ),
  },
  {
    path: "/lecturer",
    element: (
      <AccessRoute roles={["lecturer"]}>
        <LecturerDashboard />
      </AccessRoute>
    ),
  },
  {
    path: "/student",
    element: (
      <AccessRoute roles={["student"]}>
        <AccessState
          title="Student workspace"
          message="This protected workspace is reserved for the next delivery step."
        />
      </AccessRoute>
    ),
  },
  {
    path: "/account/pending",
    element: <PendingApproval />,
  },
  {
    path: "/account/denied",
    element: <DeniedAccessPage />,
  },
];

export function createAppRouter(
  routerFactory = createBrowserRouter,
  options,
) {
  return routerFactory(appRoutes, options);
}
