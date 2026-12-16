import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { format, isToday, isTomorrow, startOfDay } from "date-fns";
import { Check, ClipboardListIcon, Plus, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { DrawerTask } from "@/components/drawer-task";
import { Button } from "@/components/ui/button";
import {
    getTasksFromLocalStorage,
    removeTaskFromLocalStorage,
    saveTaskToLocalStorage,
    setTaskDone,
} from "@/lib/utils/agenda";
import { cn } from "@/lib/utils/cn";
import { getDateLocale } from "@/lib/utils/translations";
import { fadeIn, staggerGroup } from "@/lib/motion";
import { TaskData } from "@/types/data";

type TaskGroup = {
    key: string;
    label: string;
    overdue: boolean;
    /** Tick + overdue: parked at the very bottom instead of the overdue group. */
    archived?: boolean;
    tasks: TaskData[];
};

export function AgendaPage() {
    const { t, i18n } = useTranslation();
    const locale = getDateLocale(i18n.language);
    const [tasks, setTasks] = useState<TaskData[]>(getTasksFromLocalStorage);
    const [formOpen, setFormOpen] = useState(false);
    const [editedTask, setEditedTask] = useState<TaskData | null>(null);
    // Ticks every minute so the groups roll over at midnight while it's open.
    const [now, setNow] = useState(() => new Date());

    useEffect(() => {
        const interval = window.setInterval(() => setNow(new Date()), 60_000);
        return () => window.clearInterval(interval);
    }, []);

    const refreshTasks = useCallback(() => {
        setTasks(getTasksFromLocalStorage());
    }, []);

    const openForm = (task: TaskData | null) => {
        setEditedTask(task);
        setFormOpen(true);
    };

    // Completing and deleting both drop the task, with a way back.
    const removeTask = (task: TaskData, messageKey: string) => {
        removeTaskFromLocalStorage({ taskId: task.id });
        refreshTasks();
        toast.success(t(messageKey), {
            duration: 5000,
            action: {
                label: t("agendaPage.undo"),
                onClick: () => {
                    saveTaskToLocalStorage({ task });
                    refreshTasks();
                },
            },
        });
    };

    const groups = useMemo<TaskGroup[]>(() => {
        const result: TaskGroup[] = [];
        // Tasks are due on a day, not at an hour: one due today only becomes
        // overdue tomorrow.
        const today = startOfDay(now);
        const overdue = tasks.filter(
            (task) => task.date < today && !task.doneAt
        );
        if (overdue.length > 0) {
            result.push({
                key: "overdue",
                label: t("agendaPage.overdue"),
                overdue: true,
                tasks: overdue,
            });
        }
        tasks
            .filter((task) => task.date >= today)
            .forEach((task) => {
                const day = startOfDay(task.date);
                const key = day.toISOString();
                const last = result[result.length - 1];
                if (last?.key === key) {
                    last.tasks.push(task);
                    return;
                }
                const label = isToday(day)
                    ? t("dateTimeFields.today")
                    : isTomorrow(day)
                      ? t("dateTimeFields.tomorrow")
                      : format(day, "EEEE d MMMM", { locale });
                result.push({ key, label, overdue: false, tasks: [task] });
            });
        // Ticked tasks stay in their day, but below the ones still to do.
        for (const group of result) {
            group.tasks.sort((a, b) => Number(!!a.doneAt) - Number(!!b.doneAt));
        }
        // Tick + overdue = archived: gathered at the very bottom, out of the
        // way, instead of cluttering the overdue group.
        const archived = tasks.filter(
            (task) => task.date < today && !!task.doneAt
        );
        if (archived.length > 0) {
            result.push({
                key: "archived",
                label: t("agendaPage.archived"),
                overdue: false,
                archived: true,
                tasks: archived,
            });
        }
        return result;
    }, [tasks, now, t, locale]);

    // The group header already names the day, so only the groups that mix
    // several days (overdue, archived) need a date per task.
    const formatDue = (task: TaskData, showDue: boolean) =>
        showDue ? format(task.date, "EEE d MMM", { locale }) : undefined;

    return (
        <motion.div
            className="pb-6"
            variants={staggerGroup}
            initial="hidden"
            animate="show"
        >
            <div className="mt-4 mb-6 flex items-center justify-between gap-2">
                <motion.h2
                    className="text-3xl font-bold text-mauria-purple dark:text-white"
                    variants={fadeIn}
                >
                    {t("agendaPage.title")}
                </motion.h2>
                <Button
                    size="sm"
                    className="w-9 px-0"
                    onClick={() => openForm(null)}
                    aria-label={t("agendaPage.addTask")}
                >
                    <Plus className="h-5 w-5" />
                </Button>
            </div>

            {tasks.length > 0 ? (
                <motion.div variants={fadeIn} className="space-y-6">
                    <AnimatePresence initial={false}>
                        {groups.map((group) => (
                            <motion.section
                                key={group.key}
                                layout
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                className="space-y-2"
                            >
                                <h3
                                    className={cn(
                                        "text-sm font-semibold first-letter:uppercase",
                                        group.overdue
                                            ? "text-destructive"
                                            : "text-muted-foreground"
                                    )}
                                >
                                    {group.label}
                                </h3>
                                {/* PC: up to three cards per row. On phone the
                                    wrapper carries the same space-y-2 the
                                    section used to give the cards, so the
                                    spacing is unchanged (a display:contents
                                    trick would break space-y's child
                                    selector). */}
                                <div className="space-y-2 lg:grid lg:grid-cols-3 lg:space-y-0 lg:gap-2">
                                    <AnimatePresence initial={false}>
                                        {group.tasks.map((task) => (
                                            <TaskCard
                                                key={task.id}
                                                task={task}
                                                due={formatDue(
                                                    task,
                                                    group.overdue ||
                                                        !!group.archived
                                                )}
                                                dueMuted={!!group.archived}
                                                onOpen={() => openForm(task)}
                                                onToggleDone={() => {
                                                    setTaskDone({
                                                        task,
                                                        done: !task.doneAt,
                                                    });
                                                    refreshTasks();
                                                }}
                                                onDelete={() =>
                                                    removeTask(
                                                        task,
                                                        "agendaPage.taskDeleted"
                                                    )
                                                }
                                            />
                                        ))}
                                    </AnimatePresence>
                                </div>
                            </motion.section>
                        ))}
                    </AnimatePresence>
                </motion.div>
            ) : (
                <motion.div variants={fadeIn} className="py-12 text-center">
                    <div className="mx-auto max-w-md rounded-xl bg-mauria-card p-8 shadow-md">
                        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-muted-foreground/10">
                            <ClipboardListIcon className="h-8 w-8 text-muted-foreground" />
                        </div>
                        <h3 className="mb-2 text-lg font-semibold">
                            {t("agendaPage.noTasks")}
                        </h3>
                        <p className="mb-4 text-muted-foreground">
                            {t("agendaPage.noTaskPlaceholder")}
                        </p>
                        <Button onClick={() => openForm(null)}>
                            <Plus className="h-4 w-4" />
                            {t("agendaPage.addTask")}
                        </Button>
                    </div>
                </motion.div>
            )}

            <DrawerTask
                open={formOpen}
                onOpenChange={setFormOpen}
                task={editedTask}
                onSaved={refreshTasks}
                onDelete={(task) => {
                    setFormOpen(false);
                    removeTask(task, "agendaPage.taskDeleted");
                }}
            />
        </motion.div>
    );
}

function TaskCard({
    task,
    due,
    dueMuted,
    onOpen,
    onToggleDone,
    onDelete,
}: {
    task: TaskData;
    /** Only tasks in a day-mixing group (overdue, archived) get one. */
    due?: string;
    /** Archived tasks are done: their due date reads muted, not destructive. */
    dueMuted?: boolean;
    onOpen: () => void;
    onToggleDone: () => void;
    onDelete: () => void;
}) {
    const { t } = useTranslation();
    const isDone = !!task.doneAt;

    return (
        <motion.div
            layout
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, x: 40 }}
            transition={{ duration: 0.2 }}
            onClick={onOpen}
            className="flex cursor-pointer items-center gap-3 rounded-xl border border-mauria-border bg-mauria-card p-4 shadow-md transition-colors hover:border-accent"
        >
            <button
                type="button"
                className={cn(
                    "group/check flex size-8 shrink-0 items-center justify-center rounded-full border-2 transition-colors",
                    isDone
                        ? "border-mauria-green bg-mauria-green"
                        : "border-muted-foreground/40 hover:border-mauria-green hover:bg-mauria-green/10"
                )}
                onClick={(event) => {
                    event.stopPropagation();
                    onToggleDone();
                }}
                title={
                    isDone
                        ? t("agendaPage.markTaskUndone")
                        : t("agendaPage.markTaskDone")
                }
                aria-label={
                    isDone
                        ? t("agendaPage.markTaskUndone")
                        : t("agendaPage.markTaskDone")
                }
            >
                <Check
                    className={cn(
                        "size-4 transition-colors",
                        isDone
                            ? "text-white"
                            : "text-muted-foreground/40 group-hover/check:text-mauria-green"
                    )}
                />
            </button>
            <div className="min-w-0 flex-1 space-y-1">
                <p
                    className={cn(
                        "break-words font-semibold leading-tight",
                        isDone && "text-muted-foreground line-through"
                    )}
                >
                    {task.task}
                </p>
                {due && (
                    <p
                        className={cn(
                            "flex items-center gap-1 text-sm",
                            dueMuted
                                ? "text-muted-foreground"
                                : "text-destructive"
                        )}
                    >
                        {due}
                    </p>
                )}
                {task.notes && (
                    <p className="line-clamp-2 whitespace-pre-line text-sm text-muted-foreground">
                        {task.notes}
                    </p>
                )}
            </div>
            {isDone && (
                <button
                    type="button"
                    className="flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                    onClick={(event) => {
                        event.stopPropagation();
                        onDelete();
                    }}
                    title={t("agendaPage.delete")}
                    aria-label={t("agendaPage.delete")}
                >
                    <Trash2 className="size-4" />
                </button>
            )}
        </motion.div>
    );
}
