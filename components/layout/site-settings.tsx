"use client";

import {
  Global,
  Monitor,
  Moon,
  Settings,
  Sun,
} from "@solar-icons/react-perf/BoldDuotone";
import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { OverlayCloseButton } from "@/components/ui/overlay-close-button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useMediaQuery } from "@/hooks/use-media-query";
import { LanguageStatus } from "./language-status";
import {
  type Locale,
  localeNames,
  locales,
  useLocale,
} from "./locale-provider";
import { useTheme } from "./theme-provider";

export default function SiteSettings() {
  const { theme, setTheme } = useTheme();
  const { preference, setLocale, t } = useLocale();
  const mobile = useMediaQuery("(max-width: 767px)");
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const id = useId();
  const themes = [
    { value: "dark", name: "Dark", Icon: Moon },
    { value: "light", name: "Light", Icon: Sun },
    { value: "system", name: "System", Icon: Monitor },
  ] as const;
  if (mobile)
    return (
      <Dialog onOpenChange={setOpen} open={open}>
        <Tooltip>
          <TooltipTrigger
            delay={300}
            render={
              <DialogTrigger
                render={
                  <Button
                    aria-label={t("Site settings")}
                    className="rounded-full border border-border"
                    ref={triggerRef}
                    size="icon"
                    variant="ghost"
                  />
                }
              />
            }
          >
            <Settings aria-hidden="true" className="size-5" />
          </TooltipTrigger>
          <TooltipContent sideOffset={7}>{t("Site settings")}</TooltipContent>
        </Tooltip>
        <DialogContent
          className="flex min-h-0 flex-col border border-border bg-card text-card-foreground"
          finalFocus={triggerRef}
          mobileSheet
        >
          <div
            aria-hidden="true"
            className="mx-auto mt-3 h-1 w-9 shrink-0 rounded-full bg-foreground/25"
          />

          <div className="flex shrink-0 items-center justify-between gap-3 px-5 pt-5 pb-4">
            <DialogTitle className="font-semibold text-lg">
              {t("Site settings")}
            </DialogTitle>
            <DialogClose
              render={
                <OverlayCloseButton aria-label={t("Close site settings")} />
              }
            />
          </div>
          <DialogDescription className="sr-only">
            {t("Choose your appearance and language.")}
          </DialogDescription>
          <div className="min-h-0 overflow-y-auto overscroll-contain px-5 pb-[max(24px,env(safe-area-inset-bottom))]">
            <fieldset>
              <legend className="mb-3 font-medium text-[13px] text-muted-foreground">
                {t("Appearance")}
              </legend>
              <div className="grid grid-cols-3 gap-2">
                {themes.map(({ value, name, Icon }) => (
                  <label
                    className="relative flex min-h-16 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-border bg-background p-3 text-[13px] transition-colors has-checked:border-primary has-checked:bg-primary/10 has-focus-visible:outline-2 has-focus-visible:outline-primary"
                    key={value}
                  >
                    <input
                      checked={theme === value}
                      className="sr-only"
                      name={`${id}-appearance`}
                      onChange={() => setTheme(value)}
                      type="radio"
                      value={value}
                    />

                    <Icon aria-hidden="true" className="size-5" />
                    {t(name)}
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset className="mt-6">
              <legend className="mb-3 flex items-center gap-2 font-medium text-[13px] text-muted-foreground">
                <Global aria-hidden="true" className="size-4" /> {t("Language")}
              </legend>
              <div className="flex flex-col gap-1 rounded-2xl border border-border bg-background p-2">
                {(["auto", ...locales] as const).map((value) => (
                  <label
                    className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl px-3 text-[13px] transition-colors has-checked:bg-primary/10 has-focus-visible:outline-2 has-focus-visible:outline-primary"
                    key={value}
                  >
                    {value === "auto"
                      ? t("Browser language")
                      : localeNames[value]}
                    <input
                      checked={preference === value}
                      className="peer sr-only"
                      name={`${id}-language`}
                      onChange={() => setLocale(value)}
                      type="radio"
                      value={value}
                    />

                    <span
                      aria-hidden="true"
                      className="flex size-4 items-center justify-center rounded-full border border-border peer-checked:border-primary peer-checked:bg-primary peer-checked:after:size-1.5 peer-checked:after:rounded-full peer-checked:after:bg-primary-foreground"
                    />
                  </label>
                ))}
              </div>
              <LanguageStatus />
            </fieldset>
          </div>
        </DialogContent>
      </Dialog>
    );

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger
          delay={300}
          render={
            <DropdownMenuTrigger
              render={
                <Button
                  aria-label={t("Site settings")}
                  className="rounded-full border border-border"
                  size="icon"
                  variant="ghost"
                />
              }
            />
          }
        >
          <Settings aria-hidden="true" className="size-5" />
        </TooltipTrigger>
        <TooltipContent sideOffset={7}>{t("Site settings")}</TooltipContent>
      </Tooltip>
      <DropdownMenuContent
        align="end"
        className="w-56 border border-border p-2"
        surface="panel"
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel className="px-2 py-2">
            {t("Appearance")}
          </DropdownMenuLabel>
          <DropdownMenuRadioGroup
            onValueChange={(value) => {
              if (value === "dark" || value === "light" || value === "system")
                setTheme(value);
            }}
            value={theme}
          >
            <DropdownMenuRadioItem value="dark">
              <Moon className="size-4" /> {t("Dark")}
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="light">
              <Sun className="size-4" /> {t("Light")}
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="system">
              <Monitor className="size-4" /> {t("System")}
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex items-center gap-2 px-2 py-2">
            <Global className="size-4" /> {t("Language")}
          </DropdownMenuLabel>
          <DropdownMenuRadioGroup
            onValueChange={(value) => {
              if (value === "auto" || locales.includes(value as Locale))
                setLocale(value as Locale | "auto");
            }}
            value={preference}
          >
            {(["auto", ...locales] as const).map((value) => (
              <DropdownMenuRadioItem
                closeOnClick={false}
                key={value}
                value={value}
              >
                {value === "auto" ? t("Browser language") : localeNames[value]}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          <LanguageStatus />
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
