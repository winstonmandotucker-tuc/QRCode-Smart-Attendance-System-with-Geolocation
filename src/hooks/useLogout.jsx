import toast from "react-hot-toast";
import { useAccess } from "../auth/useAccess";

const useLogout = () => {
  const { signOut } = useAccess();

  const logout = async () => {
    const { error } = await signOut();

    if (error) {
      toast.error("Signed out on this device. Network confirmation is unavailable.");
      return;
    }

    toast.success("Logged out successfully");
  };

  return logout;
};

export default useLogout;
