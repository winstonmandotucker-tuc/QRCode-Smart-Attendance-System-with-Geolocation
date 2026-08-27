import { useState } from "react";
import Input from "../component/Input";
import MapModal from "../component/MapModal";
import QRCodeModal from "../component/QRCodeModal";
import scheduleImg from "../../public/scheduleImg.jpg";
import logo from "../../public/trackAS.png";
import { supabase } from "../utils/supabaseClient";
import toast from "react-hot-toast";
import { Link } from "react-router-dom";
import { friendlyError, normalizeText } from "../utils/validation";

const ClassSchedule = () => {
  const [formData, setFormData] = useState({
    courseTitle: "",
    courseCode: "",
    lectureVenue: "",
    time: "",
    date: "",
    note: "",
  });

  const [selectedLocationCordinate, setSelectedLocationCordinate] =
    useState(null);
  const [qrData, setQrData] = useState("");
  const [isMapModalOpen, setIsMapModalOpen] = useState(false);
  const [isQRModalOpen, setIsQRModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleInputChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleLocationChange = (locationName, coordinate) => {
    setFormData({ ...formData, lectureVenue: locationName });
    setSelectedLocationCordinate(coordinate);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedLocationCordinate) {
      toast.error("Select the class location before continuing.");
      return;
    }
    const { courseTitle, courseCode, lectureVenue, time, date, note } =
      formData;
    const startsAt = new Date(`${date}T${time}`);
    if (Number.isNaN(startsAt.getTime())) {
      toast.error("Enter a valid class date and time.");
      return;
    }
    const endsAt = new Date(startsAt.getTime() + 2 * 60 * 60 * 1000);
    setIsSubmitting(true);
    const { data, error } = await supabase.rpc("create_class_session", {
      p_course_title: normalizeText(courseTitle),
      p_course_code: normalizeText(courseCode).toUpperCase(),
      p_location_name: normalizeText(lectureVenue),
      p_latitude: selectedLocationCordinate.lat,
      p_longitude: selectedLocationCordinate.lng,
      p_starts_at: startsAt.toISOString(),
      p_ends_at: endsAt.toISOString(),
      p_note: normalizeText(note),
      p_radius_m: 50,
    });
    setIsSubmitting(false);

    if (error || !data?.[0]) {
      toast.error(friendlyError(error, "Unable to create the class. Review the details and try again."));
    } else {
      toast.success("Class schedule created successfully");
      const attendanceUrl = new URL("/attendance", window.location.origin);
      attendanceUrl.searchParams.set("session", data[0].course_id);
      attendanceUrl.searchParams.set("token", data[0].token);
      setQrData(attendanceUrl.toString());
      setIsQRModalOpen(true);
    }
  };

  return (
    <>
      <div className="flex flex-col  md:flex-row max-h-[100vh]  bg-gray-100 ">
        <div className="w-full md:w-1/2 p-4 md:p-4 flex flex-col justify-center relative">
          <div>
            <Link to="/classDetails">
              <button className="btn btn-sm rounded-full bg-blue-500 border-none text-white">
                Back
              </button>
            </Link>
          </div>

          <div className="w-full max-w-2xl h-[90vh] overflow-y-auto">
            <div className="items-center flex self-center justify-center">
              <img src={logo} alt="logo" />
            </div>

            <p className="text-sm text-neutral-600 text-center mb-1">
              Schedule a class using the form below
            </p>
            <form onSubmit={handleSubmit} className="py-0">
              <Input
                label="Course Title"
                name="courseTitle"
                type="text"
                onChange={handleInputChange}
                value={formData.courseTitle}
                required={true}
              />
              <Input
                label="Course Code"
                name="courseCode"
                type="text"
                onChange={handleInputChange}
                value={formData.courseCode}
                required={true}
              />

              <div className="relative">
                <Input
                  label="Lecture Venue"
                  name="lectureVenue"
                  type="text"
                  placeholder="kindly select location"
                  value={formData.lectureVenue}
                  readOnly
                  required={true}
                />
                <button
                  type="button"
                  onClick={() => setIsMapModalOpen(true)}
                  className="btn absolute right-0 top-9 px-3 bg-green-500 text-white rounded-r-md hover:bg-green-600 transition-colors"
                >
                  Select Location
                </button>
              </div>
              <Input
                name="time"
                type="time"
                label="Time"
                onChange={handleInputChange}
                value={formData.time}
                required={true}
              />
              <Input
                name="date"
                type="date"
                label="Date"
                onChange={handleInputChange}
                value={formData.date}
                required={true}
              />
              <Input
                label="Note"
                name="note"
                type="text"
                onChange={handleInputChange}
                value={formData.note}
              />
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full btn bg-blue-500 text-white hover:bg-blue-600 transition-colors mt-4"
              >
                {isSubmitting ? "Creating secure session…" : "Generate QR Code"}
              </button>
            </form>
          </div>
        </div>

        <div className="hidden md:flex w-1/2 h-screen items-center justify-center overflow-hidden">
          <img
            src={scheduleImg}
            alt="Student"
            className="object-cover w-full h-full max-w-none"
          />
        </div>

        {isMapModalOpen && (
          <MapModal
            onClose={() => setIsMapModalOpen(false)}
            onSelectLocation={handleLocationChange}
          />
        )}

        {isQRModalOpen && (
          <QRCodeModal
            qrData={qrData}
            onClose={() => setIsQRModalOpen(false)}
          />
        )}
      </div>
    </>
  );
};

export default ClassSchedule;
