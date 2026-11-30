"use client";

import { cva, type VariantProps } from "class-variance-authority";
import Link from "@/components/layout/navigation-link";

import { cn } from "@/lib/utils";
import styles from "./bottombar.module.css";

const bottomBarVariants = cva(styles.bar, {
  defaultVariants: {
    variant: "default",
  },
  variants: {
    variant: {
      compact: styles.compact,
      default: styles.default,
    },
  },
});

interface BottomNavProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof bottomBarVariants> {}

export function BottomBar({ className, variant, ...props }: BottomNavProps) {
  return (
    <div className={cn(bottomBarVariants({ variant }), className)} {...props} />
  );
}

interface BottomBarItemProps
  extends Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href"> {
  isActive?: boolean;
  href?: string;
  onClick?: () => void;
  buttonRef?: React.Ref<HTMLButtonElement>;
}

export function BottomBarItem({
  className,
  href,
  isActive,
  onClick,
  children,
  buttonRef,
  ...props
}: BottomBarItemProps) {
  const handleClick = () => {
    onClick?.();
  };

  if (href) {
    return (
      <Link
        className={cn(styles.item, className)}
        data-active={isActive}
        href={href}
        onClick={handleClick}
        {...(props as Omit<
          React.ComponentPropsWithoutRef<typeof Link>,
          "href" | "className" | "onClick" | "children"
        >)}
      >
        {children}
      </Link>
    );
  }

  return (
    <button
      className={cn(styles.item, className)}
      data-active={isActive}
      onClick={handleClick}
      ref={buttonRef}
      type="button"
      {...(props as React.ButtonHTMLAttributes<HTMLButtonElement>)}
    >
      {children}
    </button>
  );
}

export function BottomBarIcon({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      className={cn("flex items-center justify-center", className)}
      {...props}
    />
  );
}

export function BottomBarLabel({
  className,
  ...props
}: React.ComponentProps<"span">) {
  return <span className={cn(styles.label, className)} {...props} />;
}
