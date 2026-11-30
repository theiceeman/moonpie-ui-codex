"use client";

import { type RefObject, useCallback, useEffect, useRef } from "react";
import type { UseFormReturn } from "react-hook-form";
import { useToast } from "@/components/ui/toast";
import type { LaunchFormInput } from "@/lib/validations/token-schema";
import {
  captureLaunchDraft,
  clearLaunchDraft,
  isEmptyLaunchDraft,
  type LaunchDraftMode,
  type LaunchUnitDrafts,
  loadLaunchDraft,
  memoryLaunchDraft,
  type RestoredLaunchDraft,
  saveLaunchDraft,
} from "./launch-draft-storage";

type DraftForm = Pick<
  UseFormReturn<LaunchFormInput>,
  "getValues" | "reset" | "subscribe" | "formState"
>;

/** Only editable public form values/image persist; wallet and execution state do not. */
export function useLaunchDraft({
  mode,
  form,
  unitDrafts,
  onError,
}: {
  mode: LaunchDraftMode;
  form: DraftForm;
  unitDrafts?: RefObject<LaunchUnitDrafts>;
  onError?: (error: unknown) => void;
}) {
  const { toast } = useToast();
  const state = useRef({
    mutation: 0,
    restoring: false,
    loaded: false,
    pending: false,
    skip: false,
    observed: undefined as ReturnType<typeof captureLaunchDraft>,
  });
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const reported = useRef(false);
  const errorHandler = useRef(onError);
  errorHandler.current = onError;
  const report = useCallback(
    (error: unknown) => {
      if (reported.current) return;
      reported.current = true;
      if (errorHandler.current) errorHandler.current(error);
      else
        toast({
          id: `launch-draft-${mode}`,
          title: "Draft not saved on this device",
          description:
            "Your current form is still available. Browser storage may be full or disabled.",
          variant: "info",
        });
    },
    [mode, toast],
  );
  const flush = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = undefined;
    const current = state.current;
    if (!current.loaded || !current.pending || current.skip) return;
    current.pending = false;
    const captured = captureLaunchDraft(form.getValues(), unitDrafts?.current);
    if (!captured || captured.draft.mode !== mode) {
      report(new Error("Draft fields exceed local storage bounds."));
      return;
    }
    void saveLaunchDraft(captured.draft, captured.image).catch(report);
  }, [form, mode, report, unitDrafts]);
  const clearDraft = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = undefined;
    state.current.mutation += 1;
    state.current.pending = false;
    state.current.skip = true;
    if (unitDrafts) unitDrafts.current = {};
    state.current.observed = captureLaunchDraft(
      form.getValues(),
      unitDrafts?.current,
    );
    return clearLaunchDraft(mode).catch(report);
  }, [form, mode, report, unitDrafts]);

  useEffect(() => {
    let alive = true;
    const initialMutation = state.current.mutation;
    const initial = captureLaunchDraft(form.getValues(), unitDrafts?.current);
    state.current.observed ??= initial;
    const pristine =
      Boolean(initial && isEmptyLaunchDraft(initial.draft)) &&
      !form.formState.isDirty;
    const schedule = () => {
      if (state.current.restoring) return;
      const captured = captureLaunchDraft(
        form.getValues(),
        unitDrafts?.current,
      );
      const previous = state.current.observed;
      // RHF also notifies subscribers during registration/state updates. A
      // restored-but-unedited form must not become a pending save on cleanup.
      if (
        captured &&
        previous &&
        captured.image === previous.image &&
        JSON.stringify(captured.draft) === JSON.stringify(previous.draft)
      )
        return;
      state.current.observed = captured;
      state.current.mutation += 1;
      // Completing a launch clears persistence without resetting its success
      // screen. The later blank reset must not reactivate an unmount save.
      if (state.current.skip && captured && isEmptyLaunchDraft(captured.draft))
        return;
      state.current.pending = true;
      state.current.skip = false;
      clearTimeout(timer.current);
      if (state.current.loaded) timer.current = setTimeout(flush, 500);
    };
    const unsubscribe = form.subscribe({
      formState: { values: true },
      callback: schedule,
    });
    const restore = async () => {
      let saved: RestoredLaunchDraft | undefined;
      try {
        saved = await loadLaunchDraft(mode);
      } catch (error) {
        saved = memoryLaunchDraft(mode);
        report(error);
      }
      if (!alive) {
        if (state.current.pending) {
          state.current.loaded = true;
          flush();
        }
        return;
      }
      if (
        saved &&
        pristine &&
        state.current.mutation === initialMutation &&
        initialMutation === 0
      ) {
        state.current.restoring = true;
        if (unitDrafts) unitDrafts.current = { ...saved.unitDrafts };
        form.reset(saved.values, { keepDefaultValues: true });
        state.current.observed = captureLaunchDraft(
          form.getValues(),
          unitDrafts?.current,
        );
        state.current.restoring = false;
      }
      state.current.loaded = true;
      if (state.current.pending) timer.current = setTimeout(flush, 500);
    };
    void restore();
    const hidden = () => {
      if (document.visibilityState === "hidden") flush();
    };
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", flush);
    return () => {
      alive = false;
      unsubscribe();
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", flush);
      flush();
      clearTimeout(timer.current);
    };
  }, [flush, form, mode, report, unitDrafts]);

  return { clearDraft };
}
