import { FormEvent, useEffect, useMemo, useState } from "react";
import { isSameDay, startOfDay } from "date-fns";
import { BookOpen, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { Button } from "./ui/button";
import {
    Drawer,
    DrawerContent,
    DrawerFooter,
    DrawerHeader,
    DrawerTitle,
} from "./ui/drawer";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Textarea } from "./ui/textarea";
import { ChipButton, DayChips } from "./date-time-fields";
import { saveTaskToLocalStorage } from "@/lib/utils/agenda";
import { findNextLessonOfCurrentCourse } from "@/lib/utils/home";
import { usePlanning } from "@/lib/hooks/use-planning";
import { useColles } from "@/lib/hooks/use-colles";
import { TaskData } from "@/types/data";

// French elision: "Prochain cours d'Informatique" rather than
// "de Informatique" when the course starts with a vowel.
const startsWithVowel = (course: string) =>
    /^[aeiouyàâéèêëîïôûùœ]/i.test(course.trim());

export function DrawerTask({
    open,
    onOpenChange,
    task,
    onSaved,
    onDelete,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** The task being edited; a new one is created when absent. */
    task?: TaskData | null;
    onSaved: () => void;
    /** Offered on an edited task only. */
    onDelete?: (task: TaskData) => void;
}) {
    const { t } = useTranslation();
    const isEdit = Boolean(task);

    const [title, setTitle] = useState("");
    const [notes, setNotes] = useState("");
    const [day, setDay] = useState(() => startOfDay(new Date()));

    const planning = usePlanning();
    const colles = useColles();
    // A task noted in (or right after) class is usually due for the next
    // class of that course: offered as a one-tap due date. Looked up as the
    // drawer opens, so it doesn't shift under the user's finger.
    const nextLesson = useMemo(
        () =>
            open
                ? findNextLessonOfCurrentCourse([...planning, ...colles])
                : null,
        [open, planning, colles]
    );

    // Reset the form each time the drawer opens, from the edited task or today.
    useEffect(() => {
        if (!open) return;
        setTitle(task?.task ?? "");
        setNotes(task?.notes ?? "");
        setDay(startOfDay(task ? new Date(task.date) : new Date()));
    }, [open, task]);

    const canSubmit = title.trim() !== "";

    const handleSubmit = (e: FormEvent) => {
        e.preventDefault();
        if (!canSubmit) return;

        saveTaskToLocalStorage({
            task: {
                id: task?.id ?? crypto.randomUUID(),
                task: title.trim(),
                date: startOfDay(day),
                notes: notes.trim() || undefined,
                // Editing the wording of a ticked task must not reopen it.
                doneAt: task?.doneAt,
            },
        });
        toast.success(
            t(isEdit ? "agendaPage.taskUpdated" : "agendaPage.taskAdded"),
            { duration: 3000 }
        );
        onSaved();
        onOpenChange(false);
    };

    return (
        <Drawer open={open} onOpenChange={onOpenChange}>
            <DrawerContent
                className="mx-auto w-full max-w-[960px] bg-card max-h-[85dvh]"
                aria-describedby={undefined}
            >
                <DrawerHeader className="shrink-0 px-6 pt-6 pb-3 text-left">
                    <DrawerTitle className="text-xl font-semibold">
                        {t(
                            isEdit
                                ? "agendaPage.editTaskTitle"
                                : "agendaPage.addTask"
                        )}
                    </DrawerTitle>
                </DrawerHeader>

                <form
                    id="task-form"
                    onSubmit={handleSubmit}
                    className="flex-1 min-h-0 space-y-4 overflow-y-auto overscroll-contain touch-pan-y px-6 pb-6"
                >
                    <div className="space-y-2">
                        <Label htmlFor="task-title">
                            {t("agendaPage.taskTitle")}
                        </Label>
                        <Input
                            id="task-title"
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                            placeholder={t("agendaPage.taskTitlePlaceholder")}
                            maxLength={120}
                            enterKeyHint="done"
                        />
                    </div>

                    <div className="space-y-2">
                        <Label>{t("agendaPage.dueDate")}</Label>
                        <DayChips
                            day={day}
                            onChange={setDay}
                            extra={
                                nextLesson && (
                                    <ChipButton
                                        className="h-auto max-w-full py-1.5 text-left whitespace-normal"
                                        active={isSameDay(
                                            day,
                                            nextLesson.start
                                        )}
                                        onClick={() =>
                                            setDay(startOfDay(nextLesson.start))
                                        }
                                    >
                                        <BookOpen className="h-4 w-4 shrink-0" />
                                        {t(
                                            startsWithVowel(
                                                nextLesson.course
                                            )
                                                ? "agendaPage.nextLessonElided"
                                                : "agendaPage.nextLesson",
                                            { course: nextLesson.course }
                                        )}
                                    </ChipButton>
                                )
                            }
                        />
                    </div>

                    <div className="space-y-2">
                        <Label htmlFor="task-notes">
                            {t("agendaPage.notes")}
                        </Label>
                        <Textarea
                            id="task-notes"
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            placeholder={t("agendaPage.optional")}
                            rows={2}
                            maxLength={500}
                        />
                    </div>

                </form>

                <DrawerFooter className="shrink-0 flex-row gap-3 border-t border-border px-6 pt-4 pb-4">
                    {task && onDelete && (
                        <Button
                            type="button"
                            variant="outline"
                            className="text-destructive hover:text-destructive"
                            onClick={() => onDelete(task)}
                        >
                            <Trash2 className="h-4 w-4" />
                            {t("agendaPage.delete")}
                        </Button>
                    )}
                    <Button
                        type="submit"
                        form="task-form"
                        className="flex-1"
                        disabled={!canSubmit}
                    >
                        {t(
                            isEdit
                                ? "agendaPage.save"
                                : "agendaPage.createTaskBtn"
                        )}
                    </Button>
                </DrawerFooter>
            </DrawerContent>
        </Drawer>
    );
}
