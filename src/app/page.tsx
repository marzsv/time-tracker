import { redirect } from "next/navigation";
import { formatCalendarDate, todayCalendarDate } from "@/lib/calendar";

/** The application always opens on the day you are most likely to be logging. */
export default function HomePage() {
  redirect(`/day/${formatCalendarDate(todayCalendarDate())}`);
}
