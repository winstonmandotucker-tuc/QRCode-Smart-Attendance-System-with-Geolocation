import { useState, useEffect } from "react";
import { supabase } from "../utils/supabaseClient";
import toast from "react-hot-toast";

const useUserDetails = () => {
  const [userDetails, setUserDetails] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    const fetchUserDetails = async () => {
      try {
        const {
          data: { session },
          error: sessionError,
        } = await supabase.auth.getSession();

        if (sessionError) {
          throw sessionError;
        }

        if (session && session.user) {
          const { data: userData, error: userError } = await supabase
            .from("lecturers")
            .select("lecturer_id, full_name, phone_number")
            .eq("lecturer_id", session.user.id)
            .single();

          if (userError) {
            if (userError.code === "PGRST116") {
              setError("User details not found.");
            } else {
              throw userError;
            }
          } else if (userData) {
            setUserDetails(userData);
          }
        } else {
          setError("User is not logged in.");
        }
      } catch (error) {
        const message = error.message?.includes("Failed to fetch")
          ? "Please check your internet connection."
          : "Unable to load your profile.";
        toast.error(message);
        setError(message);
      }
    };

    fetchUserDetails();
  }, []);

  return { userDetails, userDetailsError: error };
};

export default useUserDetails;
