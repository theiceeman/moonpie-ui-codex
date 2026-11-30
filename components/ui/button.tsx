import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";
import styles from "./button.module.css";

const buttonVariants = cva(
  [
    styles.control,
    "group/button inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap rounded-full border border-transparent bg-clip-padding font-control font-sans text-ui-control outline-none transition-[color,background-color,border-color,box-shadow,transform] duration-(--motion-fast) focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-[3px] aria-invalid:ring-destructive/20 motion-reduce:transition-none motion-reduce:active:translate-y-0 [&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  ],

  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/80",
        outline:
          "border-border bg-input/30 hover:bg-(--control-hover-bg) hover:text-(--control-hover-color) aria-expanded:bg-(--control-hover-bg) aria-expanded:text-(--control-hover-color)",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-(--control-hover-bg) hover:text-(--control-hover-color) aria-expanded:bg-(--control-hover-bg) aria-expanded:text-(--control-hover-color)",
        ghost:
          "hover:bg-(--control-hover-bg) hover:text-(--control-hover-color) aria-expanded:bg-(--control-hover-bg) aria-expanded:text-(--control-hover-color)",
        destructive:
          "bg-destructive/10 text-destructive hover:bg-destructive/20 focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:focus-visible:ring-destructive/40 dark:hover:bg-destructive/30",
        link: "text-primary underline-offset-4 hover:underline",
        sell: "bg-[#E73F3F] text-white hover:bg-[#E73F3F]/90 [a]:hover:bg-[#E73F3F]/90",
        buy: "bg-(--success) text-(--success-foreground) hover:bg-(--success)/90 [a]:hover:bg-(--success)/90",
      },
      size: {
        default: [
          styles.standard,
          "h-11 gap-1.25 px-4 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 md:gap-1.5 md:px-5 md:text-ui-control-lg",
        ],

        xs: "h-6 gap-1 px-2.5 text-xs has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 [&_svg:not([class*='size-'])]:size-3",
        sm: [
          styles.standard,
          "h-10 gap-1 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        ],

        lg: "h-12 gap-1.5 px-8.5 font-cta has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 md:h-13 md:px-10.5 md:text-ui-control-lg",
        launch:
          "h-12 gap-1.5 px-8.5 font-cta text-ui-tab has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 md:h-13 md:px-13.5",
        icon: "size-9",
        "icon-xs": "size-6 [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-8",
        "icon-lg": "size-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      className={cn(buttonVariants({ variant, size, className }))}
      data-slot="button"
      {...props}
    />
  );
}

export { Button, buttonVariants };
