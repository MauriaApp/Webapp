export type LearningCourse = {
    id: number;
    name: string;
    shortname: string;
    url: string;
    /** False for the other section's courses, listed by the same category. */
    inCatalogue?: boolean;
};

/** One category of the Junia Learning catalogue. */
export type LearningCategory = {
    id: number;
    name: string;
    /** Absent when the API could not work out the student's own catalogue. */
    inCatalogue?: boolean;
};

/** One catalogue level: its sub-categories and its courses. */
export type LearningCategoryPage = {
    /** null at the root of the catalogue. */
    id: number | null;
    categories: LearningCategory[];
    courses: LearningCourse[];
};

export type LearningCourseItem = {
    id: number;
    name: string;
    type: string;
    url: string;
};

export type LearningCourseSection = {
    name: string;
    items: LearningCourseItem[];
};

export type LearningCourseContents = {
    id: number;
    sections: LearningCourseSection[];
};

export type LearningFolderFile = {
    name: string;
    url: string;
};

export type LearningLoginStatus = {
    state: "pending" | "approved" | "failed";
    code: string | null;
    error: string | null;
};
