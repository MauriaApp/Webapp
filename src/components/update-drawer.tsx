"use client";

import { CodeXml, Eye } from "lucide-react";
import {
    Drawer,
    DrawerContent,
    DrawerDescription,
    DrawerHeader,
    DrawerTitle,
    DrawerFooter,
    DrawerClose,
} from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { formatUpdateContentList } from "@/lib/utils/updates";
import { UpdateItem } from "@/components/update-item";
import { UpdatesEntry } from "@/types/data";
import { useTranslation } from "react-i18next";

export function UpdateDrawer({
    update,
    open,
    onOpenChange,
    showDismissButton = true,
}: {
    update: UpdatesEntry;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /**
     * Only the automatic popup needs an acknowledgement: opening an update
     * from the changelog list is already a deliberate choice.
     */
    showDismissButton?: boolean;
}) {
    const { t } = useTranslation();

    return (
        <Drawer open={open} onOpenChange={onOpenChange}>
            <DrawerContent className="mx-auto w-full max-w-[960px] bg-card max-h-[85dvh]">
                <DrawerHeader className="shrink-0 border-b border-border px-6 pt-6 pb-3 text-left">
                    <DrawerTitle className="text-xl font-semibold">
                        {t("update.somethingNew")}
                    </DrawerTitle>
                    <DrawerDescription className="mt-1">
                        {t("update.updatedOn", { date: update.date })}
                    </DrawerDescription>
                </DrawerHeader>

                <div className="flex-1 min-h-0 space-y-4 overflow-y-auto overscroll-contain touch-pan-y px-6 pt-4 pb-6">
                    <section>
                        <div className="flex items-center gap-3 text-muted-foreground">
                            <Eye className="size-4 shrink-0" />
                            <h3 className="text-xs font-semibold uppercase tracking-wide">
                                {t("update.visualImprovements")}
                            </h3>
                        </div>
                        <ul className="mt-2 space-y-2 text-sm">
                            {formatUpdateContentList(
                                update.contentVisu ?? ""
                            ).map((item, i) => (
                                <UpdateItem key={i} text={item} />
                            ))}
                        </ul>
                    </section>

                    <Separator />

                    <section>
                        <div className="flex items-center gap-3 text-muted-foreground">
                            <CodeXml className="size-4 shrink-0" />
                            <h3 className="text-xs font-semibold uppercase tracking-wide">
                                {t("update.technicalImprovements")}
                            </h3>
                        </div>
                        <ul className="mt-2 space-y-2 text-sm">
                            {formatUpdateContentList(
                                update.contentDev ?? ""
                            ).map((item, i) => (
                                <UpdateItem key={i} text={item} />
                            ))}
                        </ul>
                    </section>
                </div>

                {showDismissButton && (
                    <DrawerFooter className="shrink-0 border-t border-border px-6 pt-4 pb-4">
                        <DrawerClose asChild>
                            <Button>{t("update.discardButton")}</Button>
                        </DrawerClose>
                    </DrawerFooter>
                )}
            </DrawerContent>
        </Drawer>
    );
}
