export const normalizeText = (value) => value.trim().replace(/\s+/g, " ");

export const normalizeEmail = (value) => normalizeText(value).toLowerCase();

export const normalizePhone = (value) =>
  normalizeText(value).replace(/[\s().-]/g, "");

export const validateLecturerRegistration = ({
  fullName,
  email,
  phoneNumber,
  password,
  confirmPassword,
}) => {
  const errors = {};
  const normalizedName = normalizeText(fullName ?? "");
  const normalizedEmail = normalizeEmail(email ?? "");
  const normalizedPhone = normalizePhone(phoneNumber ?? "");

  if (normalizedName.length < 2 || normalizedName.length > 120) {
    errors.fullName = "Enter your full name (2 to 120 characters).";
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    errors.email = "Enter a valid school email address.";
  }

  if (!/^\+?[0-9]{7,24}$/.test(normalizedPhone)) {
    errors.phoneNumber = "Enter a valid phone number.";
  }

  if (typeof password !== "string" || password.length < 12) {
    errors.password = "Use a password with at least 12 characters.";
  }

  if (password !== confirmPassword) {
    errors.confirmPassword = "Passwords do not match.";
  }

  return errors;
};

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
