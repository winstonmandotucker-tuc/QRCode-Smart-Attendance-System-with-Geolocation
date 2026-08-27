import { CloseCircle } from "iconsax-react";
import { saveAs } from "file-saver";

/* eslint-disable react/prop-types */
const AttendanceListModal = ({ isOpen, selectedClass, onClose }) => {
  if (!isOpen || !selectedClass) return null;

  // Function to convert the attendees list to CSV
  const exportToCSV = () => {
    if (!selectedClass.attendees || selectedClass.attendees.length === 0)
      return;

    const csvRows = [
      ["Name", "Matric No", "Attended At"], // CSV headers
      ...selectedClass.attendees.map((attendee) => [
        attendee.student_name,
        attendee.matric_no,
        new Date(attendee.recorded_at).toLocaleString([], {
          year: "numeric",
          month: "long",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        }),
      ]),
    ];

    const safeCell = (value) => {
      let text = String(value ?? "");
      if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
      return `"${text.replaceAll('"', '""')}"`;
    };
    const csvContent = csvRows.map((row) => row.map(safeCell).join(",")).join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    saveAs(blob, `attendance_list_${new Date().toISOString()}.csv`);
  };

  return (
    <div className="fixed inset-0 bg-gray-900 bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg p-6 w-full max-w-lg relative h-[80vh] overflow-hidden">
        <h2 className="text-xl font-bold underline mb-4 text-black">
          Attendance List
        </h2>
        <button
          onClick={onClose}
          className="absolute top-2 right-2 hover:text-red-500 text-black"
        >
          <CloseCircle variant="Bold" />
        </button>

        {/* Export buttons */}
        <div className="absolute top-10 right-3 flex space-x-2">
          <button
            onClick={exportToCSV}
            className="btn btn-xs font-bold text-white bg-blue-500 border-none"
          >
            Export CSV
          </button>
        </div>

        {/* List container */}
        <div className="overflow-y-auto max-h-[60vh] pr-2 scrollbar-hidden">
          {selectedClass.attendees && selectedClass.attendees.length > 0 ? (
            selectedClass.attendees.map((attendee, index) => {
              const formattedTimestamp = new Date(
                attendee.recorded_at
              ).toLocaleString([], {
                year: "numeric",
                month: "long",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              });

              return (
                <div
                  key={index}
                  className="mb-4 border-b pb-2 flex items-start"
                >
                  <span className="text-black text-sm font-semibold mr-2">
                    {index + 1}.
                  </span>
                  <div>
                    <p className="text-black uppercase text-sm font-semibold">
                      Name: {attendee.student_name}
                    </p>
                    <p className="text-black uppercase text-sm font-semibold">
                      Matric No: {attendee.matric_no}
                    </p>
                    <p className="text-gray-800 text-sm">
                      Attended At: {formattedTimestamp}
                    </p>
                  </div>
                </div>
              );
            })
          ) : (
            <p>No attendees found for this class.</p>
          )}
        </div>
      </div>
    </div>
  );
};

export default AttendanceListModal;
