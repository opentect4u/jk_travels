import Link from "next/link";
import type { ComponentPropsWithoutRef } from "react";
import { cn } from "@/lib/utils/cn";

const variants = {
  primary: "bg-brand text-white hover:bg-brand-dark",
  accent: "bg-accent text-white hover:bg-accent-dark",
  outline: "border border-brand text-brand hover:bg-brand hover:text-white",
  ghost: "text-ink hover:bg-surface",
} as const;

const sizes = {
  sm: "h-9 px-4 text-sm",
  md: "h-11 px-6 text-sm",
  lg: "h-12 px-8 text-base",
} as const;

interface BaseProps {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
}

type ButtonProps = BaseProps & ComponentPropsWithoutRef<"button"> & { href?: undefined };
type LinkProps = BaseProps & Omit<ComponentPropsWithoutRef<typeof Link>, "href"> & { href: string };

/** Renders a <Link> when `href` is given, otherwise a <button>. */
export function Button(props: ButtonProps | LinkProps) {
  const { variant = "primary", size = "md", className, ...rest } = props;
  const classes = cn(
    "inline-flex items-center justify-center gap-2 rounded-full font-semibold uppercase tracking-wide transition-colors disabled:cursor-not-allowed disabled:opacity-60",
    variants[variant],
    sizes[size],
    className,
  );

  if (rest.href !== undefined) {
    const { href, ...linkRest } = rest as LinkProps;
    return <Link href={href} className={classes} {...linkRest} />;
  }
  return <button className={classes} {...(rest as ComponentPropsWithoutRef<"button">)} />;
}
