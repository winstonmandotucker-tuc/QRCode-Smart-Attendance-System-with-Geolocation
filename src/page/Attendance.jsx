import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import AttendanceForm from "../component/AttendanceForm";
import AttendanceReceipt from "../component/AttendanceReceipt";
import AttendanceSessionCard from "../component/AttendanceSessionCard";
import LocationVerification from "../component/LocationVerification";
import Spinner from "../component/Spinner";
import { getFreshPosition, mapAttendanceError, validateAttendanceIdentity } from "../utils/attendance";
import { supabase } from "../utils/supabaseClient";
import logo from "/trackAS.png";

const Attendance = () => {
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  const sessionId = params.get("session");
  const token = params.get("token");
  const [status, setStatus] = useState("loading");
  const [session, setSession] = useState(null);
  const [receipt, setReceipt] = useState(null);
  const [values, setValues] = useState({ name: "", matricNumber: "" });
  const [errors, setErrors] = useState({});
  const [errorMessage, setErrorMessage] = useState("");
  const successHeadingRef = useRef(null);

  useEffect(() => {
    let active = true;
    const loadSession = async () => {
      if (!sessionId || !token) {
        setErrorMessage("This QR code is incomplete. Ask the lecturer for a new code.");
        setStatus("invalid");
        return;
      }
      const { data, error } = await supabase.rpc("get_attendance_session", {
        p_course_id: sessionId,
        p_token: token,
      });
      if (!active) return;
      if (error || !data?.[0]) {
        setErrorMessage("This attendance session is invalid, closed, or expired.");
        setStatus("invalid");
      } else {
        setSession(data[0]);
        setStatus("ready");
      }
    };
    loadSession();
    return () => { active = false; };
  }, [sessionId, token]);

  useEffect(() => {
    if (status === "success") successHeadingRef.current?.focus();
  }, [status]);

  const handleChange = ({ target }) => {
    setValues((current) => ({ ...current, [target.name]: target.value }));
    setErrors((current) => ({ ...current, [target.name]: undefined }));
    setErrorMessage("");
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (status === "verifying") return;
    const validated = validateAttendanceIdentity(values);
    setValues(validated.values);
    setErrors(validated.errors);
    if (!validated.isValid) return;

    setErrorMessage("");
    setStatus("verifying");
    try {
      const position = await getFreshPosition(
        navigator.geolocation,
        window.isSecureContext,
        window.location.hostname
      );
      const { data, error } = await supabase.rpc("mark_attendance", {
        p_course_id: sessionId,
        p_token: token,
        p_matric_no: validated.values.matricNumber,
        p_student_name: validated.values.name,
        p_latitude: position.latitude,
        p_longitude: position.longitude,
        p_accuracy_m: position.accuracy,
      });
      if (error || !data?.[0]) throw error || new Error("Missing receipt");
      setReceipt(data[0]);
      setStatus("success");
    } catch (error) {
      setErrorMessage(mapAttendanceError(error).message);
      setStatus("ready");
    }
  };

  return (
    <main className="attendance-page">
      <section className="attendance-shell" aria-labelledby="attendance-title">
        <header className="attendance-brand">
          <img src={logo} alt="" />
          <span>TrackAS</span>
          <small>Secure session</small>
        </header>
        <div className="attendance-content">
          <p className="attendance-eyebrow">Student check-in</p>
          <h1 id="attendance-title">Mark attendance</h1>
          {status === "loading" && <div className="attendance-loading" role="status"><Spinner /><span>Validating QR code…</span></div>}
          {status === "invalid" && <div className="attendance-alert" role="alert">{errorMessage}</div>}
          {(status === "ready" || status === "verifying") && session && (
            <>
              <AttendanceSessionCard session={session} />
              {status === "verifying" ? <LocationVerification /> : (
                <AttendanceForm
                  values={values}
                  errors={errors}
                  isSubmitting={false}
                  onChange={handleChange}
                  onSubmit={handleSubmit}
                  errorMessage={errorMessage}
                />
              )}
            </>
          )}
          {status === "success" && receipt && (
            <AttendanceReceipt receipt={receipt} student={values} headingRef={successHeadingRef} />
          )}
        </div>
      </section>
    </main>
  );
};

export default Attendance;
