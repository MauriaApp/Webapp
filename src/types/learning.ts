export type LearningCourse = {
    id: number;
    name: string;
    shortname: string;
    url: string;
};

/** One category of the Junia Learning catalogue. */
export type LearningCategory = {
    id: number;
    name: string;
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
    /** Empty for a label: it is text, not a page. */
    url: string;
    /** Text of a label ("label" type), one line per paragraph and "•" bullets. */
    text?: string;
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
