import { useEffect, useState } from "react";
import { SCHOOL_TIME_ZONE, schoolDateKey } from "../../shared/schoolTime";

export function useSchoolToday() {
  const [today, setToday] = useState(() => schoolDateKey());
  useEffect(() => {
    const refresh = () => setToday(schoolDateKey());
    const timer = window.setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  return today;
}

export function dueGroup(day: string | null, today: string) {
  if (!day) return "No deadline";
  if (day < today) return "Past due";
  if (day === today) return "Due today";
  return "Upcoming";
}

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const examFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: SCHOOL_TIME_ZONE,
  timeZoneName: "short",
});

export function displayDeadline(value: string, timed = false) {
  const date = new Date(timed ? value : value.slice(0, 10));
  if (Number.isNaN(date.getTime())) return value;
  return (timed ? examFormat : dateFormat).format(date);
}
