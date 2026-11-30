import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export const shellVariants = cva("grid gap-5.5", {
  defaultVariants: {
    variant: "default",
  },
  variants: {
    variant: {
      default: "flex w-full flex-col px-2",
    },
  },
});

interface ShellProps
  extends ComponentProps<"div">,
    VariantProps<typeof shellVariants> {
  as?: React.ElementType;
}

export default function Shell({
  className,
  as: Comp = "div",
  variant,
  ...props
}: ShellProps) {
  return (
    <Comp className={cn(shellVariants({ variant }), className)} {...props} />
  );
}
