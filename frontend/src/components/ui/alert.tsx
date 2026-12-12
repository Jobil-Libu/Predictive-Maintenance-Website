import * as React from "react";
import { cn } from "@/lib/utils";

type AlertVariant = "default" | "warning" | "danger" | "success";

const alertStyles: Record<AlertVariant, string> = {
  default: "border-border bg-muted/50 text-foreground",
  warning: "border-amber-200 bg-amber-50/90 text-amber-900",
  danger: "border-rose-200 bg-rose-50/90 text-rose-900",
  success: "border-emerald-200 bg-emerald-50/90 text-emerald-900",
};

export interface AlertProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: AlertVariant;
}

export function Alert({ className, variant = "default", ...props }: AlertProps) {
  return (
    <div
      role="alert"
      className={cn("relative w-full rounded-xl border p-4 text-sm", alertStyles[variant], className)}
      {...props}
    />
  );
}
