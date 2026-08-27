import { normalizeText, validateMatricNumber, validateStudentName } from "./validation.js";

export const validateAttendanceIdentity = ({ name = "", matricNumber = "" }) => {
  const values = {
    name: normalizeText(name),
    matricNumber: normalizeText(matricNumber).toUpperCase(),
  };
  const errors = {};
  if (!validateStudentName(values.name)) {
    errors.name = "Enter your full name using 2–120 characters.";
  }
  if (!validateMatricNumber(values.matricNumber)) {
    errors.matricNumber = "Use 3–32 letters, numbers, /, _ or -.";
  }
  return { values, errors, isValid: Object.keys(errors).length === 0 };
};

export const getFreshPosition = (geolocation, secureContext, hostname) =>
  new Promise((resolve, reject) => {
    if (!secureContext && hostname !== "localhost" && hostname !== "127.0.0.1") {
      reject(new Error("Location requires a secure HTTPS connection."));
      return;
    }
    if (!geolocation?.getCurrentPosition) {
      reject(new Error("Geolocation is not available on this device."));
      return;
    }
    geolocation.getCurrentPosition(
      ({ coords }) => resolve({
        latitude: Number(coords.latitude),
        longitude: Number(coords.longitude),
        accuracy: Number(coords.accuracy),
      }),
      reject,
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  });

export const mapAttendanceError = (error) => {
  if (error?.code === 1) return { kind: "permission", message: "Location permission is required to mark attendance." };
  if (error?.code === 2 || error?.code === 3) return { kind: "location", message: "A reliable location could not be obtained. Move near a window and try again." };
  if (error?.message?.includes("already been recorded")) return { kind: "duplicate", message: "Attendance was already recorded for this matriculation number." };
  if (error?.message?.includes("window is closed") || error?.message?.includes("invalid or closed")) return { kind: "closed", message: "This attendance session is closed or has expired." };
  if (error?.message?.includes("accuracy is insufficient")) return { kind: "accuracy", message: "Your location accuracy is too low. Move near a window and try again." };
  if (error?.message?.includes("outside the attendance area")) return { kind: "range", message: "Your device appears to be outside the allowed attendance area." };
  if (error?.message?.includes("secure HTTPS") || error?.message?.includes("not available")) return { kind: "location", message: error.message };
  return { kind: "unknown", message: "Attendance could not be recorded. Please try again." };
};
