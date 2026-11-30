"use client";

import { type RefObject, useCallback, useLayoutEffect, useRef } from "react";

/** Fit the amount before resorting to a separate row for its currency. */
export function useFittedAmount(
  inputRef: RefObject<HTMLInputElement | null>,
  displayValue: string,
  enabled: boolean,
) {
  const measured = useRef("");
  const measure = useCallback(() => {
    const input = inputRef.current;
    const row = input?.parentElement;
    const currency = input?.nextElementSibling;
    if (
      !input ||
      !row ||
      !row.clientWidth ||
      !(currency instanceof HTMLElement)
    )
      return;
    const style = getComputedStyle(input);
    const largest = 28;
    const inlineMinimum = 16;
    const key = JSON.stringify([
      input.value,
      input.placeholder,
      row.clientWidth,
      currency.offsetWidth,
      style.fontFamily,
      style.fontWeight,
      style.fontStyle,
      style.fontVariantNumeric,
      style.fontFeatureSettings,
      style.letterSpacing,
      style.paddingLeft,
      style.paddingRight,
    ]);
    if (measured.current === key) return;
    measured.current = key;
    const inset =
      (Number.parseFloat(style.paddingLeft) || 0) +
      (Number.parseFloat(style.paddingRight) || 0) +
      2;
    // Measure this one native field at its base size, including its real tabular
    // font features. Canvas digit estimates can undermeasure punctuation/figures.
    // The signature prevents our own font/row resize from repeating this work.
    delete row.dataset.amountWide;
    input.style.setProperty("--trade-amount-font-size", `${largest}px`);
    const inlineAvailable = input.clientWidth - inset;
    const width = input.scrollWidth;
    const fitsAtBase = width <= input.clientWidth;
    const wide = (width * inlineMinimum) / largest > inlineAvailable;
    if (wide) row.dataset.amountWide = "true";
    else delete row.dataset.amountWide;
    const available = wide ? row.clientWidth - inset : inlineAvailable;
    if (available <= 0) return;
    // An exact 18-decimal draft may still exceed a phone's full row at 16px.
    // Only that wide case may shrink further; rounded/preset values grow back.
    const smallest = wide ? 10 : inlineMinimum;
    let size = fitsAtBase
      ? largest
      : Math.max(
          smallest,
          Math.min(
            largest,
            Math.floor((available / Math.max(1, width)) * largest),
          ),
        );
    input.style.setProperty("--trade-amount-font-size", `${size}px`);
    // Pixel rounding/font hinting can leave a final one-pixel overflow.
    for (let attempt = 0; attempt < 2 && size > smallest; attempt++) {
      if (input.scrollWidth <= input.clientWidth) break;
      input.style.setProperty("--trade-amount-font-size", `${--size}px`);
    }
    // Native editing can retain its old horizontal offset after a shorter value
    // or preset replaces a long draft. Restore the start once all digits fit.
    if (input.scrollWidth <= input.clientWidth && input.scrollLeft !== 0)
      input.scrollLeft = 0;
  }, [inputRef]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: The native formatted value can change without changing input geometry.
  useLayoutEffect(() => {
    if (enabled) measure();
  }, [displayValue, enabled, measure]);
  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!enabled || !input) return;
    let active = true;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    });
    observer.observe(input);
    if (input.parentElement) observer.observe(input.parentElement);
    if (input.nextElementSibling instanceof HTMLElement)
      observer.observe(input.nextElementSibling);
    void document.fonts.ready.then(() => {
      if (active) {
        measured.current = "";
        measure();
      }
    });
    return () => {
      active = false;
      cancelAnimationFrame(frame);
      observer.disconnect();
      measured.current = "";
      input.style.removeProperty("--trade-amount-font-size");
      if (input.parentElement) delete input.parentElement.dataset.amountWide;
    };
  }, [enabled, inputRef, measure]);
}
