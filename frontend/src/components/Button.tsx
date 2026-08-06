import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Link, type LinkProps } from "react-router-dom";

type Variant = "primary" | "quiet" | "danger" | "icon";

const VARIANT_CLASS: Record<Variant, string> = {
  primary: "btn-marker",
  quiet: "btn-quiet",
  danger: "btn-danger",
  icon: "btn-icon",
};

interface CommonProps {
  variant?: Variant;
  /** Icon-only variant, hover-tinted red instead of blue — for delete actions. */
  danger?: boolean;
  className?: string;
  children?: ReactNode;
}

/** A plain button, styled from index.css's shared button classes so every
 *  call site gets the same press feedback and shadow language for free. */
type NativeButtonProps = CommonProps &
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className" | "children"> & {
    href?: undefined;
  };

/** The same visual button, but a router Link — for actions that navigate
 *  (e.g. "Open", "Start reviewing") rather than run a handler. */
type LinkButtonProps = CommonProps &
  Omit<LinkProps, "className" | "children"> & {
    href: string;
  };

type ButtonProps = NativeButtonProps | LinkButtonProps;

function classes(variant: Variant, danger: boolean | undefined, className: string | undefined) {
  const base = VARIANT_CLASS[variant];
  const dangerTint = variant === "icon" && danger ? " danger" : "";
  return [base, dangerTint, className].filter(Boolean).join(" ");
}

const Button = forwardRef<HTMLButtonElement | HTMLAnchorElement, ButtonProps>(function Button(
  { variant = "primary", danger, className, children, href, ...rest },
  ref,
) {
  const cls = classes(variant, danger, className);
  if (href !== undefined) {
    return (
      <Link
        ref={ref as React.Ref<HTMLAnchorElement>}
        to={href}
        className={cls}
        {...(rest as Omit<LinkProps, "to" | "className">)}
      >
        {children}
      </Link>
    );
  }
  return (
    <button
      ref={ref as React.Ref<HTMLButtonElement>}
      type="button"
      className={cls}
      {...(rest as ButtonHTMLAttributes<HTMLButtonElement>)}
    >
      {children}
    </button>
  );
});

export default Button;
