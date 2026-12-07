"use client";

import { useEffect, useState } from "react";
import {
    Bot,
    Calendar,
    CalendarOff,
    Check,
    Copy,
    GraduationCap,
    KeyRound,
    Mail,
    RefreshCw,
    ShieldCheck,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { motion } from "framer-motion";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { JuniaLearningLogo } from "@/components/platform-logos";
import { fadeIn, staggerGroup } from "@/lib/motion";
import { fetchMcpUrl } from "@/lib/api/aurion";
import { copyText } from "@/lib/utils/clipboard";
import { getFromStorage, saveToStorage } from "@/lib/utils/storage";

/**
 * What the connection exposes, in the order the app's own menus list it. The
 * icons are the ones the student already sees in the bottom bar and the
 * sidebar, so the list reads as the same map. `available: false` entries are
 * dimmed and labelled as coming later — announcing them without pretending
 * they work today.
 */
const SCOPES = [
    { id: "planning", Icon: Calendar, available: true },
    { id: "grades", Icon: GraduationCap, available: true },
    { id: "absences", Icon: CalendarOff, available: true },
    { id: "learning", Icon: JuniaLearningLogo, available: false },
    { id: "outlook", Icon: Mail, available: false },
] as const;

/** Same storage key as the drawer's `calendarUrl`: the link is recomputable. */
const STORAGE_KEY = "mcpUrl";

/**
 * "Connecter une IA": hands out the permanent MCP connection URL and explains
 * where to paste it.
 *
 * Presentation deliberately mirrors `drawer-export-planning.tsx` — section
 * headings as an icon + `text-sm font-medium`, descriptions as
 * `text-xs text-muted-foreground`, the URL in a bordered mono field with a copy
 * icon button, the password caveat as an underlined link opening a dialog.
 * What differs is the container: a page here, a drawer there.
 */
export function ConnectPage() {
    const { t } = useTranslation();
    const [url, setUrl] = useState<string | null>(null);
    const [generating, setGenerating] = useState(false);
    const [copied, setCopied] = useState(false);
    const [passwordInfo, setPasswordInfo] = useState(false);

    useEffect(() => {
        const stored = getFromStorage(STORAGE_KEY);
        if (stored) {
            setUrl(stored);
        }
    }, []);

    const handleGenerate = async () => {
        if (generating) return;
        setGenerating(true);
        const generated = await fetchMcpUrl();
        if (generated) {
            saveToStorage(STORAGE_KEY, generated);
            setUrl(generated);
            toast.success(t("connectPage.generated"));
        } else {
            toast.error(t("connectPage.generateError"));
        }
        setGenerating(false);
    };

    const handleCopy = async () => {
        if (!url) return;
        if (await copyText(url)) {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 2000);
        } else {
            toast.error(t("connectPage.copyError"));
        }
    };

    const passwordSteps = t("connectPage.passwordInfo.steps", {
        returnObjects: true,
    });

    return (
        <motion.div
            variants={staggerGroup}
            initial="hidden"
            animate="show"
            className="space-y-3 pt-4 pb-4"
        >
            <motion.div variants={fadeIn} className="space-y-1">
                <h1 className="text-2xl font-bold text-mauria-purple dark:text-white">
                    {t("connectPage.title")}
                </h1>
                <p className="text-sm text-muted-foreground">
                    {t("connectPage.description")}
                </p>
            </motion.div>

            <motion.div variants={fadeIn}>
                <Card className="border-none bg-white shadow-md dark:bg-mauria-card overflow-hidden">
                    <CardContent className="space-y-4 p-4">
                        <div className="space-y-2">
                            <span className="flex items-center gap-2 text-sm font-medium text-left">
                                <Bot className="size-4 shrink-0" />
                                {t("connectPage.linkTitle")}
                            </span>
                            <span className="block text-xs text-muted-foreground text-left">
                                {t("connectPage.linkDescription")}
                            </span>
                            {!url && (
                                <Button
                                    size="sm"
                                    variant="outline"
                                    className="w-full"
                                    onClick={handleGenerate}
                                    disabled={generating}
                                >
                                    {generating ? (
                                        <RefreshCw className="animate-spin" />
                                    ) : null}
                                    {generating
                                        ? t("connectPage.generating")
                                        : t("connectPage.generate")}
                                </Button>
                            )}
                        </div>

                        {url && (
                            <div className="space-y-2">
                                <div className="flex items-center gap-2 rounded-md border border-border/50 px-3 py-1">
                                    <p className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">
                                        {url}
                                    </p>
                                    <Button
                                        size="icon"
                                        variant="ghost"
                                        className="size-7 shrink-0"
                                        onClick={handleCopy}
                                        aria-label={t("connectPage.copy")}
                                    >
                                        {copied ? (
                                            <Check className="text-emerald-500" />
                                        ) : (
                                            <Copy />
                                        )}
                                    </Button>
                                </div>
                                <button
                                    className="text-left text-xs font-medium underline underline-offset-2"
                                    onClick={() => setPasswordInfo(true)}
                                >
                                    {t("connectPage.passwordInfo.link")}
                                </button>
                            </div>
                        )}

                        <Separator />

                        <div className="space-y-2">
                            <span className="flex items-center gap-2 text-sm font-medium text-left">
                                <ShieldCheck className="size-4 shrink-0" />
                                {t("connectPage.readOnly.title")}
                            </span>
                            <span className="block text-xs text-muted-foreground text-left">
                                {t("connectPage.readOnly.intro")}
                            </span>
                            <ul className="space-y-1.5 pl-2">
                                {SCOPES.map(({ id, Icon, available }) => (
                                    <li
                                        key={id}
                                        className={`flex items-center gap-2 text-left text-xs ${
                                            available
                                                ? ""
                                                : "text-muted-foreground/60"
                                        }`}
                                    >
                                        <Icon className="size-4 shrink-0" />
                                        <span>{t(`connectPage.readOnly.${id}`)}</span>
                                        {!available && (
                                            <Badge
                                                variant="secondary"
                                                className="px-1.5 py-0 text-[10px] font-semibold"
                                            >
                                                {t("connectPage.readOnly.soon")}
                                            </Badge>
                                        )}
                                    </li>
                                ))}
                            </ul>
                            <span className="block text-xs text-muted-foreground text-left">
                                {t("connectPage.readOnly.toggleHint")}
                            </span>
                        </div>
                    </CardContent>
                </Card>
            </motion.div>

            <Dialog open={passwordInfo} onOpenChange={setPasswordInfo}>
                {passwordInfo && (
                    <DialogContent className="max-w-sm">
                        <DialogHeader className="text-left">
                            <DialogTitle className="flex items-center gap-2">
                                <KeyRound className="size-5" />
                                {t("connectPage.passwordInfo.title")}
                            </DialogTitle>
                        </DialogHeader>
                        <p className="text-left text-sm text-muted-foreground">
                            {t("connectPage.passwordInfo.intro")}
                        </p>
                        <ol className="list-decimal space-y-2 pl-5 text-left text-sm text-muted-foreground">
                            {(Array.isArray(passwordSteps)
                                ? passwordSteps
                                : []
                            ).map((step, index) => (
                                <li key={index}>{step}</li>
                            ))}
                        </ol>
                    </DialogContent>
                )}
            </Dialog>
        </motion.div>
    );
}
