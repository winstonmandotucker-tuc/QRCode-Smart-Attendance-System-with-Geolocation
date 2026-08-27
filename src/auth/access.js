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

export function resolveAccessDestination(access) {
  if (access === null) {
    return "/loginLecturer";
  }

  if (!ACCESS_ROLES.includes(access?.role)) {
    return "/account/denied";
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
