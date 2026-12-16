import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { isWeekend } from "date-fns";
import {
    Apple,
    Beef,
    CakeSlice,
    Carrot,
    ChevronDown,
    CookingPot,
    CupSoda,
    Drumstick,
    ExternalLink,
    Fish,
    Globe,
    LucideIcon,
    Milk,
    Salad,
    Sandwich,
    Soup,
    Utensils,
    UtensilsCrossed,
    Wheat,
} from "lucide-react";
import { useTranslation } from "react-i18next";

import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
    Drawer,
    DrawerContent,
    DrawerDescription,
    DrawerFooter,
    DrawerHeader,
    DrawerTitle,
} from "@/components/ui/drawer";
import { fetchCastelRuMenu, fetchDailyMenu } from "@/lib/api/lacatho";
import { RestaurantMenu } from "@/types/data";
import { RESTAURANT_CAMPUSES, useCampus } from "@/lib/utils/campus";
import { useRestaurantMenuEnabled } from "@/lib/utils/restaurant-menu";
import { useIsDesktop } from "@/hooks/use-desktop";
import { EASE, fadeIn, staggerGroup } from "@/lib/motion";

const containerVariants = staggerGroup;
const itemVariants = fadeIn;

// food-corner : fast-food (nuggets, samoussas, frites)
// globe-trotter : cuisine du monde (couscous…)
// green : healthy (purée, poulet, poisson, légumes)
// tradi : pâtes sauce au choix
// sandwicherie : sandwichs / ciabattas
const RESTAURANT_ICONS: Record<string, LucideIcon> = {
    "food-corner": Drumstick,
    "globe-trotter": Globe,
    green: Salad,
    tradi: Wheat,
    sandwicherie: Sandwich,
};

// Icône par type de section du menu (entrées, plat, dessert…).
const SECTION_ICON_KEYWORDS: Array<[string, LucideIcon]> = [
    ["salade", Salad],
    ["crudite", Salad],
    ["soupe", Soup],
    ["potage", Soup],
    ["veloute", Soup],
    ["entree", Salad],
    ["poisson", Fish],
    ["grill", Beef],
    ["viande", Beef],
    ["pizza", CookingPot],
    ["pates", CookingPot],
    ["plat", Beef],
    ["garniture", Carrot],
    ["accompagn", Carrot],
    ["legume", Carrot],
    ["feculent", Carrot],
    ["sandwich", Sandwich],
    ["burger", Sandwich],
    ["dessert", CakeSlice],
    ["patisserie", CakeSlice],
    ["gateau", CakeSlice],
    ["laitage", Milk],
    ["laitance", Milk],
    ["yaourt", Milk],
    ["fromage", Milk],
    ["fromage blanc", Milk],
    ["fruit", Apple],
    ["compote", Apple],
    ["boisson", CupSoda],
    ["pain", Wheat],
];

const normalizeTitle = (s: string) =>
    s
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase();

function getSectionIcon(title: string): LucideIcon {
    const normalized = normalizeTitle(title);
    for (const [keyword, Icon] of SECTION_ICON_KEYWORDS) {
        if (normalized.includes(keyword)) return Icon;
    }
    return UtensilsCrossed;
}

export function RestaurantsSection() {
    const { t } = useTranslation();
    const campus = useCampus();
    const menuEnabled = useRestaurantMenuEnabled();
    const hasRestaurant = RESTAURANT_CAMPUSES.includes(campus);
    const { data } = useQuery({
        queryKey:
            campus === "chateauroux" ? ["castelRuMenu"] : ["dailyMenu"],
        queryFn:
            campus === "chateauroux" ? fetchCastelRuMenu : fetchDailyMenu,
        enabled: menuEnabled && hasRestaurant,
        staleTime: 1000 * 60 * 30, // 30 min frais
        gcTime: 1000 * 60 * 60 * 24, // 24h cache
        placeholderData: (previousData) => previousData,
    });

    const [selected, setSelected] = useState<RestaurantMenu | null>(null);
    const [isDrawerOpen, setIsDrawerOpen] = useState(false);
    // Collapsed by default: the RU menu is a once-a-day detail, the home page
    // stays focused on the day's classes.
    const [expanded, setExpanded] = useState(false);
    // PC has the room for it and no thumb to tap: the menu is always unfolded
    // there, which also removes the toggle below.
    const isDesktop = useIsDesktop();
    const open = expanded || isDesktop;

    // Désactivé depuis les réglages, campus sans RU couvert par l'app
    // (Bordeaux), API pas encore à jour / injoignable, ou week-end : le RU ne
    // sert pas de menu du jour le samedi ni le dimanche.
    if (!menuEnabled || !hasRestaurant || isWeekend(new Date()) || !data) {
        return null;
    }
    // Lien vers la source du menu (PDF pour Lille, page Crous pour Châteauroux).
    const sourceLabel =
        campus === "chateauroux"
            ? t("homePage.restaurants.openCastelRu")
            : t("homePage.restaurants.openPdf");

    const handleClick = (restaurant: RestaurantMenu) => {
        setSelected(restaurant);
        setIsDrawerOpen(true);
    };

    // `mb-5` + le `pb-3` de la grille (voir plus bas) = l'ancien `mb-8` : les
    // 12px rendus à l'ombre ne décalent donc pas la suite de la page.
    return (
        <motion.section className="mb-5" variants={containerVariants}>
            {/* PC: always unfolded, so there is nothing to toggle and no
                chevron to point anywhere — the title alone. */}
            {isDesktop ? (
                <motion.h2
                    variants={itemVariants}
                    className="text-2xl font-bold text-mauria-purple dark:text-white"
                >
                    {t("homePage.restaurants.title")}
                </motion.h2>
            ) : (
                <motion.button
                    variants={itemVariants}
                    type="button"
                    aria-expanded={expanded}
                    onClick={() => setExpanded((v) => !v)}
                    className="flex w-full cursor-pointer items-center justify-between gap-2 text-left"
                >
                    <span className="text-2xl font-bold text-mauria-purple dark:text-white">
                        {t("homePage.restaurants.title")}
                    </span>
                    <ChevronDown
                        className={`h-5 w-5 shrink-0 text-mauria-purple transition-transform duration-200 dark:text-white ${expanded ? "rotate-180" : ""}`}
                    />
                </motion.button>
            )}

            <AnimatePresence initial={false}>
                {open && (
                    <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.3, ease: EASE }}
                        className="overflow-hidden"
                    >
                        {/* `overflow-hidden` est imposé par l'animation de
                            hauteur et couperait le bas de l'ombre des cartes
                            (~10px) : le padding la rend à l'intérieur de la
                            zone de clip. */}
                        <div className="mt-4 grid gap-3 pb-3 grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))]">
                            {data.restaurants.map((restaurant) => {
                                const Icon =
                                    RESTAURANT_ICONS[restaurant.id] ?? Utensils;
                                return (
                                    <Card
                                        key={restaurant.id}
                                        onClick={() => handleClick(restaurant)}
                                        className="flex cursor-pointer items-center gap-3 border-none bg-white p-4 shadow-md transition-transform duration-150 hover:-translate-y-0.5 dark:bg-mauria-card"
                                    >
                                        <Icon className="h-5 w-5 shrink-0 text-mauria-purple dark:text-mauria-accent" />
                                        <span className="text-sm font-semibold leading-tight text-foreground">
                                            {restaurant.name}
                                        </span>
                                    </Card>
                                );
                            })}
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            <Drawer open={isDrawerOpen} onOpenChange={setIsDrawerOpen}>
                <DrawerContent className="mx-auto w-full max-w-[960px] bg-card max-h-[85dvh]">
                    {selected && (
                        <>
                            <DrawerHeader className="shrink-0 border-b border-border px-6 pt-6 pb-3 text-left">
                                <DrawerTitle className="text-xl font-semibold">
                                    {selected.name}
                                </DrawerTitle>
                                {data.date && (
                                    <DrawerDescription className="first-letter:uppercase">
                                        {t("homePage.restaurants.menuOf", {
                                            date: data.date,
                                        })}
                                    </DrawerDescription>
                                )}
                            </DrawerHeader>

                            <div className="grid flex-1 min-h-0 grid-cols-1 gap-x-6 gap-y-4 overflow-y-auto overscroll-contain touch-pan-y px-6 pt-4 pb-6 sm:grid-cols-2 lg:grid-cols-4">
                                {selected.sections.length === 0 && (
                                    <p className="col-span-full text-muted-foreground">
                                        {t("homePage.restaurants.unavailable")}
                                    </p>
                                )}
                                {selected.sections.map((section) => {
                                    const SectionIcon = getSectionIcon(
                                        section.title
                                    );
                                    return (
                                        <div key={section.title}>
                                            <h3 className="mb-1.5 flex items-center gap-1.5 text-sm font-bold uppercase tracking-wide text-mauria-purple dark:text-mauria-accent">
                                                <SectionIcon className="h-4 w-4 shrink-0" />
                                                {section.title}
                                            </h3>
                                            <ul className="space-y-1">
                                                {section.items.map(
                                                    (item, i) => (
                                                        <li
                                                            key={`${section.title}-${i}`}
                                                            className="text-sm text-foreground"
                                                        >
                                                            {item}
                                                        </li>
                                                    )
                                                )}
                                            </ul>
                                        </div>
                                    );
                                })}
                            </div>

                            <DrawerFooter className="shrink-0 border-t border-border px-6 pt-4 pb-4">
                                <Button
                                    variant="outline"
                                    asChild
                                    className="w-full bg-transparent"
                                >
                                    <a
                                        href={data.pdfUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                    >
                                        <ExternalLink className="mr-2 h-4 w-4" />
                                        {sourceLabel}
                                    </a>
                                </Button>
                            </DrawerFooter>
                        </>
                    )}
                </DrawerContent>
            </Drawer>
        </motion.section>
    );
}
