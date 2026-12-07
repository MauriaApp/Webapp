import { motion } from "framer-motion";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { ArrowLeft, ShieldCheck, Scale } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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

                <motion.div variants={fadeIn}>
                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2">
                                <ShieldCheck className="h-5 w-5" />
                                {t("privacyPage.privacyTitle")}
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-6">
                            {PRIVACY_SECTIONS.map((key) => (
                                <section key={key} className="space-y-1">
                                    <h2 className="text-sm font-semibold">
                                        {t(`privacyPage.sections.${key}.title`)}
                                    </h2>
                                    <p className="text-sm leading-relaxed text-muted-foreground">
                                        {t(`privacyPage.sections.${key}.body`, {
                                            email: PRIVACY_CONTACT_EMAIL,
                                        })}
                                    </p>
                                </section>
                            ))}
                        </CardContent>
                    </Card>
                </motion.div>

                <motion.div variants={fadeIn}>
                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2">
                                <Scale className="h-5 w-5" />
                                {t("legalPage.title")}
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-6">
                            {LEGAL_SECTIONS.map((key) => (
                                <section key={key} className="space-y-1">
                                    <h2 className="text-sm font-semibold">
                                        {t(`legalPage.sections.${key}.title`)}
                                    </h2>
                                    <p className="text-sm leading-relaxed text-muted-foreground">
                                        {t(`legalPage.sections.${key}.body`, {
                                            email: PRIVACY_CONTACT_EMAIL,
                                        })}
                                    </p>
                                </section>
                            ))}
                        </CardContent>
                    </Card>
                </motion.div>
            </motion.div>
        </PageTransition>
    );
}
