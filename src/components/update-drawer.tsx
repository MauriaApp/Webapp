"use client";

import { CodeXml, Eye } from "lucide-react";
import {
    Drawer,
    DrawerContent,
    DrawerHeader,
    DrawerTitle,
    DrawerFooter,
    DrawerClose,
} from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import { formatUpdateContentList } from "@/lib/utils/updates";
import { UpdateItem } from "@/components/update-item";
import { UpdatesEntry } from "@/types/data";
import { useTranslation } from "react-i18next";

export function UpdateDrawer({
    update,
    open,
    onOpenChange,
}: {
    update: UpdatesEntry;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) {
    const { t } = useTranslation();

    return (
        <Drawer open={open} onOpenChange={onOpenChange}>
            <DrawerContent className="p-0 pb-safe max-h-[85vh] flex flex-col overflow-hidden">
                <div className="sticky top-0 z-10 bg-background/95 supports-backdrop-filter:bg-background/60 border-b">
                    <DrawerHeader className="px-6 pt-6 pb-3 items-center text-center">
                        <DrawerTitle className="flex items-center justify-center gap-2">
                            {t("update.somethingNew")}
                        </DrawerTitle>
                        <div className="mb-3 flex flex-col items-center gap-3 text-sm text-muted-foreground">
                            <p>
                                {t("update.seeEnhancements")} {update.version}
                            </p>
                            <Badge variant="secondary">{update.date}</Badge>
                        </div>
                    </DrawerHeader>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto px-6 py-4 touch-pan-y [-webkit-overflow-scrolling:touch]">
                    <section>
                        <div className="flex items-center gap-3 text-muted-foreground">
                            <Eye className="size-4 shrink-0" />
                            <h3 className="text-xs font-semibold uppercase tracking-wide">
                                {t("update.visualImprovements")}
                            </h3>
                        </div>
                        <ul className="mt-2 space-y-1 text-sm">
                            {formatUpdateContentList(
                                update.contentVisu ?? ""
                            ).map((item, i) => (
                                <UpdateItem key={i} text={item} />
                            ))}
                        </ul>
                    </section>

                    <Separator className="my-4" />

                    <section>
                        <div className="flex items-center gap-3 text-muted-foreground">
                            <CodeXml className="size-4 shrink-0" />
                            <h3 className="text-xs font-semibold uppercase tracking-wide">
                                {t("update.technicalImprovements")}
                            </h3>
                        </div>
                        <ul className="mt-2 space-y-1 text-sm">
                            {formatUpdateContentList(
                                update.contentDev ?? ""
                            ).map((item, i) => (
                                <UpdateItem key={i} text={item} />
                            ))}
                        </ul>
                    </section>
                </div>

                <DrawerFooter className="px-6 pb-safe-offset-6 border-t">
                    <DrawerClose asChild>
                        <Button>{t("update.discardButton")}</Button>
                    </DrawerClose>
                </DrawerFooter>
            </DrawerContent>
        </Drawer>
    );
}
