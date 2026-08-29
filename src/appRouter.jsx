import { createBrowserRouter, Navigate } from "react-router-dom";
import AccessRoute from "./component/AccessRoute";
import { DeniedAccessPage } from "./component/AccessState";
import Attendance from "./page/Attendance";
import AdminDashboard from "./page/AdminDashboard";
import AdminPeople from "./page/AdminPeople";
import ClassSchedule from "./page/ClassSchedule";
import LandingPage from "./page/LandingPage";
import LoginLecturer from "./page/LoginLecturer";
import PendingApproval from "./page/PendingApproval";
import PreviousClass from "./page/PreviousClass";
import LecturerDashboard from "./page/LecturerDashboard";
import RegisterLecturer from "./page/RegisterLecturer";
import LoginStudent from "./page/LoginStudent";
import RegisterStudent from "./page/RegisterStudent";
import StudentActivate from "./page/StudentActivate";
import StudentHome from "./page/StudentHome";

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
    path: "/student/register",
    element: <RegisterStudent />,
  },
  {
    path: "/student/login",
    element: <LoginStudent />,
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
        <AdminDashboard />
      </AccessRoute>
    ),
  },
  {
    path: "/admin/people",
    element: (
      <AccessRoute roles={["admin"]}>
        <AdminPeople />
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
        <StudentHome />
      </AccessRoute>
    ),
  },
  {
    path: "/student/activate",
    element: <StudentActivate />,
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
