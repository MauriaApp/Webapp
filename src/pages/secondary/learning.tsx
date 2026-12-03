"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import {
    AlertTriangle,
    ArrowLeft,
    BookOpen,
    ChevronRight,
    Download,
    ExternalLink,
    EyeOff,
    FileText,
    Folder,
    FolderTree,
    KeyRound,
    Loader2,
    ShieldCheck,
} from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { PullToRefresh } from "@/components/pull-to-refresh";
import { DocumentViewer } from "@/components/document-viewer";
import {
    downloadLearningFile,
    downloadName,
    fetchLearningCategory,
    fetchLearningCourse,
    fetchLearningFile,
    fetchLearningFolder,
    pollLearningLoginStatus,
    startLearningLogin,
    LEARNING_LOGIN_REQUIRED,
    LearningFile,
} from "@/lib/api/learning";
import {
    LearningCategory,
    LearningCategoryPage,
    LearningCourse,
    LearningCourseItem,
    LearningCourseSection,
    LearningFolderFile,
} from "@/types/learning";
import { useTranslation } from "react-i18next";
import { motion } from "framer-motion";
import { fadeIn, staggerGroup } from "@/lib/motion";
import { cn } from "@/lib/utils/cn";
import {
    acceptLearningWarning,
    readLearningWarningAccepted,
} from "@/lib/utils/learning";
import { toast } from "sonner";

/**
 * Junia Learning browser: catalogue categories → sub-categories → courses
 * (the "folders") → sections, folders and files. A click on a file opens it
 * in the in-app viewer; the Microsoft A2F sign-in runs inline when the API
 * has no cached Moodle session.
 */
type View =
    | { kind: "categories"; categoryId: number | null; name: string }
    | { kind: "course"; course: LearningCourse }
    | { kind: "folder"; name: string; url: string; inCatalogue?: boolean }
    | { kind: "file"; name: string; url: string; inCatalogue?: boolean };

type A2fPhase = "idle" | "starting" | "pending" | "failed";

type A2fState = {
    phase: A2fPhase;
    code: string | null;
    attemptId: string | null;
    error: string | null;
};

const IDLE_A2F: A2fState = {
    phase: "idle",
    code: null,
    attemptId: null,
    error: null,
};

/**
 * Payload version, part of every query key: bumping it retires the entries
 * the persister kept in localStorage from an older build — they can lack a
 * field added since (e.g. `inCatalogue`), and TanStack would serve them for
 * their whole staleTime.
 */
const LEARNING_PAYLOAD_VERSION = "v2";

/** The login-required sentinel, thrown by the page's queries. */
class LoginRequiredError extends Error {
    constructor() {
        super(LEARNING_LOGIN_REQUIRED);
        this.name = "LoginRequiredError";
    }
}

function isLoginRequired(result: {
    success?: boolean;
    error?: string;
} | null): boolean {
    return result?.success === false && result.error === LEARNING_LOGIN_REQUIRED;
}

/**
 * The `learningLoginRequired` sentinel is not a transient failure: with the
 * default retry (3 attempts, 1+2+4 s of backoff) the A2F card showed up
 * seven seconds after the loader for nothing.
 */
function learningRetry(failureCount: number, error: Error): boolean {
    return !(error instanceof LoginRequiredError) && failureCount < 2;
}

export function LearningPage() {
    const { t } = useTranslation();
    const queryClient = useQueryClient();
    const navigate = useNavigate();
    // The Microsoft sign-in is not an official feature: nothing is fetched —
    // and the A2F flow cannot start — until the student accepted the warning.
    const [warningAccepted, setWarningAccepted] = useState<boolean>(
        readLearningWarningAccepted
    );
    // Navigation stack: categories → sub-category → course → folder → file.
    const [stack, setStack] = useState<View[]>([
        { kind: "categories", categoryId: null, name: "" },
    ]);
    const view = stack[stack.length - 1]!;
    const parent = stack.length > 1 ? stack[stack.length - 2]! : null;
    // Off by default: the other sections' entries stay out of the way until
    // the student asks for them.
    const [showHidden, setShowHidden] = useState(false);
    // Set by pull-to-refresh: the next category call asks the API to recompute
    // the enrolment catalogue instead of reusing its cached copy.
    const forceCatalogue = useRef(false);
    const [a2f, setA2f] = useState<A2fState>(IDLE_A2F);
    // The file route answers `learningLoginRequired` on its own, outside the
    // category/course queries: it raises the A2F card too.
    const [fileLoginRequired, setFileLoginRequired] = useState(false);
    const [fileRetry, setFileRetry] = useState(0);

    const pushView = (next: View) => setStack((s) => [...s, next]);
    const popView = () =>
        setStack((s) => (s.length > 1 ? s.slice(0, -1) : s));

    const handleAcceptWarning = useCallback(() => {
        acceptLearningWarning();
        setWarningAccepted(true);
    }, []);

    // The decline button is a plain "back": the page is reached from the
    // sidebar, so the previous screen is the one the student came from. On a
    // first entry (deep link, fresh PWA launch) there is nothing to go back
    // to, and the warning card would be a dead end.
    const handleDeclineWarning = useCallback(() => {
        if (window.history.length > 1) {
            navigate(-1);
        } else {
            navigate("/");
        }
    }, [navigate]);

    const categoryQuery = useQuery<LearningCategoryPage, Error>({
        queryKey: [
            "learning",
            LEARNING_PAYLOAD_VERSION,
            "catalogue",
            view.kind === "categories" ? view.categoryId : null,
        ],
        queryFn: async (): Promise<LearningCategoryPage> => {
            if (view.kind !== "categories") {
                return { id: null, categories: [], courses: [] };
            }
            const refresh = forceCatalogue.current;
            forceCatalogue.current = false;
            const result = await fetchLearningCategory(
                view.categoryId ?? undefined,
                refresh
            );
            if (isLoginRequired(result)) throw new LoginRequiredError();
            if (!result?.success || !result.data) {
                throw new Error("Failed to fetch categories");
            }
            return result.data;
        },
        enabled: warningAccepted && view.kind === "categories",
        retry: learningRetry,
        staleTime: 1000 * 60 * 10,
        gcTime: 1000 * 60 * 60 * 24,
        refetchOnWindowFocus: false,
    });

    const courseQuery = useQuery<LearningCourseSection[], Error>({
        queryKey: [
            "learning",
            LEARNING_PAYLOAD_VERSION,
            "course",
            view.kind === "course" ? view.course.id : null,
        ],
        queryFn: async (): Promise<LearningCourseSection[]> => {
            if (view.kind !== "course") return [];
            const result = await fetchLearningCourse(view.course.id);
            if (isLoginRequired(result)) throw new LoginRequiredError();
            if (!result?.success || !result.data) {
                throw new Error("Failed to fetch course");
            }
            return result.data.sections;
        },
        enabled: warningAccepted && view.kind === "course",
        retry: learningRetry,
        staleTime: 1000 * 60 * 10,
        gcTime: 1000 * 60 * 60 * 24,
        refetchOnWindowFocus: false,
    });

    const folderQuery = useQuery<LearningFolderFile[], Error>({
        queryKey: [
            "learning",
            LEARNING_PAYLOAD_VERSION,
            "folder",
            view.kind === "folder" ? view.url : null,
        ],
        queryFn: async (): Promise<LearningFolderFile[]> => {
            if (view.kind !== "folder") return [];
            const result = await fetchLearningFolder(view.url);
            if (isLoginRequired(result)) throw new LoginRequiredError();
            if (!result?.success || !result.data) {
                throw new Error("Failed to fetch folder");
            }
            return result.data;
        },
        enabled: warningAccepted && view.kind === "folder",
        retry: learningRetry,
        staleTime: 1000 * 60 * 10,
        gcTime: 1000 * 60 * 60 * 24,
        refetchOnWindowFocus: false,
    });

    const activeQuery =
        view.kind === "categories"
            ? categoryQuery
            : view.kind === "course"
              ? courseQuery
              : view.kind === "folder"
                ? folderQuery
                : null;
    const loginRequired =
        activeQuery?.error instanceof LoginRequiredError || fileLoginRequired;

    // Entries of the current level that are not part of the student's
    // catalogue: they drive the toggle and its "everything hidden" hint.
    const hiddenCount =
        view.kind === "categories"
            ? (categoryQuery.data?.categories ?? []).filter(
                  (category) => category.inCatalogue === false
              ).length +
              (categoryQuery.data?.courses ?? []).filter(
                  (course) => course.inCatalogue === false
              ).length
            : 0;

    // A real refresh: `resetQueries` drops the cached payloads (the persisted
    // copy too) instead of only marking them stale, then refetches what is on
    // screen. During that fetch the view is pending with no data, so the level
    // empties out; `forceCatalogue` also tells the API to recompute the
    // enrolments. (`invalidateQueries` kept the old data, and `removeQueries`
    // left the mounted observer on its last result without refetching.)
    const refreshLearning = () => {
        forceCatalogue.current = true;
        setFileLoginRequired(false);
        setFileRetry((count) => count + 1);
        return queryClient.resetQueries({ queryKey: ["learning"] });
    };

    const startA2f = async () => {
        setA2f({ ...IDLE_A2F, phase: "starting" });
        const result = await startLearningLogin();
        if (!result?.success || !result.data) {
            setA2f({
                ...IDLE_A2F,
                phase: "failed",
                error: result?.error ?? null,
            });
            return;
        }
        if (result.data.state === "approved") {
            // Cached session or account without A2F: nothing to validate.
            setA2f(IDLE_A2F);
            refreshLearning();
            return;
        }
        setA2f({
            phase: "pending",
            code: result.data.code,
            attemptId: result.data.attemptId,
            error: null,
        });
    };

    // Poll the A2F approval while the push is pending.
    useEffect(() => {
        if (a2f.phase !== "pending" || !a2f.attemptId) return;
        let cancelled = false;
        const tick = async () => {
            const result = await pollLearningLoginStatus(a2f.attemptId!);
            if (cancelled) return;
            if (!result?.success || !result.data) return;
            if (result.data.state === "approved") {
                setA2f(IDLE_A2F);
                refreshLearning();
            } else if (result.data.state === "failed") {
                setA2f({
                    ...IDLE_A2F,
                    phase: "failed",
                    error: result.data.error,
                });
            }
        };
        const interval = setInterval(tick, 3000);
        void tick();
        return () => {
            cancelled = true;
            clearInterval(interval);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [a2f.phase, a2f.attemptId]);

    const handleOpenCategory = (category: LearningCategory) =>
        pushView({
            kind: "categories",
            categoryId: category.id,
            name: category.name,
        });

    const handleOpenCourse = (course: LearningCourse) =>
        pushView({ kind: "course", course });

    // Everything below a course belongs to it: the "hors catalogue" marker
    // travels down the stack with folders and files.
    const currentInCatalogue =
        view.kind === "course"
            ? view.course.inCatalogue
            : view.kind === "categories"
              ? true
              : view.inCatalogue;

    const handleOpenFolder = (item: LearningCourseItem) =>
        pushView({
            kind: "folder",
            name: item.name,
            url: item.url,
            inCatalogue: currentInCatalogue,
        });

    const handleOpenFile = (file: { name: string; url: string }) =>
        pushView({
            kind: "file",
            name: file.name,
            url: file.url,
            inCatalogue: currentInCatalogue,
        });

    const parentOutOfCatalogue =
        parent !== null &&
        parent.kind !== "categories" &&
        (parent.kind === "course"
            ? parent.course.inCatalogue === false
            : parent.inCatalogue === false);

    const handleFileLoginRequired = useCallback(
        () => setFileLoginRequired(true),
        []
    );

    // The row is shown on every level — categories, course, folder, file — so
    // the page never jumps; it is disabled when the level has nothing to hide
    // (a course's own folders and files are never "out of catalogue"). Never
    // above the A2F card, nor above the warning.
    const showHiddenRow =
        warningAccepted && !loginRequired && a2f.phase === "idle";

    const viewLabel = (target: View): string => {
        if (target.kind === "categories") {
            return target.name || t("learningPage.categories");
        }
        if (target.kind === "course") {
            return target.course.name;
        }
        return target.name;
    };

    return (
        <PullToRefresh
            onRefresh={refreshLearning}
            className="space-y-4 pt-4"
            isPullable={
                warningAccepted &&
                !activeQuery?.isFetching &&
                !loginRequired &&
                a2f.phase === "idle"
            }
            pullingText={t("common.pullToRefresh")}
            refreshingText={t("common.refreshing")}
        >
            <motion.div
                variants={staggerGroup}
                initial="hidden"
                animate="show"
                className="mx-auto max-w-4xl pb-4"
            >
                <motion.div variants={fadeIn} className="pb-4">
                    <a
                        href="https://junia-learning.com"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between gap-4 px-1"
                    >
                        <Label className="text-left cursor-pointer">
                            {t("learningPage.siteLink")}
                        </Label>
                        <ExternalLink className="size-4 shrink-0 text-muted-foreground" />
                    </a>
                </motion.div>

                {showHiddenRow && (
                    <motion.div
                        variants={fadeIn}
                        className={cn(
                            "flex items-center justify-between gap-4 px-1 pb-4",
                            hiddenCount === 0 && "opacity-60"
                        )}
                    >
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                            <EyeOff className="h-5 w-5 shrink-0 text-muted-foreground" />
                            <div className="flex min-w-0 flex-col items-start">
                                <Label
                                    htmlFor="learning-outside"
                                    className={cn(
                                        "text-left",
                                        hiddenCount > 0
                                            ? "cursor-pointer"
                                            : "cursor-not-allowed"
                                    )}
                                >
                                    {t("learningPage.outOfCatalogue")} (
                                    {hiddenCount})
                                </Label>
                                <span className="text-xs text-muted-foreground">
                                    {hiddenCount === 0
                                        ? t("learningPage.hiddenNone")
                                        : showHidden
                                          ? t("learningPage.hiddenShown")
                                          : t("learningPage.hiddenHidden")}
                                </span>
                            </div>
                        </div>
                        <div className="flex shrink-0 justify-end">
                            <Switch
                                id="learning-outside"
                                checked={showHidden}
                                onCheckedChange={setShowHidden}
                                disabled={hiddenCount === 0}
                                aria-label={t("learningPage.outOfCatalogue")}
                            />
                        </div>
                    </motion.div>
                )}

                {parent && (
                    <motion.div variants={fadeIn} className="mb-4">
                        <Button
                            variant="ghost"
                            size="sm"
                            className="gap-2 px-0"
                            onClick={popView}
                        >
                            <ArrowLeft className="size-4" />
                            <span className="truncate max-w-[70vw]">
                                {viewLabel(parent)}
                            </span>
                            {parentOutOfCatalogue && <OutOfCatalogueBadge />}
                        </Button>
                    </motion.div>
                )}

                {!warningAccepted ? (
                    <WarningCard
                        onDecline={handleDeclineWarning}
                        onAccept={handleAcceptWarning}
                    />
                ) : a2f.phase !== "idle" ? (
                    <A2fCard a2f={a2f} onRetry={startA2f} />
                ) : loginRequired ? (
                    <LoginRequiredCard onConnect={startA2f} />
                ) : (
                    <>
                        {view.kind === "categories" && (
                            <CategoryContents
                                key={`cat-${view.categoryId ?? "root"}`}
                                page={categoryQuery.data ?? null}
                                isLoading={categoryQuery.isLoading}
                                isError={!!categoryQuery.error}
                                onOpenCategory={handleOpenCategory}
                                onOpenCourse={handleOpenCourse}
                                showHidden={showHidden}
                                hiddenCount={hiddenCount}
                            />
                        )}
                        {view.kind === "course" && (
                            <CourseContents
                                key={`course-${view.course.id}`}
                                name={view.course.name}
                                outOfCatalogue={
                                    view.course.inCatalogue === false
                                }
                                sections={courseQuery.data ?? []}
                                isLoading={
                                    courseQuery.isLoading ||
                                    courseQuery.isFetching
                                }
                                isError={!!courseQuery.error}
                                onOpenFolder={handleOpenFolder}
                                onOpenFile={handleOpenFile}
                            />
                        )}
                        {view.kind === "folder" && (
                            <FolderContents
                                key={`folder-${view.url}`}
                                files={folderQuery.data ?? []}
                                isLoading={
                                    folderQuery.isLoading ||
                                    folderQuery.isFetching
                                }
                                isError={!!folderQuery.error}
                                onOpenFile={handleOpenFile}
                            />
                        )}
                        {view.kind === "file" && (
                            <FileContents
                                key={`file-${view.url}-${fileRetry}`}
                                name={view.name}
                                url={view.url}
                                onLoginRequired={handleFileLoginRequired}
                            />
                        )}
                    </>
                )}
            </motion.div>
        </PullToRefresh>
    );
}

/**
 * Shown once, before the Microsoft sign-in: the feature is not official and
 * Microsoft does not allow it, so the student accepts the risk explicitly.
 * Only "continue" stores the flag; backing out leaves it unset and the card
 * comes back on the next visit.
 */
function WarningCard({
    onDecline,
    onAccept,
}: {
    onDecline: () => void;
    onAccept: () => void;
}) {
    const { t } = useTranslation();
    return (
        <motion.div variants={fadeIn}>
            <Card className="border-none bg-white shadow-md dark:bg-mauria-card">
                <CardContent className="p-6 space-y-4 text-center">
                    <div className="w-16 h-16 bg-muted-foreground/10 rounded-full flex items-center justify-center mx-auto mb-2">
                        <AlertTriangle className="w-8 h-8 text-muted-foreground" />
                    </div>
                    <h3 className="text-lg font-semibold">
                        {t("learningPage.warningTitle")}
                    </h3>
                    <p className="text-sm text-muted-foreground whitespace-pre-line">
                        {t("learningPage.warningDescription")}
                    </p>
                    <div className="flex flex-col gap-2 pt-2">
                        <Button onClick={onAccept}>
                            {t("learningPage.warningAccept")}
                        </Button>
                        <Button
                            variant="ghost"
                            className="gap-2"
                            onClick={onDecline}
                        >
                            <ArrowLeft className="size-4" />
                            {t("learningPage.warningDecline")}
                        </Button>
                    </div>
                </CardContent>
            </Card>
        </motion.div>
    );
}

function A2fCard({ a2f, onRetry }: { a2f: A2fState; onRetry: () => void }) {
    const { t } = useTranslation();
    return (
        <motion.div variants={fadeIn}>
            <Card className="border-none bg-white shadow-md dark:bg-mauria-card">
                <CardContent className="p-6 space-y-4 text-center">
                    <div className="w-16 h-16 bg-muted-foreground/10 rounded-full flex items-center justify-center mx-auto mb-2">
                        {a2f.phase === "failed" ? (
                            <KeyRound className="w-8 h-8 text-muted-foreground" />
                        ) : (
                            <ShieldCheck className="w-8 h-8 text-muted-foreground" />
                        )}
                    </div>
                    {a2f.phase === "starting" && (
                        <>
                            <h3 className="text-lg font-semibold">
                                {t("learningPage.loginInProgress")}
                            </h3>
                            <Loader2 className="w-6 h-6 animate-spin mx-auto text-muted-foreground" />
                        </>
                    )}
                    {a2f.phase === "pending" && (
                        <>
                            <h3 className="text-lg font-semibold">
                                {t("learningPage.a2fTitle")}
                            </h3>
                            <p className="text-sm text-muted-foreground">
                                {t("learningPage.a2fDescription")}
                            </p>
                            {a2f.code ? (
                                <p className="text-4xl font-bold tracking-widest py-2">
                                    {a2f.code}
                                </p>
                            ) : (
                                <Loader2 className="w-6 h-6 animate-spin mx-auto text-muted-foreground" />
                            )}
                        </>
                    )}
                    {a2f.phase === "failed" && (
                        <>
                            <h3 className="text-lg font-semibold">
                                {t("learningPage.a2fFailed")}
                            </h3>
                            {a2f.error && (
                                <p className="text-sm text-muted-foreground">
                                    {a2f.error}
                                </p>
                            )}
                            <Button onClick={onRetry}>
                                {t("common.retry")}
                            </Button>
                        </>
                    )}
                </CardContent>
            </Card>
        </motion.div>
    );
}

function LoginRequiredCard({ onConnect }: { onConnect: () => void }) {
    const { t } = useTranslation();
    return (
        <motion.div variants={fadeIn}>
            <Card className="border-none bg-white shadow-md dark:bg-mauria-card">
                <CardContent className="p-6 space-y-4 text-center">
                    <div className="w-16 h-16 bg-muted-foreground/10 rounded-full flex items-center justify-center mx-auto mb-2">
                        <BookOpen className="w-8 h-8 text-muted-foreground" />
                    </div>
                    <h3 className="text-lg font-semibold">
                        {t("learningPage.loginRequired")}
                    </h3>
                    <p className="text-sm text-muted-foreground">
                        {t("learningPage.loginRequiredDescription")}
                    </p>
                    <Button onClick={onConnect}>
                        {t("learningPage.connect")}
                    </Button>
                </CardContent>
            </Card>
        </motion.div>
    );
}

/** Marks a course or a folder that lives outside the student's catalogue. */
function OutOfCatalogueBadge() {
    const { t } = useTranslation();
    return (
        <span className="flex shrink-0 items-center gap-1 rounded-full border border-dashed border-border px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
            <EyeOff className="size-3" />
            {t("learningPage.outOfCatalogue")}
        </span>
    );
}

/**
 * The student's own entries first, the ones Moodle would normally hide for
 * them last — stable inside each group, so Moodle's order stays readable.
 */
function ownFirst<T extends { inCatalogue?: boolean }>(items: T[]): T[] {
    return [...items].sort(
        (a, b) =>
            Number(a.inCatalogue === false) - Number(b.inCatalogue === false)
    );
}

/** Card shell: the marked entries are dashed and flat instead of raised. */
function entryCardClass(outOfCatalogue: boolean): string {
    return cn(
        "bg-white dark:bg-mauria-card cursor-pointer hover:bg-muted/50",
        outOfCatalogue
            ? "border border-dashed border-border"
            : "border-none shadow-md"
    );
}

function EmptyState({
    icon: Icon,
    title,
    isLoading,
    isError,
    placeholder,
}: {
    icon: typeof Folder;
    title: string;
    isLoading: boolean;
    isError: boolean;
    placeholder?: string;
}) {
    const { t } = useTranslation();
    return (
        <div className="text-center py-12">
            <div className="bg-mauria-card rounded-xl shadow-md p-8 max-w-md mx-auto">
                <div className="w-16 h-16 bg-muted-foreground/10 rounded-full flex items-center justify-center mx-auto mb-4">
                    {isLoading ? (
                        <Loader2 className="w-8 h-8 text-muted-foreground animate-spin" />
                    ) : (
                        <Icon className="w-8 h-8 text-muted-foreground" />
                    )}
                </div>
                <h3 className="text-lg font-semibold mb-2">
                    {isLoading
                        ? t("common.loading")
                        : isError
                          ? t("common.error")
                          : title}
                </h3>
                {!isLoading && !isError && placeholder && (
                    <p className="text-muted-foreground">{placeholder}</p>
                )}
            </div>
        </div>
    );
}

function CategoryContents({
    page,
    isLoading,
    isError,
    onOpenCategory,
    onOpenCourse,
    showHidden,
    hiddenCount,
}: {
    page: LearningCategoryPage | null;
    isLoading: boolean;
    isError: boolean;
    onOpenCategory: (category: LearningCategory) => void;
    onOpenCourse: (course: LearningCourse) => void;
    showHidden: boolean;
    hiddenCount: number;
}) {
    const { t } = useTranslation();
    const visible = <T extends { inCatalogue?: boolean }>(items: T[]): T[] =>
        ownFirst(items).filter(
            (item) => showHidden || item.inCatalogue !== false
        );
    const categories = visible(page?.categories ?? []);
    const courses = visible(page?.courses ?? []);

    if (categories.length === 0 && courses.length === 0) {
        return (
            <EmptyState
                icon={FolderTree}
                title={
                    isLoading
                        ? t("common.loading")
                        : isError
                          ? t("common.error")
                          : t("learningPage.emptyCategory")
                }
                isLoading={isLoading}
                isError={isError}
                placeholder={
                    hiddenCount > 0 && !showHidden
                        ? t("learningPage.allHidden")
                        : undefined
                }
            />
        );
    }

    return (
        <motion.div variants={fadeIn} className="space-y-3 pb-4">
            {categories.length > 0 && (
                <>
                    <h3 className="text-sm font-semibold text-muted-foreground px-1">
                        {t("learningPage.subcategories")}
                    </h3>
                    {categories.map((category) => (
                        <Card
                            key={`category-${category.id}`}
                            className={entryCardClass(
                                category.inCatalogue === false
                            )}
                            onClick={() => onOpenCategory(category)}
                        >
                            <CardContent className="p-3 flex items-center gap-3">
                                <div className="flex-shrink-0 w-10 h-10 rounded-lg bg-muted-foreground/10 flex items-center justify-center">
                                    <FolderTree className="w-5 h-5 text-muted-foreground" />
                                </div>
                                <p
                                    className={cn(
                                        "text-sm font-medium truncate flex-1",
                                        category.inCatalogue === false &&
                                            "text-muted-foreground"
                                    )}
                                >
                                    {category.name}
                                </p>
                                {category.inCatalogue === false && (
                                    <OutOfCatalogueBadge />
                                )}
                            </CardContent>
                        </Card>
                    ))}
                </>
            )}
            {courses.length > 0 && (
                <>
                    <h3 className="text-sm font-semibold text-muted-foreground px-1 pt-2">
                        {t("learningPage.courses")}
                    </h3>
                    {courses.map((course) => (
                        <Card
                            key={`course-${course.id}`}
                            className={entryCardClass(
                                course.inCatalogue === false
                            )}
                            onClick={() => onOpenCourse(course)}
                        >
                            <CardContent className="p-3 flex items-center gap-3">
                                <div className="flex-shrink-0 w-10 h-10 rounded-lg bg-muted-foreground/10 flex items-center justify-center">
                                    <BookOpen className="w-5 h-5 text-muted-foreground" />
                                </div>
                                <p
                                    className={cn(
                                        "text-sm font-medium truncate flex-1",
                                        course.inCatalogue === false &&
                                            "text-muted-foreground"
                                    )}
                                >
                                    {course.name}
                                </p>
                                {course.inCatalogue === false && (
                                    <OutOfCatalogueBadge />
                                )}
                            </CardContent>
                        </Card>
                    ))}
                </>
            )}
        </motion.div>
    );
}

const itemIcon = (type: string) => {
    if (type === "folder") return Folder;
    return FileText;
};

const CourseContents = memo(function CourseContents({
    name,
    outOfCatalogue,
    sections,
    isLoading,
    isError,
    onOpenFolder,
    onOpenFile,
}: {
    name: string;
    outOfCatalogue: boolean;
    sections: LearningCourseSection[];
    isLoading: boolean;
    isError: boolean;
    onOpenFolder: (item: LearningCourseItem) => void;
    onOpenFile: (file: { name: string; url: string }) => void;
}) {
    const { t } = useTranslation();
    if (sections.length === 0) {
        return (
            <EmptyState
                icon={Folder}
                title={
                    isLoading
                        ? t("common.loading")
                        : isError
                          ? t("common.error")
                          : t("learningPage.emptyCourse")
                }
                isLoading={isLoading}
                isError={isError}
            />
        );
    }
    return (
        <div className="space-y-4 pb-4">
            {outOfCatalogue && (
                <div className="flex items-center gap-2 px-1">
                    <h3 className="text-sm font-semibold truncate">{name}</h3>
                    <OutOfCatalogueBadge />
                </div>
            )}
            {sections.map((section, index) => (
                <motion.div
                    key={`${section.name}-${index}`}
                    variants={fadeIn}
                    className="space-y-2"
                >
                    {section.name && (
                        <h3 className="text-sm font-semibold text-muted-foreground px-1">
                            {section.name}
                        </h3>
                    )}
                    {section.items.map((item) => {
                        const Icon = itemIcon(item.type);
                        return (
                            <Card
                                key={item.id}
                                className="border-none bg-white shadow-md dark:bg-mauria-card cursor-pointer hover:bg-muted/50"
                                onClick={() => {
                                    if (item.type === "folder") {
                                        onOpenFolder(item);
                                    } else if (item.type === "file") {
                                        // Opened in the in-app viewer.
                                        onOpenFile(item);
                                    } else {
                                        // Pages, links, assignments... need
                                        // Moodle's own UI: hand them off.
                                        window.open(item.url, "_blank");
                                    }
                                }}
                            >
                                <CardContent className="p-3 flex items-center gap-3">
                                    <div className="flex-shrink-0 w-10 h-10 rounded-lg bg-muted-foreground/10 flex items-center justify-center">
                                        <Icon className="w-5 h-5 text-muted-foreground" />
                                    </div>
                                    <p className="text-sm font-medium truncate flex-1">
                                        {item.name}
                                    </p>
                                    {item.type === "folder" ||
                                    item.type === "file" ? (
                                        <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                                    ) : (
                                        <ExternalLink className="size-4 shrink-0 text-muted-foreground" />
                                    )}
                                </CardContent>
                            </Card>
                        );
                    })}
                </motion.div>
            ))}
        </div>
    );
});

function FolderContents({
    files,
    isLoading,
    isError,
    onOpenFile,
}: {
    files: LearningFolderFile[];
    isLoading: boolean;
    isError: boolean;
    onOpenFile: (file: { name: string; url: string }) => void;
}) {
    const { t } = useTranslation();
    if (files.length === 0) {
        return (
            <EmptyState
                icon={Folder}
                title={
                    isLoading
                        ? t("common.loading")
                        : isError
                          ? t("common.error")
                          : t("learningPage.emptyFolder")
                }
                isLoading={isLoading}
                isError={isError}
            />
        );
    }
    return (
        <motion.div variants={fadeIn} className="space-y-3 pb-4">
            {files.map((file) => (
                <Card
                    key={file.url}
                    className="border-none bg-white shadow-md dark:bg-mauria-card cursor-pointer hover:bg-muted/50"
                    onClick={() => onOpenFile(file)}
                >
                    <CardContent className="p-3 flex items-center gap-3">
                        <div className="flex-shrink-0 w-10 h-10 rounded-lg bg-muted-foreground/10 flex items-center justify-center">
                            <FileText className="w-5 h-5 text-muted-foreground" />
                        </div>
                        <p className="text-sm font-medium truncate flex-1">
                            {file.name}
                        </p>
                        <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                    </CardContent>
                </Card>
            ))}
        </motion.div>
    );
}

/**
 * The file itself, fetched as bytes and rendered by the in-app viewer. When
 * the API answers that its Moodle session is gone, the page falls back to the
 * A2F card and mounts this view again after the approval.
 */
function FileContents({
    name,
    url,
    onLoginRequired,
}: {
    name: string;
    url: string;
    onLoginRequired: () => void;
}) {
    const { t } = useTranslation();
    const [file, setFile] = useState<LearningFile | null>(null);
    const [downloading, setDownloading] = useState(false);

    useEffect(() => {
        let alive = true;
        setFile(null);
        void fetchLearningFile(url).then((result) => {
            if (!alive) return;
            if (!result.ok && result.error === LEARNING_LOGIN_REQUIRED) {
                onLoginRequired();
                return;
            }
            setFile(result);
        });
        return () => {
            alive = false;
        };
    }, [url, onLoginRequired]);

    const handleDownload = async () => {
        if (downloading) return;
        setDownloading(true);
        const outcome = await downloadLearningFile(
            url,
            downloadName(file, name),
            file?.ok ? file.blob : undefined
        );
        setDownloading(false);
        if (outcome === "error") {
            toast.error(t("learningPage.downloadError"));
            return;
        }
        toast.success(t("learningPage.downloadStarted"));
    };

    return (
        <motion.div variants={fadeIn} className="space-y-3 pb-4">
            <div className="flex items-center gap-3 px-1">
                <p className="text-sm font-medium truncate flex-1">{name}</p>
                <Button
                    variant="ghost"
                    size="sm"
                    className="gap-2 px-2"
                    onClick={handleDownload}
                    disabled={downloading}
                >
                    {downloading ? (
                        <Loader2 className="size-4 animate-spin" />
                    ) : (
                        <Download className="size-4" />
                    )}
                    <span>{t("learningPage.downloadFile")}</span>
                </Button>
            </div>

            {file === null ? (
                <div className="flex justify-center py-12">
                    <Loader2 className="size-6 animate-spin text-muted-foreground" />
                </div>
            ) : file.ok ? (
                <DocumentViewer
                    blob={file.blob}
                    contentType={file.contentType}
                    filename={file.filename || name}
                />
            ) : (
                <div className="rounded-lg bg-mauria-card p-8 text-center shadow-md">
                    <FileText className="mx-auto mb-3 size-8 text-muted-foreground" />
                    <p className="text-sm text-muted-foreground">
                        {t("learningPage.fileError")}
                    </p>
                </div>
            )}
        </motion.div>
    );
}
