import { useEffect, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { supabase } from "../utils/supabaseClient";
import Spinner from "./Spinner";

/* eslint-disable react/prop-types */

const ProtectedRoute = ({ children }) => {
  const [session, setSession] = useState(undefined);
  const location = useLocation();

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => setSession(nextSession));
    return () => data.subscription.unsubscribe();
  }, []);

  if (session === undefined) return <main className="min-h-screen grid place-items-center" aria-busy="true"><Spinner /></main>;
  if (!session) return <Navigate to="/loginLecturer" replace state={{ from: location.pathname }} />;
  return children;
};

export default ProtectedRoute;
