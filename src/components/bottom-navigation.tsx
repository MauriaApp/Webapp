"use client";

import {
    Home,
    Calendar,
    GraduationCap,
    ListChecksIcon,
} from "lucide-react";
import { JuniaLearningLogo } from "@/components/platform-logos";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils/cn";
import { useNavigate, useLocation } from "react-router";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/components/theme-provider";

export default function BottomNavigation() {
    const navigate = useNavigate();
    const { t } = useTranslation();
    const location = useLocation();
    const pathname = location.pathname;
    const { theme } = useTheme();
    const hoverWhite = theme === "dark" || theme === "oled";
    const hoverTextClass = hoverWhite
        ? "group-hover:text-white"
        : "group-hover:text-mauria-purple";

    const items = [
        {
            id: "home",
            icon: Home,
            path: "/",
            label: t("bottomNavigation.home"),
        },
        {
            id: "calendar",
            icon: Calendar,
            path: "/planning",
            label: t("bottomNavigation.schedule"),
        },
        {
            id: "agenda",
            icon: ListChecksIcon,
            path: "/agenda",
            label: t("bottomNavigation.agenda"),
        },
        {
            id: "learning",
            icon: JuniaLearningLogo,
            path: "/learning",
            label: t("bottomNavigation.learning"),
        },
        {
            id: "education",
            icon: GraduationCap,
            path: "/grades",
            label: t("bottomNavigation.grades"),
        },
    ];

    const getActive = () => {
        if (pathname === "/") return "home";
        if (pathname === "/planning") return "calendar";
        if (pathname === "/grades") return "education";
        if (pathname === "/agenda") return "agenda";
        if (pathname === "/learning") return "learning";
        return "home";
    };

    const active = getActive();

    return (
        <div className="fixed z-20 bottom-0 left-0 right-0 bg-mauria-bg dark:bg-mauria-purple oled:bg-black flex w-full justify-between pb-safe-offset-4 pt-0 border-t border-mauria-border oled:border-neutral-900">
            {items.map((item) => {
                const isActive = active === item.id;

                return (
                    <Button
                        key={item.id}
                        variant="ghost"
                        className={cn(
                            "group flex h-auto flex-1 flex-col items-center gap-1 rounded-full px-4 pb-2 pt-2 text-[0.7rem] font-medium transition-colors hover:bg-transparent focus-visible:ring-0 focus-visible:ring-offset-0 [&_svg]:size-6 min-w-0",
                            isActive
                                ? "text-mauria-purple dark:text-white oled:text-gray-100"
                                : "text-gray-400 dark:text-gray-500 oled:text-gray-500"
                        )}
                        onClick={() => navigate(item.path)}
                        aria-current={isActive ? "page" : undefined}
                    >
                        <span className="relative flex items-center justify-center px-4 py-1">
                            <span
                                className={cn(
                                    "absolute inset-0 rounded-full transition-colors duration-200",
                                    isActive
                                        ? "bg-mauria-purple/10 dark:bg-white/10 oled:bg-white/10"
                                        : "bg-transparent group-hover:bg-mauria-purple/10 dark:group-hover:bg-white/10 oled:group-hover:bg-white/10"
                                )}
                            />
                            <item.icon
                                className={cn(
                                    "relative z-10 transition-colors",
                                    hoverTextClass
                                )}
                            />
                        </span>
                        <span
                            className={cn(
                                "leading-none text-inherit transition-colors",
                                hoverTextClass
                            )}
                        >
                            {item.label}
                        </span>
                    </Button>
                );
            })}
        </div>
    );
}
