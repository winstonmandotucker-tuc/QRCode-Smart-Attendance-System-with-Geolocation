export const ACCESS_ROLES = Object.freeze(["admin", "lecturer", "student"]);
export const ACCESS_STATUSES = Object.freeze([
  "pending",
  "active",
  "suspended",
  "rejected",
]);

const ROLE_DESTINATIONS = Object.freeze({
  admin: "/admin",
  lecturer: "/lecturer",
  student: "/student",
});

const ROLE_RETURN_PATHS = Object.freeze({
  admin: Object.freeze(["/admin", "/admin/people"]),
  lecturer: Object.freeze([
    "/lecturer",
    "/classDetails",
    "/classSchedule",
    "/previousClass",
  ]),
  student: Object.freeze(["/student"]),
});

export function resolveAccessDestination(access) {
  if (access === null) {
    return "/loginLecturer";
  }

  if (!ACCESS_ROLES.includes(access?.role)) {
    return "/account/denied";
  }

  if (access?.status === "pending" && access?.role === "student") {
    return "/student/activate";
  }

  if (access?.status === "pending") {
    return "/account/pending";
  }

  if (access?.status !== "active") {
    return "/account/denied";
  }

  return ROLE_DESTINATIONS[access.role];
}

export function canAccess({ access, roles }) {
  return (
    access?.status === "active" &&
    ACCESS_ROLES.includes(access.role) &&
    Array.isArray(roles) &&
    roles.includes(access.role)
  );
}

function isAllowedPathForRole(pathname, role) {
  return ROLE_RETURN_PATHS[role]?.includes(pathname);
}

export function resolvePostLoginDestination(access, returnIntent) {
  const fallback = resolveAccessDestination(access);

  if (access?.status !== "active" || !ACCESS_ROLES.includes(access?.role)) {
    return fallback;
  }

  if (
    typeof returnIntent !== "string" ||
    !returnIntent.startsWith("/") ||
    returnIntent.startsWith("//") ||
    returnIntent.includes("\\") ||
    !isAllowedPathForRole(returnIntent.split(/[?#]/, 1)[0], access.role)
  ) {
    return fallback;
  }

  return returnIntent;
}
