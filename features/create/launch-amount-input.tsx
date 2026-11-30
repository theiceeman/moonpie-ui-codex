"use client";

import type { ComponentProps, Ref } from "react";
import { NumericFormat } from "react-number-format";
import { FieldNumberInput } from "@/components/ui/field";
import { tradeAmountFromInputChange } from "@/lib/trade-amount-input";

/** Group the displayed input while the form keeps every unformatted decimal digit. */
export function LaunchAmountInput({
  value,
  onRawValueChange,
  inputRef,
  ...props
}: Omit<
  ComponentProps<typeof FieldNumberInput>,
  "value" | "defaultValue" | "onChange" | "type" | "ref"
> & {
  value: string;
  onRawValueChange: (value: string) => void;
  inputRef?: Ref<HTMLInputElement>;
}) {
  return (
    <NumericFormat
      {...props}
      allowedDecimalSeparators={["."]}
      allowLeadingZeros
      allowNegative={false}
      customInput={FieldNumberInput}
      decimalSeparator="."
      getInputRef={inputRef}
      isAllowed={({ value: next }) => next.length <= 512}
      onValueChange={(next, source) => {
        const raw = tradeAmountFromInputChange(next.value, {
          source: source.source,
          eventType: source.event?.type,
        });
        if (raw !== undefined) onRawValueChange(raw);
      }}
      thousandSeparator=","
      type="text"
      value={value}
      valueIsNumericString
    />
  );
}
