export const normalizeText = (value) => value.trim().replace(/\s+/g, " ");

export const validateMatricNumber = (value) =>
  /^[A-Z0-9][A-Z0-9/_-]{2,31}$/.test(normalizeText(value).toUpperCase());

export const validateStudentName = (value) => {
  const normalized = normalizeText(value);
  return normalized.length >= 2 && normalized.length <= 120;
};

export const friendlyError = (error, fallback = "Something went wrong. Please try again.") => {
  if (!error) return fallback;
  if (error.message === "Failed to fetch" || error.message?.includes("NetworkError")) {
    return "Unable to reach the service. Check your connection and try again.";
  }
  const safeMessages = [
    "invalid or closed attendance session",
    "attendance window is closed",
    "location accuracy is insufficient",
    "device is outside the attendance area",
    "attendance has already been recorded for this student",
    "Invalid login credentials",
    "Email not confirmed",
  ];
  return safeMessages.find((message) => error.message?.includes(message)) || fallback;
};
