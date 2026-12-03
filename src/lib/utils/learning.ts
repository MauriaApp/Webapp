import { getFromStorage, saveToStorage } from "./storage";

export const LEARNING_WARNING_STORAGE_KEY = "mauria-learning-warning-accepted";

// Off by default: opening the Microsoft session from Mauria is not an official
// feature, so the warning has to be accepted once before the A2F flow, and is
// shown again on every visit until it is.
export const readLearningWarningAccepted = (): boolean => {
    if (typeof window === "undefined") {
        return false;
    }

    return getFromStorage(LEARNING_WARNING_STORAGE_KEY) === "true";
};

export const acceptLearningWarning = () => {
    if (typeof window === "undefined") {
        return;
    }

    saveToStorage(LEARNING_WARNING_STORAGE_KEY, "true");
};
