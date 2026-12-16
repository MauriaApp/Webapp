import { Fragment, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { useNavigate } from "react-router";
import {
    Rainbow,
    Cherry,
    Moon,
    Sun,
    MoonStar,
    TreePine,
    Waves,
    Stars,
    Flower2,
    ImageUpscale,
    Languages,
    Wallpaper,
    UtensilsCrossed,
    School,
    DoorOpen,
    TriangleAlert,
    Dices,
    Hourglass,
    Info,
    ShieldCheck,
    type LucideIcon,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectSeparator,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {
    useBackground,
    BACKGROUND_OPTIONS,
    type BackgroundName,
} from "@/components/background-provider";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { useTheme } from "@/components/theme-provider";
import { applyScale, readInitialSize } from "@/lib/utils/scale";
import type { SizeOption } from "@/lib/utils/scale";
import {
    applyLocale,
    readInitialLocale,
    type LocaleOption,
} from "@/lib/utils/translations";
import {
    GRADE_REVEAL_MODES,
    setGradeRevealMode,
    useGradeRevealMode,
    type GradeRevealMode,
} from "@/lib/utils/experimental";
import { resetGradeTracking } from "@/lib/utils/unopened-grades";
import {
    setRestaurantMenuEnabled,
    useRestaurantMenuEnabled,
} from "@/lib/utils/restaurant-menu";
import {
    setExtraTimeEnabled,
    useExtraTimeEnabled,
} from "@/lib/utils/extra-time";
import {
    setTechnicalDetailsEnabled,
    useTechnicalDetailsEnabled,
} from "@/lib/utils/technical-details";
import {
    setFreeRoomsSuggestionsEnabled,
    useFreeRoomsSuggestionsEnabled,
} from "@/lib/utils/free-rooms-suggestions";
import { fadeIn, staggerGroup } from "@/lib/motion";
import {
    CAMPUS_OPTIONS,
    FREE_ROOMS_CAMPUSES,
    readCampus,
    setCampus,
    type Campus,
} from "@/lib/utils/campus";

type SelectorSetting = {
    icon: LucideIcon;
    title: string;
    value: string;
    selectValue: string;
    onValueChange: (value: string) => void;
    options: { value: string; label: string; separatorBefore?: boolean }[];
};

// A discrete section heading: the settings page reads as a flat list
// without them, the groups below have nothing to hang on to. Centered like
// the experimental header it mirrors.
const SectionTitle = ({ title }: { title: string }) => (
    <motion.div
        variants={fadeIn}
        className="flex items-center justify-center"
    >
        <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {title}
        </h2>
    </motion.div>
);

export function SettingsPage() {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const { theme, setTheme } = useTheme();
    const gradeRevealMode = useGradeRevealMode();
    const { background, setBackground } = useBackground();
    const selectedBackgroundLabel = t(
        `sidebar.backgroundParameter.${background}`
    );

    const handleGradeRevealModeChange = (value: string) => {
        if (!GRADE_REVEAL_MODES.includes(value as GradeRevealMode)) return;

        const mode = value as GradeRevealMode;
        setGradeRevealMode(mode);
        // Switching between two effects keeps the grades waiting to be opened,
        // only leaving or entering "off" starts from a clean slate
        if ((gradeRevealMode === "off") !== (mode === "off")) {
            resetGradeTracking();
        }
    };

    const handleBackgroundChange = (value: string) => {
        if (!value) return;
        if (BACKGROUND_OPTIONS.includes(value as BackgroundName)) {
            setBackground(value as BackgroundName);
        }
    };

    const themeDisplay = {
        light: { Icon: Sun, label: t("sidebar.themeParameter.light") },
        cherry: { Icon: Cherry, label: t("sidebar.themeParameter.cherry") },
        ocean: { Icon: Waves, label: t("sidebar.themeParameter.ocean") },
        forest: { Icon: TreePine, label: t("sidebar.themeParameter.forest") },
        pride: { Icon: Rainbow, label: t("sidebar.themeParameter.pride") },
        dark: { Icon: Moon, label: t("sidebar.themeParameter.dark") },
        oled: { Icon: MoonStar, label: t("sidebar.themeParameter.oled") },
        midnight: { Icon: Stars, label: t("sidebar.themeParameter.midnight") },
        plum: { Icon: Flower2, label: t("sidebar.themeParameter.plum") },
    } as const;

    const { Icon: ThemeIcon, label: themeLabel } =
        themeDisplay[theme] ?? themeDisplay.light;

    const [size, setSize] = useState<SizeOption>(readInitialSize);
    const [locale, setLocale] = useState<LocaleOption>(readInitialLocale);
    const [campus, setCampusState] = useState<Campus>(readCampus);
    const restaurantMenuEnabled = useRestaurantMenuEnabled();
    const extraTimeEnabled = useExtraTimeEnabled();
    const technicalDetailsEnabled = useTechnicalDetailsEnabled();
    const freeRoomsSuggestionsEnabled = useFreeRoomsSuggestionsEnabled();
    // findmyroom has no room on Châteauroux: the option would do nothing there.
    const showFreeRoomsSuggestions = FREE_ROOMS_CAMPUSES.includes(campus);

    const handleCampusChange = (value: string) => {
        if (!value) return;
        const newCampus = value as Campus;
        setCampusState(newCampus);
        setCampus(newCampus);
    };

    const handleRestaurantMenuToggle = (enabled: boolean) => {
        setRestaurantMenuEnabled(enabled);
    };

    const handleExtraTimeToggle = (enabled: boolean) => {
        setExtraTimeEnabled(enabled);
    };

    const handleTechnicalDetailsToggle = (enabled: boolean) => {
        setTechnicalDetailsEnabled(enabled);
    };

    const handleFreeRoomsSuggestionsToggle = (enabled: boolean) => {
        setFreeRoomsSuggestionsEnabled(enabled);
    };

    useEffect(() => {
        applyScale(size);
    }, [size]);

    useEffect(() => {
        applyLocale(locale);
    }, [locale]);

    const appearanceSelectors: SelectorSetting[] = [
        {
            icon: ThemeIcon,
            title: t("sidebar.themeParameter.title"),
            value: themeLabel,
            selectValue: theme,
            onValueChange: (value: string) =>
                value && setTheme(value as typeof theme),
            options: [
                {
                    value: "light",
                    label: t("sidebar.themeParameter.light"),
                },
                {
                    value: "cherry",
                    label: t("sidebar.themeParameter.cherry"),
                },
                {
                    value: "ocean",
                    label: t("sidebar.themeParameter.ocean"),
                },
                {
                    value: "forest",
                    label: t("sidebar.themeParameter.forest"),
                },
                {
                    value: "pride",
                    label: t("sidebar.themeParameter.pride"),
                },
                {
                    value: "dark",
                    label: t("sidebar.themeParameter.dark"),
                    separatorBefore: true,
                },
                {
                    value: "oled",
                    label: t("sidebar.themeParameter.oled"),
                },
                {
                    value: "midnight",
                    label: t("sidebar.themeParameter.midnight"),
                },
                {
                    value: "plum",
                    label: t("sidebar.themeParameter.plum"),
                },
            ],
        },
        {
            icon: Wallpaper,
            title: t("sidebar.backgroundParameter.title"),
            value: selectedBackgroundLabel,
            selectValue: background,
            onValueChange: handleBackgroundChange,
            options: BACKGROUND_OPTIONS.map((option) => ({
                value: option,
                label: t(`sidebar.backgroundParameter.${option}`),
            })),
        },
        {
            icon: ImageUpscale,
            title: t("sidebar.sizeParameter.title"),
            value:
                size === "petit"
                    ? t("sidebar.sizeParameter.small")
                    : size === "moyen"
                      ? t("sidebar.sizeParameter.medium")
                      : t("sidebar.sizeParameter.large"),
            selectValue: size,
            onValueChange: (v: string) => v && setSize(v as SizeOption),
            options: [
                {
                    value: "petit",
                    label: t("sidebar.sizeParameter.small"),
                },
                {
                    value: "moyen",
                    label: t("sidebar.sizeParameter.medium"),
                },
                {
                    value: "grand",
                    label: t("sidebar.sizeParameter.large"),
                },
            ],
        },
    ];

    const generalSelectors: SelectorSetting[] = [
        {
            icon: Languages,
            title: t("sidebar.languageParameter.title"),
            value:
                locale === "fr-FR"
                    ? t("sidebar.languageParameter.fr-FR")
                    : t("sidebar.languageParameter.en-US"),
            selectValue: locale,
            onValueChange: (v: string) => v && setLocale(v as LocaleOption),
            options: [
                {
                    value: "fr-FR",
                    label: t("sidebar.languageParameter.fr-FR"),
                },
                {
                    value: "en-US",
                    label: t("sidebar.languageParameter.en-US"),
                },
                {
                    value: "es-ES",
                    label: t("sidebar.languageParameter.es-ES"),
                },
            ],
        },
        {
            icon: School,
            title: t("sidebar.campusParameter.title"),
            value: t(`sidebar.campusParameter.${campus}`),
            selectValue: campus,
            onValueChange: handleCampusChange,
            options: CAMPUS_OPTIONS.map((option) => ({
                value: option,
                label: t(`sidebar.campusParameter.${option}`),
            })),
        },
    ];

    const renderSelector = (setting: SelectorSetting, index: number) => (
        <motion.div
            key={index}
            variants={fadeIn}
            className="flex items-center justify-between gap-4"
        >
            <div className="flex min-w-0 flex-1 items-center gap-3 [&_svg]:size-7!">
                <setting.icon className="h-5 w-5 shrink-0" />
                <div className="flex min-w-0 flex-col items-start">
                    <Label className="cursor-default text-left">
                        {setting.title}
                    </Label>
                    <span className="text-xs text-muted-foreground text-left">
                        {setting.value}
                    </span>
                </div>
            </div>
            <div className="flex shrink-0 justify-end">
                <Select
                    value={setting.selectValue}
                    onValueChange={setting.onValueChange}
                >
                    <SelectTrigger
                        className="h-8 w-[150px] justify-between rounded-md border border-border/50 px-2 text-xs focus:ring-0 focus:ring-offset-0"
                        aria-label={setting.title}
                    >
                        <SelectValue
                            placeholder={setting.title}
                            className="!items-end flex"
                        />
                    </SelectTrigger>
                    <SelectContent className="text-xs">
                        {setting.options.map((option) => (
                            <Fragment key={option.value}>
                                {option.separatorBefore && <SelectSeparator />}
                                <SelectItem value={option.value}>
                                    {option.label}
                                </SelectItem>
                            </Fragment>
                        ))}
                    </SelectContent>
                </Select>
            </div>
        </motion.div>
    );

    return (
        <motion.div
            className="space-y-4 pt-4 pb-4 lg:mx-auto lg:max-w-4xl"
            variants={staggerGroup}
            initial="hidden"
            animate="show"
        >
            <SectionTitle title={t("settingsPage.sections.general")} />
            {generalSelectors.map(renderSelector)}

            <motion.div
                variants={fadeIn}
                className="flex items-center justify-between gap-4"
            >
                <div className="flex min-w-0 flex-1 items-center gap-3 [&_svg]:size-7!">
                    <ShieldCheck className="h-5 w-5 shrink-0" />
                    <div className="flex min-w-0 flex-col items-start">
                        <Label className="cursor-default text-left">
                            {t("settingsPage.privacyRow.title")}
                        </Label>
                        <span className="text-xs text-muted-foreground text-left">
                            {t("settingsPage.privacyRow.description")}
                        </span>
                    </div>
                </div>
                <div className="flex shrink-0 justify-end">
                    <Button
                        variant="outline"
                        size="sm"
                        onClick={() => navigate("/privacy")}
                        aria-label={t("settingsPage.privacyRow.open")}
                    >
                        {t("settingsPage.privacyRow.open")}
                    </Button>
                </div>
            </motion.div>

            <motion.div variants={fadeIn}>
                <Separator />
            </motion.div>

            <SectionTitle title={t("settingsPage.sections.studentLife")} />

            <motion.div
                variants={fadeIn}
                className="flex items-center justify-between gap-4"
            >
                <div className="flex min-w-0 flex-1 items-center gap-3 [&_svg]:size-7!">
                    <UtensilsCrossed className="h-5 w-5 shrink-0" />
                    <div className="flex min-w-0 flex-col items-start">
                        <Label
                            htmlFor="restaurant-menu"
                            className="cursor-pointer text-left"
                        >
                            {t("sidebar.restaurantParameter.title")}
                        </Label>
                        <span className="text-xs text-muted-foreground text-left">
                            {restaurantMenuEnabled
                                ? t("sidebar.restaurantParameter.enabled")
                                : t("sidebar.restaurantParameter.disabled")}
                        </span>
                    </div>
                </div>
                <div className="flex shrink-0 justify-end">
                    <Switch
                        id="restaurant-menu"
                        checked={restaurantMenuEnabled}
                        onCheckedChange={handleRestaurantMenuToggle}
                        aria-label={t("sidebar.restaurantParameter.title")}
                    />
                </div>
            </motion.div>

            <motion.div
                variants={fadeIn}
                className="flex items-center justify-between gap-4"
            >
                <div className="flex min-w-0 flex-1 items-center gap-3 [&_svg]:size-7!">
                    <Hourglass className="h-5 w-5 shrink-0" />
                    <div className="flex min-w-0 flex-col items-start">
                        <Label
                            htmlFor="extra-time"
                            className="cursor-pointer text-left"
                        >
                            {t("sidebar.extraTimeParameter.title")}
                        </Label>
                        <span className="text-xs text-muted-foreground text-left">
                            {extraTimeEnabled
                                ? t("sidebar.extraTimeParameter.enabled")
                                : t("sidebar.extraTimeParameter.disabled")}
                        </span>
                    </div>
                </div>
                <div className="flex shrink-0 justify-end">
                    <Switch
                        id="extra-time"
                        checked={extraTimeEnabled}
                        onCheckedChange={handleExtraTimeToggle}
                        aria-label={t("sidebar.extraTimeParameter.title")}
                    />
                </div>
            </motion.div>

            {showFreeRoomsSuggestions && (
                <motion.div
                    variants={fadeIn}
                    className="flex items-center justify-between gap-4"
                >
                    <div className="flex min-w-0 flex-1 items-center gap-3 [&_svg]:size-7!">
                        <DoorOpen className="h-5 w-5 shrink-0" />
                        <div className="flex min-w-0 flex-col items-start">
                            <Label
                                htmlFor="free-rooms-suggestions"
                                className="cursor-pointer text-left"
                            >
                                {t("sidebar.freeRoomsParameter.title")}
                            </Label>
                            <span className="text-xs text-muted-foreground text-left">
                                {freeRoomsSuggestionsEnabled
                                    ? t("sidebar.freeRoomsParameter.enabled")
                                    : t("sidebar.freeRoomsParameter.disabled")}
                            </span>
                        </div>
                    </div>
                    <div className="flex shrink-0 justify-end">
                        <Switch
                            id="free-rooms-suggestions"
                            checked={freeRoomsSuggestionsEnabled}
                            onCheckedChange={handleFreeRoomsSuggestionsToggle}
                            aria-label={t("sidebar.freeRoomsParameter.title")}
                        />
                    </div>
                </motion.div>
            )}

            <motion.div variants={fadeIn}>
                <Separator />
            </motion.div>

            <SectionTitle title={t("settingsPage.sections.appearance")} />
            {appearanceSelectors.map(renderSelector)}

            <motion.div
                variants={fadeIn}
                className="flex items-center justify-between gap-4"
            >
                <div className="flex min-w-0 flex-1 items-center gap-3 [&_svg]:size-7!">
                    <Info className="h-5 w-5 shrink-0" />
                    <div className="flex min-w-0 flex-col items-start">
                        <Label
                            htmlFor="technical-details"
                            className="cursor-pointer text-left"
                        >
                            {t("sidebar.technicalDetailsParameter.title")}
                        </Label>
                        <span className="text-xs text-muted-foreground text-left">
                            {technicalDetailsEnabled
                                ? t("sidebar.technicalDetailsParameter.enabled")
                                : t(
                                      "sidebar.technicalDetailsParameter.disabled"
                                  )}
                        </span>
                    </div>
                </div>
                <div className="flex shrink-0 justify-end">
                    <Switch
                        id="technical-details"
                        checked={technicalDetailsEnabled}
                        onCheckedChange={handleTechnicalDetailsToggle}
                        aria-label={t(
                            "sidebar.technicalDetailsParameter.title"
                        )}
                    />
                </div>
            </motion.div>

            <motion.div variants={fadeIn}>
                <Separator />
            </motion.div>

            <motion.div
                variants={fadeIn}
                className="flex items-center justify-center gap-3 text-amber-500"
            >
                <TriangleAlert className="size-5 animate-pulse" />
                <h2 className="text-sm font-semibold uppercase tracking-wide">
                    {t("settingsPage.experimental")}
                </h2>
                <TriangleAlert className="size-5 animate-pulse" />
            </motion.div>

            <motion.div variants={fadeIn}>
                <p className="-mt-2 rounded-md border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-center text-xs font-medium text-amber-700 dark:text-amber-200">
                    {t("settingsPage.experimentalWarning")}
                </p>
            </motion.div>

            <motion.div
                variants={fadeIn}
                className="flex items-center justify-between gap-4"
            >
                <div className="flex min-w-0 flex-1 items-center gap-3 [&_svg]:size-7!">
                    <Dices className="h-5 w-5 shrink-0" />
                    <div className="flex min-w-0 flex-col items-start">
                        <Label className="cursor-default text-left">
                            {t("settingsPage.gradeRevealMode.title")}
                        </Label>
                        <span className="text-xs text-muted-foreground text-left">
                            {t(
                                `settingsPage.gradeRevealMode.${gradeRevealMode}`
                            )}
                        </span>
                    </div>
                </div>
                <div className="flex shrink-0 justify-end">
                    <Select
                        value={gradeRevealMode}
                        onValueChange={handleGradeRevealModeChange}
                    >
                        <SelectTrigger
                            className="h-8 w-[150px] justify-between rounded-md border border-border/50 px-2 text-xs focus:ring-0 focus:ring-offset-0"
                            aria-label={t("settingsPage.gradeRevealMode.title")}
                        >
                            <SelectValue
                                placeholder={t(
                                    "settingsPage.gradeRevealMode.title"
                                )}
                                className="!items-end flex"
                            />
                        </SelectTrigger>
                        <SelectContent className="text-xs">
                            {GRADE_REVEAL_MODES.map((mode) => (
                                <SelectItem key={mode} value={mode}>
                                    {t(`settingsPage.gradeRevealMode.${mode}`)}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>
            </motion.div>

        </motion.div>
    );
}
