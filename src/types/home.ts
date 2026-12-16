import { Lesson } from "./aurion";

export type PreparedLesson = {
    courseTitle: string;
    time: string;
    location: string;
    type: string;
    teacher: string;
    /** Free text from a personal event or Aurion exam instructions/room breakdown. */
    notes?: string;
    details: Lesson;
};

export type HomeUpcomingDay = {
    /** The calendar day the events fall on. */
    day: Date;
    /** "Demain" / "Après-demain" for the next two days, weekday name otherwise. */
    title: string;
    lessons: PreparedLesson[];
};

export type HomeUpcoming = {
    current: PreparedLesson | null;
    today: PreparedLesson[];
    /**
     * The next day with events once today is done — tomorrow or any later
     * weekday. Null when the stored planning holds no event after today.
     */
    nextDay: HomeUpcomingDay | null;
    /** Every day after today that holds events, chronological. */
    upcomingDays: HomeUpcomingDay[];
};
