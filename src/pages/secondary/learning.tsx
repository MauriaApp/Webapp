"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import {
    AlertTriangle,
    ArrowLeft,
    BookOpen,
    ChevronRight,
    Download,
    ExternalLink,
    FileText,
    Folder,
    FolderTree,
    KeyRound,
    ShieldCheck,
} from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { PullToRefresh } from "@/components/pull-to-refresh";
import { ProgressRing } from "@/components/progress-ring";
import { DocumentViewer, previewable } from "@/components/document-viewer";
import {
    downloadLearningFile,
    downloadName,
    fetchLearningCategory,
    fetchLearningCourse,
    fetchLearningFile,
    fetchLearningFolder,
    fetchLearningProgress,
    pollLearningLoginStatus,
    resolveLearningActivity,
    startLearningLogin,
    LEARNING_LOGIN_REQUIRED,
    LearningFile,
    LearningProgress,
} from "@/lib/api/learning";
import { getSession } from "@/lib/api/aurion";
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
import {
    acceptLearningWarning,
    readLearningWarningAccepted,
} from "@/lib/utils/learning";
import { toast } from "sonner";

/**
 * Junia Learning browser: catalogue categories → sub-categories → courses
 * (the "folders") → sections, folders and files. A click on a file fetches
 * its bytes: the viewer opens with them when it can render the file, and
 * the rest (Office documents, archives) downloads right away. The Microsoft
 * A2F sign-in runs inline when the API has no cached Moodle session.
 */
type View =
    | { kind: "categories"; categoryId: number | null; name: string }
    | { kind: "course"; course: LearningCourse }
    | { kind: "folder"; name: string; url: string }
    | { kind: "file"; name: string; url: string; preloaded?: LearningFile };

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
 * the persister kept in localStorage from an older build — their shape can
 * have changed since, and TanStack would serve them for their whole
 * staleTime.
 */
const LEARNING_PAYLOAD_VERSION = "v3";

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

    // The first root fetch (and every course) runs a multi-request scrape on
    // the API; its progress is polled while the query is in flight so the
    // loading ring can show how far along it is instead of just spinning.
    const slowFetchInFlight =
        (view.kind === "categories" &&
            categoryQuery.isFetching &&
            !categoryQuery.data) ||
        (view.kind === "course" &&
            courseQuery.isFetching &&
            !courseQuery.data);
    const [scrapeProgress, setScrapeProgress] =
        useState<LearningProgress | null>(null);
    useEffect(() => {
        if (!slowFetchInFlight) {
            setScrapeProgress(null);
            return;
        }
        let cancelled = false;
        const tick = async () => {
            const session = getSession();
            if (!session || cancelled) return;
            setScrapeProgress(await fetchLearningProgress(session.email));
        };
        void tick();
        const interval = setInterval(tick, 500);
        return () => {
            cancelled = true;
            clearInterval(interval);
        };
    }, [slowFetchInFlight]);

    const handleOpenCategory = (category: LearningCategory) =>
        pushView({
            kind: "categories",
            categoryId: category.id,
            name: category.name,
        });

    const handleOpenCourse = (course: LearningCourse) =>
        pushView({ kind: "course", course });

    const handleOpenFolder = (item: LearningCourseItem) =>
        pushView({ kind: "folder", name: item.name, url: item.url });

    // Every activity but files and folders lives behind a Moodle page, and
    // that page needs a Junia Learning session the browser does not have.
    // Most of them (Wooclap events, links, external tools) ultimately hand
    // over to another site: the API reads the target out of the page and the
    // browser opens it directly — no session, no iframe. What has no external
    // target (page, forum, quiz) keeps Moodle's own UI as a fallback, which
    // works as soon as the browser itself is logged into Junia Learning. The
    // tab is opened before the request because iOS Safari refuses
    // `window.open` once the handler has awaited.
    const handleOpenActivity = async (item: LearningCourseItem) => {
        const tab = window.open("", "_blank");
        const open = (target: string) => {
            if (tab) {
                tab.location.href = target;
                return;
            }
            window.location.assign(target);
        };
        const resolved = await resolveLearningActivity(item.url);
        if (isLoginRequired(resolved)) {
            // Same A2F card as the viewer: the Moodle session died between
            // the course scrape and the click.
            tab?.close();
            setFileLoginRequired(true);
            return;
        }
        const target = resolved?.success ? resolved.data?.url : null;
        if (target) {
            open(target);
            return;
        }
        if (resolved?.error) {
            console.warn(
                "[learning] activity has no external link",
                resolved.error
            );
            open(item.url);
            return;
        }
        // No answer at all: the API is unreachable, nothing can be opened.
        console.warn("[learning] activity resolution failed", "no response");
        tab?.close();
        toast.error(t("learningPage.openError"));
    };

    // Opening a file always fetches its bytes — its real type is only known
    // then, Moodle titles carrying no extension. What the viewer can render
    // opens in it with the bytes already in hand; the rest (Office
    // documents, archives) downloads right away, the viewer having nothing
    // to show for them.
    const [openingUrl, setOpeningUrl] = useState<string | null>(null);
    // Percentage of the file being opened from its card, shown on the card
    // itself; null while the API has not announced a size.
    const [openingProgress, setOpeningProgress] = useState<number | null>(
        null
    );
    const handleOpenFile = async (file: { name: string; url: string }) => {
        if (openingUrl) return;
        setOpeningUrl(file.url);
        setOpeningProgress(null);
        try {
            const loaded = await fetchLearningFile(
                file.url,
                (received, total) => {
                    setOpeningProgress(
                        total ? Math.round((received / total) * 100) : null
                    );
                }
            );
            if (!loaded.ok) {
                // The viewer owns the A2F card and the error states.
                pushView({ kind: "file", name: file.name, url: file.url });
                return;
            }
            if (previewable(loaded.contentType, loaded.filename || file.name)) {
                pushView({
                    kind: "file",
                    name: file.name,
                    url: file.url,
                    preloaded: loaded,
                });
                return;
            }
            const outcome = await downloadLearningFile(
                file.url,
                downloadName(loaded, file.name),
                loaded.blob
            );
            if (outcome === "error") {
                toast.error(t("learningPage.downloadError"));
                return;
            }
            toast.success(t("learningPage.downloadStarted"));
        } finally {
            setOpeningUrl(null);
            setOpeningProgress(null);
        }
    };

    const handleFileLoginRequired = useCallback(
        () => setFileLoginRequired(true),
        []
    );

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
                                progress={scrapeProgress}
                                onOpenCategory={handleOpenCategory}
                                onOpenCourse={handleOpenCourse}
                            />
                        )}
                        {view.kind === "course" && (
                            <CourseContents
                                key={`course-${view.course.id}`}
                                sections={courseQuery.data ?? []}
                                isLoading={
                                    courseQuery.isLoading ||
                                    courseQuery.isFetching
                                }
                                isError={!!courseQuery.error}
                                progress={scrapeProgress}
                                onOpenFolder={handleOpenFolder}
                                onOpenFile={handleOpenFile}
                                onOpenActivity={handleOpenActivity}
                                openingUrl={openingUrl}
                                openingProgress={openingProgress}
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
                                openingUrl={openingUrl}
                                openingProgress={openingProgress}
                            />
                        )}
                        {view.kind === "file" && (
                            <FileContents
                                key={`file-${view.url}-${fileRetry}`}
                                name={view.name}
                                url={view.url}
                                preloaded={view.preloaded}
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
                            <div className="flex justify-center">
                                <LoadingRing progress={null} size={24} />
                            </div>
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
                                <div className="flex justify-center">
                                    <LoadingRing progress={null} size={24} />
                                </div>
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

/**
 * The app's circular progress: the percentage when it is known, a spinning
 * arc while it is not. Same ring as the top bar's fetch indicator.
 */
function LoadingRing({
    progress,
    size = 32,
    strokeWidth = 4,
}: {
    /** 0-100, or null while there is nothing to measure yet. */
    progress: number | null;
    size?: number;
    strokeWidth?: number;
}) {
    return (
        <ProgressRing
            value={progress ?? 0}
            indeterminate={progress === null}
            size={size}
            strokeWidth={strokeWidth}
            className="text-muted-foreground"
            trackClassName="stroke-black/10 dark:stroke-white/20"
        />
    );
}

function EmptyState({
    icon: Icon,
    title,
    isLoading,
    isError,
    placeholder,
    progress,
}: {
    icon: typeof Folder;
    title: string;
    isLoading: boolean;
    isError: boolean;
    placeholder?: string;
    /** API-side scrape progress while the level's query is in flight. */
    progress?: LearningProgress | null;
}) {
    const { t } = useTranslation();
    return (
        <div className="text-center py-12">
            <div className="bg-mauria-card rounded-xl shadow-md p-8 max-w-md mx-auto">
                <div className="w-16 h-16 bg-muted-foreground/10 rounded-full flex items-center justify-center mx-auto mb-4">
                    {isLoading ? (
                        <LoadingRing
                            progress={
                                progress && progress.total > 0
                                    ? (progress.done / progress.total) * 100
                                    : null
                            }
                        />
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
                {isLoading && progress && progress.total > 0 && (
                    <p className="text-muted-foreground tabular-nums">
                        {`${progress.done} / ${progress.total}`}
                    </p>
                )}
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
    progress,
    onOpenCategory,
    onOpenCourse,
}: {
    page: LearningCategoryPage | null;
    isLoading: boolean;
    isError: boolean;
    progress?: LearningProgress | null;
    onOpenCategory: (category: LearningCategory) => void;
    onOpenCourse: (course: LearningCourse) => void;
}) {
    const { t } = useTranslation();
    const categories = page?.categories ?? [];
    const courses = page?.courses ?? [];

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
                progress={progress}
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
                            className="border-none bg-white shadow-md dark:bg-mauria-card cursor-pointer hover:bg-muted/50"
                            onClick={() => onOpenCategory(category)}
                        >
                            <CardContent className="p-3 flex items-start gap-3">
                                <div className="flex-shrink-0 w-10 h-10 rounded-lg bg-muted-foreground/10 flex items-center justify-center">
                                    <FolderTree className="w-5 h-5 text-muted-foreground" />
                                </div>
                                <p className="text-sm font-medium break-words flex-1 min-w-0 flex min-h-10 items-center">
                                    {category.name}
                                </p>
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
                            className="border-none bg-white shadow-md dark:bg-mauria-card cursor-pointer hover:bg-muted/50"
                            onClick={() => onOpenCourse(course)}
                        >
                            <CardContent className="p-3 flex items-start gap-3">
                                <div className="flex-shrink-0 w-10 h-10 rounded-lg bg-muted-foreground/10 flex items-center justify-center">
                                    <BookOpen className="w-5 h-5 text-muted-foreground" />
                                </div>
                                <p className="text-sm font-medium break-words flex-1 min-w-0 flex min-h-10 items-center">
                                    {course.name}
                                </p>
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
    sections,
    isLoading,
    isError,
    progress,
    onOpenFolder,
    onOpenFile,
    onOpenActivity,
    openingUrl,
    openingProgress,
}: {
    sections: LearningCourseSection[];
    isLoading: boolean;
    isError: boolean;
    progress?: LearningProgress | null;
    onOpenFolder: (item: LearningCourseItem) => void;
    onOpenFile: (file: { name: string; url: string }) => void;
    onOpenActivity: (item: LearningCourseItem) => void;
    openingUrl: string | null;
    openingProgress: number | null;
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
                progress={progress}
            />
        );
    }
    return (
        <div className="space-y-4 pb-4">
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
                        // A label is a text banner Moodle renders inline: it
                        // has no page of its own, so the card stays inert —
                        // opening its URL would hit a 404.
                        const isLabel = item.type === "label";
                        const Icon = itemIcon(item.type);
                        // While the file's bytes are being fetched to tell
                        // the viewer from a direct download.
                        const opening = openingUrl === item.url;
                        return (
                            <Card
                                key={item.id}
                                className={`border-none bg-white shadow-md dark:bg-mauria-card ${
                                    isLabel
                                        ? ""
                                        : "cursor-pointer hover:bg-muted/50"
                                }`}
                                onClick={
                                    isLabel
                                        ? undefined
                                        : () => {
                                              if (item.type === "folder") {
                                                  onOpenFolder(item);
                                              } else if (
                                                  item.type === "file"
                                              ) {
                                                  // The viewer, or a
                                                  // direct download when it
                                                  // cannot render the file.
                                                  onOpenFile(item);
                                              } else {
                                                  // Another site when the
                                                  // activity hands over to
                                                  // one, Moodle's own page
                                                  // otherwise.
                                                  void onOpenActivity(item);
                                              }
                                          }
                                }
                            >
                                <CardContent className="p-3 flex items-start gap-3">
                                    <div className="flex-shrink-0 w-10 h-10 rounded-lg bg-muted-foreground/10 flex items-center justify-center">
                                        <Icon className="w-5 h-5 text-muted-foreground" />
                                    </div>
                                    <p className="text-sm font-medium break-words flex-1 min-w-0 flex min-h-10 items-center">
                                        {item.name}
                                    </p>
                                    {isLabel ? null : (
                                        // Same 40 px band as the icon box on
                                        // the left: the indicator stays on
                                        // one vertical axis with it, however
                                        // many lines the name takes.
                                        <span className="flex h-10 shrink-0 items-center">
                                            {opening ? (
                                                <LoadingRing
                                                    progress={openingProgress}
                                                    size={16}
                                                    strokeWidth={3}
                                                />
                                            ) : item.type === "folder" ||
                                              item.type === "file" ? (
                                                <ChevronRight className="size-4 text-muted-foreground" />
                                            ) : (
                                                <ExternalLink className="size-4 text-muted-foreground" />
                                            )}
                                        </span>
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
    openingUrl,
    openingProgress,
}: {
    files: LearningFolderFile[];
    isLoading: boolean;
    isError: boolean;
    onOpenFile: (file: { name: string; url: string }) => void;
    openingUrl: string | null;
    openingProgress: number | null;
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
            {files.map((file) => {
                // While the file's bytes are being fetched to tell the
                // viewer from a direct download.
                const opening = openingUrl === file.url;
                return (
                    <Card
                        key={file.url}
                        className="border-none bg-white shadow-md dark:bg-mauria-card cursor-pointer hover:bg-muted/50"
                        onClick={() => onOpenFile(file)}
                    >
                        <CardContent className="p-3 flex items-start gap-3">
                            <div className="flex-shrink-0 w-10 h-10 rounded-lg bg-muted-foreground/10 flex items-center justify-center">
                                <FileText className="w-5 h-5 text-muted-foreground" />
                            </div>
                            <p className="text-sm font-medium break-words flex-1 min-w-0 flex min-h-10 items-center">
                                {file.name}
                            </p>
                            <span className="flex h-10 shrink-0 items-center">
                                {opening ? (
                                    <LoadingRing
                                        progress={openingProgress}
                                        size={16}
                                        strokeWidth={3}
                                    />
                                ) : (
                                    <ChevronRight className="size-4 text-muted-foreground" />
                                )}
                            </span>
                        </CardContent>
                    </Card>
                );
            })}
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
    preloaded,
    onLoginRequired,
}: {
    name: string;
    url: string;
    /** Bytes fetched before the view was pushed: the file was opened from
     * its card, which had to load them to tell the viewer from a download. */
    preloaded?: LearningFile;
    onLoginRequired: () => void;
}) {
    const { t } = useTranslation();
    const [file, setFile] = useState<LearningFile | null>(preloaded ?? null);
    const [downloading, setDownloading] = useState(false);
    // Percentage of the fetch, null until the API announces a size.
    const [fileProgress, setFileProgress] = useState<number | null>(null);

    useEffect(() => {
        if (preloaded) return;
        let alive = true;
        setFile(null);
        setFileProgress(null);
        void fetchLearningFile(url, (received, total) => {
            if (!alive) return;
            setFileProgress(
                total ? Math.round((received / total) * 100) : null
            );
        }).then((result) => {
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
    }, [url, onLoginRequired, preloaded]);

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
            <div className="flex items-start gap-3 px-1">
                <p className="text-sm font-medium break-words flex-1 min-w-0">{name}</p>
                <Button
                    variant="ghost"
                    size="sm"
                    className="gap-2 px-2"
                    onClick={handleDownload}
                    disabled={downloading}
                >
                    {downloading ? (
                        <ProgressRing
                            value={0}
                            indeterminate
                            size={16}
                            strokeWidth={3}
                            className="text-current"
                            trackClassName="stroke-black/10 dark:stroke-white/20"
                        />
                    ) : (
                        <Download className="size-4" />
                    )}
                    <span>{t("learningPage.downloadFile")}</span>
                </Button>
            </div>

            {file === null ? (
                <div className="flex flex-col items-center justify-center gap-2 py-12">
                    <LoadingRing progress={fileProgress} />
                    {fileProgress !== null && (
                        <span className="text-xs text-muted-foreground tabular-nums">
                            {`${fileProgress}%`}
                        </span>
                    )}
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
