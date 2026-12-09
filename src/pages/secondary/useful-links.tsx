import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { motion } from "framer-motion";
import {
    ArrowDownRightFromSquare,
    ArrowLeft,
    BookOpen,
    Printer,
    School,
    type LucideIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { fadeIn, staggerGroup } from "@/lib/motion";

type UsefulLink = {
    /** Translated label; the brands themselves never change. */
    labelKey: string;
    url: string;
    Icon: LucideIcon;
};

// The school's own services, the ones the app can't replace. Everything this
// app *does* handle stays a real page of its own.
const LINKS: UsefulLink[] = [
    {
        labelKey: "usefulLinksPage.links.aurion",
        url: "https://aurion.junia.com/",
        Icon: School,
    },
    {
        labelKey: "usefulLinksPage.links.learning",
        url: "https://junia-learning.com/",
        Icon: BookOpen,
    },
    {
        labelKey: "usefulLinksPage.links.print",
        url: "https://print.junia.com/end-user/ui/",
        Icon: Printer,
    },
];

export function UsefulLinksPage() {
    const { t } = useTranslation();
    const navigate = useNavigate();

    return (
        <motion.div
            variants={staggerGroup}
            initial="hidden"
            animate="show"
            className="space-y-4 pt-4 pb-4"
        >
            <motion.div
                variants={fadeIn}
                className="flex items-center justify-between gap-2"
            >
                <h1 className="text-2xl font-bold text-mauria-purple dark:text-white">
                    {t("usefulLinksPage.title")}
                </h1>
                <Button
                    variant="outline"
                    size="sm"
                    onClick={() => navigate(-1)}
                >
                    <ArrowLeft className="h-4 w-4" />
                    {t("common.back")}
                </Button>
            </motion.div>

            <motion.div variants={fadeIn} className="space-y-3">
                {LINKS.map(({ labelKey, url, Icon }) => (
                    <a
                        key={url}
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block"
                    >
                        <Card className="flex items-center gap-3 border-none bg-white p-4 shadow-md transition-transform duration-150 hover:-translate-y-0.5 dark:bg-mauria-card">
                            <Icon className="h-5 w-5 shrink-0 text-mauria-purple dark:text-mauria-accent" />
                            <span className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">
                                {t(labelKey)}
                            </span>
                            <ArrowDownRightFromSquare className="h-4 w-4 shrink-0 text-muted-foreground" />
                        </Card>
                    </a>
                ))}
            </motion.div>
        </motion.div>
    );
}
