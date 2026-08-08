import { redirect } from "next/navigation";
import { formatCalendarDate } from "@/lib/calendar";

/** The application always opens on the day you are most likely to be logging. */
export default function HomePage() {
  redirect(`/day/${formatCalendarDate(new Date())}`);
}
