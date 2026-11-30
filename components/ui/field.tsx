"use client";

import { CloseCircle, GalleryAdd } from "@solar-icons/react-perf/BoldDuotone";
import {
  type ComponentProps,
  type ReactNode,
  type Ref,
  useEffect,
  useId,
  useState,
} from "react";
import ImageComponent from "@/components/image-component";
import { useLocale } from "@/components/layout/locale-provider";
import { cn } from "@/lib/utils";
import {
  TOKEN_IMAGE_ACCEPT,
  tokenImageSchema,
} from "@/lib/validations/token-schema";
import styles from "./field.module.css";
import { Input } from "./input";
import { Textarea } from "./textarea";

interface FieldMeta {
  id: string;
  label?: string;
  optional?: boolean;
  hint?: string;
  error?: string;
}

function FieldLabel({ id, label, optional, hint }: FieldMeta) {
  const { t: tr } = useLocale();

  return (
    <>
      <label
        className="font-medium text-card-foreground text-sm tracking-normal"
        htmlFor={id}
      >
        {label === undefined ? undefined : tr(label)}
        {optional && (
          <span className="ml-1.5 font-normal text-muted-foreground text-xs">
            {tr("Optional")}
          </span>
        )}
      </label>
      {hint && (
        <p
          className="-mt-1 mb-1 text-muted-foreground text-xs leading-relaxed"
          id={`${id}-hint`}
        >
          {tr(hint)}
        </p>
      )}
    </>
  );
}

function FieldError({ id, error }: Pick<FieldMeta, "id" | "error">) {
  const { t: tr } = useLocale();

  return error ? (
    <p className="text-destructive text-sm" id={`${id}-error`} role="alert">
      {tr(error)}
    </p>
  ) : null;
}

function describedBy({ id, hint, error }: FieldMeta) {
  return (
    [hint ? `${id}-hint` : "", error ? `${id}-error` : ""]
      .filter(Boolean)
      .join(" ") || undefined
  );
}

export function FieldInput({
  id,
  label,
  optional,
  hint,
  error,
  className,
  hintPlacement = "above",
  ...props
}: ComponentProps<"input"> &
  FieldMeta & { hintPlacement?: "above" | "below" }) {
  const { t: tr } = useLocale();

  const meta = { id, label, optional, hint, error };
  return (
    <div className={cn("flex min-w-0 flex-col gap-2", styles.field)}>
      <FieldLabel
        {...meta}
        hint={hintPlacement === "above" ? hint : undefined}
      />

      <Input
        {...props}
        aria-describedby={describedBy(meta)}
        aria-invalid={Boolean(error)}
        className={cn(
          "h-11 w-full rounded-full border border-border bg-input/10 px-4 py-2 font-normal text-card-foreground text-sm placeholder:text-muted-foreground",
          className,
        )}
        id={id}
        nativeInput
      />

      {hint && hintPlacement === "below" && (
        <p
          className="text-muted-foreground text-xs leading-relaxed"
          id={`${id}-hint`}
        >
          {tr(hint)}
        </p>
      )}
      <FieldError error={error} id={id} />
    </div>
  );
}

export function FieldArea({
  id,
  label,
  optional,
  hint,
  error,
  colSpan,
  className,
  ...props
}: ComponentProps<"textarea"> & FieldMeta & { colSpan?: string }) {
  const meta = { id, label, optional, hint, error };
  return (
    <div className={cn("flex min-w-0 flex-col gap-2", styles.field, colSpan)}>
      <FieldLabel {...meta} />
      <Textarea
        {...props}
        aria-describedby={describedBy(meta)}
        aria-invalid={Boolean(error)}
        className={cn(
          "m-0 min-h-[100px] w-full rounded-2xl border border-border bg-input/10 px-4 py-3 font-normal text-card-foreground text-sm placeholder:text-muted-foreground",
          className,
        )}
        id={id}
      />

      <FieldError error={error} id={id} />
    </div>
  );
}

export function FieldNumberInput({
  id,
  label,
  optional,
  hint,
  error,
  className,
  currencyLabel = "xRWA",
  currencyIcon = "/assets/icons/xRwa.png",
  currencyControl,
  ...props
}: ComponentProps<"input"> &
  FieldMeta & {
    currencyLabel?: string;
    currencyIcon?: string;
    currencyControl?: ReactNode;
  }) {
  const meta = { id, label, optional, hint, error };
  return (
    <div className={cn("mb-0 flex w-full flex-col gap-2", styles.field)}>
      <FieldLabel {...meta} />
      <div className="relative">
        <Input
          {...props}
          aria-describedby={[describedBy(meta), `${id}-currency`]
            .filter(Boolean)
            .join(" ")}
          aria-invalid={Boolean(error)}
          className={cn(
            "h-14 rounded-2xl px-4 py-3 pr-24 font-semibold text-base",
            className,
          )}
          id={id}
          nativeInput
        />

        <span
          className={cn(
            "absolute inset-e-3 inset-y-3 flex items-center justify-center gap-1.5 rounded-full bg-secondary font-medium text-secondary-foreground text-xs tracking-normal",
            styles.control,
            currencyControl ? "px-0" : "pointer-events-none px-2",
          )}
          id={`${id}-currency`}
        >
          {currencyControl ?? (
            <>
              {currencyLabel}
              <ImageComponent
                alt=""
                className="size-5 shrink-0 object-contain"
                height={20}
                src={currencyIcon}
                width={20}
              />
            </>
          )}
        </span>
      </div>
      <FieldError error={error} id={id} />
    </div>
  );
}

interface FieldFileUploadProps extends FieldMeta {
  disabled?: boolean;
  size?: "default" | "compact";
  hintPosition?: "above" | "below" | "inside";
  showFileName?: boolean;
  className?: string;
  value?: File | null;
  inputRef?: Ref<HTMLInputElement>;
  onBlur?: () => void;
  onFileChange: (file: File | undefined) => void;
}

export function FieldFileUpload({
  id,
  label,
  hint,
  error,
  size = "default",
  hintPosition = "above",
  showFileName = true,
  disabled = false,
  className,
  value,
  inputRef,
  onBlur,
  onFileChange,
}: FieldFileUploadProps) {
  const { t: tr } = useLocale();

  const [preview, setPreview] = useState<string>();
  const [uploadError, setUploadError] = useState<string>();
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    if (!value) {
      setPreview(undefined);
      return;
    }
    setUploadError(undefined);
    const url = URL.createObjectURL(value);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [value]);
  const message = uploadError || error;
  const meta = { id, label, hint, error: message };
  function choose(file: File | undefined) {
    if (disabled) return;
    const result = tokenImageSchema.safeParse(file);
    setUploadError(
      result.success ? undefined : result.error.issues[0]?.message,
    );
    onFileChange(result.success ? result.data : undefined);
  }
  return (
    <div className={cn("flex min-w-0 flex-col gap-2", styles.field, className)}>
      <FieldLabel
        {...meta}
        hint={hintPosition === "above" ? hint : undefined}
      />

      <fieldset
        className={cn("relative", size === "compact" ? "w-full" : "size-54.25")}
        disabled={disabled}
        onDragLeave={(event) => {
          if (
            event.relatedTarget instanceof Node &&
            event.currentTarget.contains(event.relatedTarget)
          )
            return;
          setDragging(false);
        }}
        onDragOver={(event) => {
          event.preventDefault();
          if (disabled || event.currentTarget.matches(":disabled")) return;
          if (
            event.dataTransfer.types.length &&
            !Array.from(event.dataTransfer.types).includes("Files")
          )
            return;
          event.dataTransfer.dropEffect = "copy";
          setDragging(true);
        }}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          if (disabled || event.currentTarget.matches(":disabled")) return;
          if (!event.dataTransfer.files.length) return;
          if (event.dataTransfer.files.length > 1) {
            setUploadError("Drop one image at a time.");
            return;
          }
          choose(event.dataTransfer.files[0]);
        }}
      >
        <legend className="sr-only">{tr("Token image upload")}</legend>
        <input
          accept={TOKEN_IMAGE_ACCEPT}
          aria-describedby={
            [describedBy(meta), value ? `${id}-filename` : ""]
              .filter(Boolean)
              .join(" ") || undefined
          }
          aria-invalid={Boolean(message)}
          className="peer sr-only"
          id={id}
          name="image"
          onBlur={onBlur}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            if (file) choose(file);
            event.currentTarget.value = "";
          }}
          ref={inputRef}
          type="file"
        />

        <label
          className={cn(
            "relative flex cursor-pointer flex-col items-center justify-center gap-2 overflow-hidden rounded-2xl border border-border border-dashed bg-input/10 p-3 text-center transition-colors hover:border-primary/50 hover:bg-primary/5 peer-focus-visible:outline-2 peer-focus-visible:outline-primary motion-reduce:transition-none",
            size === "compact" ? "aspect-square w-full" : "size-full",
            dragging && "border-primary bg-primary/10 ring-4 ring-primary/5",
          )}
          htmlFor={id}
        >
          {preview ? (
            <ImageComponent
              alt={
                showFileName
                  ? value?.name || tr("Selected token image")
                  : tr("Selected token image")
              }
              className="absolute inset-0 size-full object-cover"
              src={preview}
            />
          ) : (
            <>
              <GalleryAdd
                aria-hidden="true"
                className="text-primary/70"
                size={size === "compact" ? 32 : 48}
              />

              <span
                className={cn(
                  "text-muted-foreground text-xs/[100%]",
                  styles.secondary,
                )}
              >
                {size === "compact"
                  ? dragging
                    ? tr("Drop image here")
                    : tr("Drop image or browse")
                  : tr("Drop your image here, or browse")}
              </span>
              {size !== "compact" && (
                <span className="text-muted-foreground text-xs leading-normal">
                  {tr("JPG, PNG, SVG, or GIF")}
                  <br />
                  {tr("Up to 10 MB")}
                </span>
              )}
            </>
          )}
          {hint && hintPosition === "inside" && (
            <span
              className={cn(
                preview
                  ? "sr-only"
                  : "text-muted-foreground text-xs leading-relaxed",
                styles.secondary,
              )}
              id={`${id}-hint`}
            >
              {tr(hint)}
            </span>
          )}
        </label>
        {value && (
          <button
            aria-describedby={`${id}-filename`}
            aria-label={tr("Remove image")}
            className="absolute top-1 right-1 flex size-8 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80 focus-visible:outline-2 focus-visible:outline-primary"
            onClick={() => {
              setUploadError(undefined);
              onFileChange(undefined);
            }}
            type="button"
          >
            <CloseCircle aria-hidden="true" size={20} />
          </button>
        )}
      </fieldset>
      {hint && hintPosition === "below" && (
        <p
          className="text-muted-foreground text-xs leading-relaxed"
          id={`${id}-hint`}
        >
          {tr(hint)}
        </p>
      )}
      {value && (
        <p
          className={
            showFileName ? "break-all text-muted-foreground text-sm" : "sr-only"
          }
          id={`${id}-filename`}
        >
          {value.name}
        </p>
      )}
      <FieldError error={message} id={id} />
    </div>
  );
}

interface FieldRadioGroupProps {
  label: string;
  hint?: string;
  name: string;
  value: string;
  onValueChange: (value: string) => void;
  options: { label: string; value: string }[];
}

export function FieldRadioGroup({
  label,
  hint,
  name,
  value,
  onValueChange,
  options,
}: FieldRadioGroupProps) {
  const { t: tr } = useLocale();

  const id = useId();
  return (
    <fieldset className={cn("space-y-3", styles.field)}>
      <legend className="font-medium text-card-foreground text-sm tracking-normal">
        {tr(label)}
      </legend>
      {hint && <p className="text-muted-foreground text-sm">{tr(hint)}</p>}
      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-5">
        {options.map((option) => (
          <label
            className="relative cursor-pointer"
            htmlFor={`${id}-${option.value}`}
            key={option.value}
          >
            <input
              checked={value === option.value}
              className="peer sr-only"
              id={`${id}-${option.value}`}
              name={name}
              onChange={(event) => onValueChange(event.target.value)}
              type="radio"
              value={option.value}
            />

            <span
              className={cn(
                "flex justify-center rounded-[30px] border border-border p-2.5 text-muted-foreground text-sm peer-checked:border-primary peer-checked:text-primary peer-focus-visible:outline-2 peer-focus-visible:outline-primary",
                styles.choice,
              )}
            >
              {tr(option.label)}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
