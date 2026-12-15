import { motion } from "framer-motion";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { ArrowLeft, ShieldCheck, Scale } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { fadeIn, staggerGroup } from "@/lib/motion";
import { PageTransition } from "@/components/page-transition";
import { PRIVACY_CONTACT_EMAIL } from "@/lib/utils/contact";

// Sections are rendered in this order. All copy lives in the locales
// (privacyPage.* / legalPage.*) — ESLint forbids literal strings in JSX.
const PRIVACY_SECTIONS = [
    "controller",
    "data",
    "purposes",
    "legalBasis",
    "hosting",
    "retention",
    "transfers",
    "rights",
    "security",
    "cookies",
    "changes",
] as const;

const LEGAL_SECTIONS = ["editor", "hosting", "ip", "liability"] as const;

export function PrivacyPage() {
    const { t } = useTranslation();
    const navigate = useNavigate();

    return (
        <PageTransition className="min-h-screen bg-mauria-bg px-6 pt-10 pb-10">
            <motion.div
                variants={staggerGroup}
                initial="hidden"
                animate="show"
                className="mx-auto flex max-w-2xl flex-col gap-6"
            >
                <motion.div
                    variants={fadeIn}
                    className="sticky top-4 z-10 -mx-2 w-fit rounded-md bg-mauria-bg/90 px-2 py-1 backdrop-blur"
                >
                    <Button
                        variant="ghost"
                        size="sm"
                        className="gap-2 px-0"
                        onClick={() => navigate(-1)}
                    >
                        <ArrowLeft className="h-4 w-4" />
                        {t("common.back")}
                    </Button>
                </motion.div>

                <motion.div variants={fadeIn} className="space-y-1">
                    <h1 className="text-2xl font-bold text-mauria-purple dark:text-white">
                        {t("privacyPage.title")}
                    </h1>
                    <p className="text-sm text-muted-foreground">
                        {t("privacyPage.lastUpdate")}
                    </p>
                </motion.div>

                <motion.section variants={fadeIn} className="space-y-4">
                    <h2 className="flex items-center gap-2 text-lg font-semibold">
                        <ShieldCheck className="h-5 w-5" />
                        {t("privacyPage.privacyTitle")}
                    </h2>
                    <div className="space-y-6">
                        {PRIVACY_SECTIONS.map((key) => (
                            <section key={key} className="space-y-1">
                                <h3 className="text-sm font-semibold">
                                    {t(`privacyPage.sections.${key}.title`)}
                                </h3>
                                <p className="text-sm leading-relaxed text-muted-foreground">
                                    {t(`privacyPage.sections.${key}.body`, {
                                        email: PRIVACY_CONTACT_EMAIL,
                                    })}
                                </p>
                            </section>
                        ))}
                    </div>
                </motion.section>

                <Separator />

                <motion.section variants={fadeIn} className="space-y-4">
                    <h2 className="flex items-center gap-2 text-lg font-semibold">
                        <Scale className="h-5 w-5" />
                        {t("legalPage.title")}
                    </h2>
                    <div className="space-y-6">
                        {LEGAL_SECTIONS.map((key) => (
                            <section key={key} className="space-y-1">
                                <h3 className="text-sm font-semibold">
                                    {t(`legalPage.sections.${key}.title`)}
                                </h3>
                                <p className="text-sm leading-relaxed text-muted-foreground">
                                    {t(`legalPage.sections.${key}.body`, {
                                        email: PRIVACY_CONTACT_EMAIL,
                                    })}
                                </p>
                            </section>
                        ))}
                    </div>
                </motion.section>
            </motion.div>
        </PageTransition>
    );
}
