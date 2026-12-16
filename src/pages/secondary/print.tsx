import { useRef, useState } from "react";
import { Loader2, Plus, Trash2, Upload, X, ExternalLink } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { AnimatePresence, motion, type Variants } from "framer-motion";
import {
    EASE,
    EASE_EXIT,
    fadeIn,
    fadeInIndexed,
    staggerGroup,
} from "@/lib/motion";
import { PullToRefresh } from "@/components/pull-to-refresh";
import { format, isValid, parse } from "date-fns";
import { enUS } from "date-fns/locale";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import {
    PrintFolder,
    PrintJob,
    deletePrintJobs,
    fetchPrintBalance,
    fetchPrintJobs,
    uploadPrintJob,
} from "@/lib/api/print";
import { getDateLocale } from "@/lib/utils/translations";

const MAX_FILE_SIZE = 100 * 1024 * 1024;
// The job list is polled fast on purpose: it is how a file sent from the Junia
// site, or released at the printer, appears without any action in Mauria. The
// balance only moves when the user prints or tops up, so it can wait.
const JOBS_REFETCH_INTERVAL = 15_000;
const BALANCE_REFETCH_INTERVAL = 60_000;
// Top-up is not exposed by the print API: credits are bought on the official
// Junia print site, so the balance card links out to it.
const PRINT_TOP_UP_URL =
    "https://print.junia.com/end-user/ui/payment/recharge-credit/electronic-payment";
// SafeQ lists a new job a few seconds after the upload returns: check at each
// delay, and give up on the last one
const VERIFY_DELAYS = [3_000, 6_000, 9_000];

interface PendingFile {
    key: string;
    file: File;
    bw: boolean;
    duplex: boolean;
}

// Uploaded file shown in the list before SafeQ actually lists it
interface OptimisticJob extends PrintJob {
    // Same-name jobs already listed at upload time: it is really listed once
    // this count is exceeded
    baseline: number;
}

const countByName = (jobs: PrintJob[] | undefined, name: string) =>
    jobs?.filter((job) => job.name === name).length ?? 0;

// SafeQ always returns dates in English, e.g. "Sep 18, 2026, 6:34 PM"
const formatJobDate = (raw: string, language: string) => {
    const date = parse(raw, "MMM d, yyyy, h:mm a", new Date(), {
        locale: enUS,
    });
    if (!isValid(date)) return raw;
    return format(date, "EEEE d MMM HH'h'mm", {
        locale: getDateLocale(language),
    });
};

const formatEuro = (value: number) => `€ ${value.toFixed(3)}`;

const MotionCard = motion(Card);

// Same cascade as fadeInIndexed, but the optimistic "pending" jobs settle on
// the dimmed 0.6 opacity instead of 1 (framer's inline style wins over the
// old opacity-60 class, so the dimming lives in the variant itself).
const pendingJobCard: Variants = {
    hidden: { opacity: 0 },
    show: (i = 0) => ({
        opacity: 0.6,
        transition: { duration: 0.4, ease: EASE, delay: 0.04 + i * 0.1 },
    }),
    exit: {
        opacity: 0,
        transition: { duration: 0.2, ease: EASE_EXIT },
    },
};

function BalanceSection() {
    const { t } = useTranslation();
    const { data, isLoading } = useQuery({
        queryKey: ["print", "balance"],
        queryFn: async () => {
            const res = await fetchPrintBalance();
            if (!res?.success || !res.data) throw new Error("balance");
            return res.data;
        },
        refetchInterval: BALANCE_REFETCH_INTERVAL,
    });

    return (
        <section className="space-y-3">
            <h2 className="text-lg font-semibold">
                {t("printPage.balance.title")}
            </h2>
            <Card>
                <CardContent className="p-4">
                    <p className="text-sm text-muted-foreground">
                        {t("printPage.balance.personal")}
                    </p>
                    {isLoading ? (
                        <Skeleton className="mt-1 h-7 w-40" />
                    ) : (
                        <p className="text-xl font-semibold">
                            {data
                                ? formatEuro(data.personal + data.bonus)
                                : "—"}
                        </p>
                    )}
                    <a
                        href={PRINT_TOP_UP_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-2 inline-flex items-center gap-1 text-xs text-muted-foreground underline underline-offset-4"
                    >
                        <ExternalLink className="size-3" />
                        {t("printPage.balance.topUp")}
                    </a>
                </CardContent>
            </Card>
            {!isLoading && !data && (
                <p className="text-sm text-destructive">
                    {t("printPage.balance.error")}
                </p>
            )}
        </section>
    );
}

function JobsSection({ optimistic }: { optimistic: OptimisticJob[] }) {
    const { t, i18n } = useTranslation();
    const queryClient = useQueryClient();
    const [folder, setFolder] = useState<PrintFolder>("WAITING");

    const { data: jobs, isLoading, isError } = useQuery({
        queryKey: ["print", "jobs", folder],
        queryFn: async () => {
            const res = await fetchPrintJobs(folder);
            if (!res?.success || !res.data) throw new Error("jobs");
            return res.data;
        },
        refetchInterval: JOBS_REFETCH_INTERVAL,
    });

    const pendingJobs =
        folder === "WAITING"
            ? optimistic.filter((o) => countByName(jobs, o.name) <= o.baseline)
            : [];
    const allJobs = [...pendingJobs, ...(jobs ?? [])];

    const deleteMutation = useMutation({
        mutationFn: async (id: string) => {
            const res = await deletePrintJobs([id]);
            if (!res?.success) throw new Error("delete");
        },
        onSuccess: () =>
            queryClient.invalidateQueries({ queryKey: ["print", "jobs"] }),
    });

    return (
        <section className="space-y-3">
            <h2 className="text-lg font-semibold">
                {t("printPage.jobs.title")}
            </h2>
            <div className="flex gap-2">
                {(["WAITING", "PRINTED"] as const).map((f) => (
                    <Button
                        key={f}
                        variant={folder === f ? "default" : "outline"}
                        size="sm"
                        onClick={() => setFolder(f)}
                    >
                        {t(
                            f === "WAITING"
                                ? "printPage.jobs.waiting"
                                : "printPage.jobs.printed"
                        )}
                    </Button>
                ))}
            </div>

            {isLoading ? (
                <div className="space-y-2">
                    {[0, 1, 2].map((i) => (
                        <Skeleton key={i} className="h-16 w-full" />
                    ))}
                </div>
            ) : isError ? (
                <p className="text-center text-destructive">
                    {t("printPage.jobs.error")}
                </p>
            ) : allJobs.length > 0 ? (
                <div className="space-y-2">
                    <AnimatePresence initial={false}>
                        {allJobs.map((job, index) => (
                            <MotionCard
                                layout
                                key={job.id}
                                variants={
                                    job.id.startsWith("pending-")
                                        ? pendingJobCard
                                        : fadeInIndexed
                                }
                                custom={index}
                                initial="hidden"
                                animate="show"
                                exit="exit"
                            >
                                <CardContent className="flex items-center justify-between gap-3 p-3">
                                <div className="min-w-0">
                                    <p className="truncate font-medium">
                                        {job.name}
                                    </p>
                                    <p className="text-xs text-muted-foreground">
                                        {formatJobDate(
                                            job.date,
                                            i18n.language
                                        )}
                                    </p>
                                </div>
                                {job.id.startsWith("pending-") ? (
                                    // Same footprint as the delete button
                                    <div className="flex h-9 w-9 items-center justify-center">
                                        <Loader2 className="h-4 w-4 animate-spin" />
                                    </div>
                                ) : (
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        aria-label={t("printPage.jobs.delete")}
                                        disabled={
                                            deleteMutation.isPending &&
                                            deleteMutation.variables === job.id
                                        }
                                        onClick={() =>
                                            deleteMutation.mutate(job.id)
                                        }
                                    >
                                        <Trash2 className="h-4 w-4" />
                                    </Button>
                                )}
                            </CardContent>
                            </MotionCard>
                        ))}
                    </AnimatePresence>
                </div>
            ) : (
                <p className="py-6 text-center text-muted-foreground">
                    {t("printPage.jobs.empty")}
                </p>
            )}
            {deleteMutation.isError && (
                <p className="text-sm text-destructive">
                    {t("printPage.jobs.deleteError")}
                </p>
            )}
        </section>
    );
}

function UploadRow({
    pending,
    onChange,
    onDone,
    onUploaded,
}: {
    pending: PendingFile;
    onChange: (patch: Partial<PendingFile>) => void;
    onDone: () => void;
    onUploaded: (name: string) => void;
}) {
    const { t } = useTranslation();
    const tooLarge = pending.file.size > MAX_FILE_SIZE;

    const mutation = useMutation({
        mutationFn: async () => {
            const res = await uploadPrintJob(
                pending.file,
                pending.bw,
                pending.duplex
            );
            if (!res?.success) throw new Error("upload");
        },
        onSuccess: () => {
            onUploaded(pending.file.name);
            onDone();
        },
    });

    return (
        <Card>
            <CardContent className="space-y-3 p-3">
                <div className="flex items-center justify-between gap-2">
                    <p className="truncate font-medium">
                        {pending.file.name}
                    </p>
                    <Button
                        variant="ghost"
                        size="icon"
                        className="h-9 w-9 shrink-0"
                        aria-label={t("printPage.upload.cancel")}
                        disabled={mutation.isPending}
                        onClick={onDone}
                    >
                        <X className="h-4 w-4" />
                    </Button>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    {(["bw", "duplex"] as const).map((opt) => (
                        <label
                            key={opt}
                            className="flex items-center gap-2 text-sm"
                        >
                            <Checkbox
                                checked={pending[opt]}
                                onCheckedChange={(v) =>
                                    onChange({ [opt]: v === true })
                                }
                            />
                            {t(`printPage.upload.${opt}`)}
                        </label>
                    ))}
                    <Button
                        size="sm"
                        className="ml-auto w-9 px-0"
                        aria-label={t(
                            mutation.isPending
                                ? "printPage.upload.sending"
                                : "printPage.upload.send"
                        )}
                        disabled={mutation.isPending || tooLarge}
                        onClick={() => mutation.mutate()}
                    >
                        <Upload className="h-4 w-4" />
                    </Button>
                </div>
                {(tooLarge || mutation.isError) && (
                    <p className="text-sm text-destructive">
                        {t(
                            tooLarge
                                ? "printPage.upload.tooLarge"
                                : "printPage.upload.error"
                        )}
                    </p>
                )}
            </CardContent>
        </Card>
    );
}

function UploadSection({
    onUploaded,
}: {
    onUploaded: (name: string) => void;
}) {
    const { t } = useTranslation();
    const inputRef = useRef<HTMLInputElement>(null);
    const [pending, setPending] = useState<PendingFile[]>([]);

    const handleFiles = (files: FileList | null) => {
        if (!files) return;
        setPending((prev) => [
            ...prev,
            ...Array.from(files).map((file) => ({
                key: crypto.randomUUID(),
                file,
                bw: true,
                duplex: false,
            })),
        ]);
        // Allow re-picking the same file afterwards
        if (inputRef.current) inputRef.current.value = "";
    };

    return (
        <section className="space-y-3">
            <h2 className="text-lg font-semibold">
                {t("printPage.upload.title")}
            </h2>
            <input
                ref={inputRef}
                type="file"
                multiple
                className="hidden"
                onChange={(e) => handleFiles(e.target.files)}
            />
            <Button variant="outline" onClick={() => inputRef.current?.click()}>
                <Plus className="mr-2 h-4 w-4" />
                {t("printPage.upload.add")}
            </Button>
            <div className="space-y-2">
                <AnimatePresence initial={false}>
                    {pending.map((p, index) => (
                        <motion.div
                            layout
                            key={p.key}
                            variants={fadeInIndexed}
                            custom={index}
                            initial="hidden"
                            animate="show"
                            exit="exit"
                        >
                            <UploadRow
                                pending={p}
                                onChange={(patch) =>
                                    setPending((prev) =>
                                        prev.map((x) =>
                                            x.key === p.key
                                                ? { ...x, ...patch }
                                                : x
                                        )
                                    )
                                }
                                onUploaded={onUploaded}
                                onDone={() =>
                                    setPending((prev) =>
                                        prev.filter((x) => x.key !== p.key)
                                    )
                                }
                            />
                        </motion.div>
                    ))}
                </AnimatePresence>
            </div>
        </section>
    );
}

export function PrintPage() {
    const { t } = useTranslation();
    const queryClient = useQueryClient();
    const [optimistic, setOptimistic] = useState<OptimisticJob[]>([]);

    // Show the file right away, then check whether SafeQ really lists it. Once
    // it does, the real job replaces the placeholder and the checks stop. A
    // missing file is left pending until the last check, which drops it.
    const trackUpload = (name: string) => {
        const key = ["print", "jobs", "WAITING"];
        const id = `pending-${crypto.randomUUID()}`;
        const baseline = countByName(
            queryClient.getQueryData<PrintJob[]>(key),
            name
        );
        setOptimistic((prev) => [
            {
                id,
                name,
                date: format(new Date(), "MMM d, yyyy, h:mm a", {
                    locale: enUS,
                }),
                owner: "",
                baseline,
            },
            ...prev,
        ]);
        let settled = false;
        VERIFY_DELAYS.forEach((delay, index) => {
            setTimeout(async () => {
                if (settled) return;
                await queryClient.refetchQueries({ queryKey: key });
                const listed =
                    countByName(
                        queryClient.getQueryData<PrintJob[]>(key),
                        name
                    ) > baseline;
                if (!listed && index < VERIFY_DELAYS.length - 1) return;
                settled = true;
                setOptimistic((prev) => prev.filter((o) => o.id !== id));
            }, delay);
        });
    };

    const handleRefresh = async () => {
        await queryClient.refetchQueries({ queryKey: ["print"] });
    };

    return (
        <PullToRefresh
            onRefresh={handleRefresh}
            className="pt-4 sm:px-6 lg:px-0"
            pullingText={t("common.pullToRefresh")}
            refreshingText={t("common.refreshing")}
        >
            <motion.div
                className="space-y-8 lg:mx-auto lg:max-w-4xl"
                variants={staggerGroup}
                initial="hidden"
                animate="show"
            >
                <motion.div variants={fadeIn}>
                    <BalanceSection />
                </motion.div>
                <motion.div variants={fadeIn}>
                    <UploadSection onUploaded={trackUpload} />
                </motion.div>
                <motion.div variants={fadeIn}>
                    <JobsSection optimistic={optimistic} />
                </motion.div>
            </motion.div>
        </PullToRefresh>
    );
}
