import { createBrowserRouter, RouterProvider } from "react-router-dom";
import RegisterLecturer from "./page/RegisterLecturer";
import LoginLecturer from "./page/LoginLecturer";
import ClassSchedule from "./page/ClassSchedule";
import LandingPage from "./page/LandingPage";
import Attendance from "./page/Attendance";
import SuccessPage from "./page/SuccessPage";
import ClassDetails from "./page/ClassDetails";
import PreviousClass from "./page/PreviousClass";
import AccessProvider from "./auth/AccessProvider";
import AccessRoute from "./component/AccessRoute";
import AccessState, { DeniedAccessPage } from "./component/AccessState";
import PendingApproval from "./page/PendingApproval";

/* eslint-disable react/prop-types */

function ReservedWorkspace({ title }) {
  return (
    <AccessState
      title={title}
      message="This protected workspace is reserved for the next delivery step."
    />
  );
}

const router = createBrowserRouter([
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
        <ClassDetails />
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
    element: <SuccessPage />,
  },
  {
    path: "/admin",
    element: (
      <AccessRoute roles={["admin"]}>
        <ReservedWorkspace title="Administrator workspace" />
      </AccessRoute>
    ),
  },
  {
    path: "/admin/people",
    element: (
      <AccessRoute roles={["admin"]}>
        <ReservedWorkspace title="People and access" />
      </AccessRoute>
    ),
  },
  {
    path: "/lecturer",
    element: (
      <AccessRoute roles={["lecturer"]}>
        <ClassDetails />
      </AccessRoute>
    ),
  },
  {
    path: "/student",
    element: (
      <AccessRoute roles={["student"]}>
        <ReservedWorkspace title="Student workspace" />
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
]);

function App() {
  return (
    <AccessProvider>
      <RouterProvider router={router} />
    </AccessProvider>
  );
}

export default App;
