import React from "react";
import { Loader2 } from "lucide-react";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "danger" | "ghost" | "outline";
  size?: "sm" | "md" | "lg";
  isLoading?: boolean;
  icon?: React.ReactNode;
}

export const Button: React.FC<ButtonProps> = ({
  children,
  variant = "primary",
  size = "md",
  isLoading = false,
  icon,
  className = "",
  disabled,
  type = "button",
  ...props
}) => {
  const baseClasses =
    "inline-flex items-center justify-center font-sans font-semibold tracking-normal whitespace-nowrap shrink-0 transition-all duration-150 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 disabled:opacity-50 disabled:cursor-not-allowed select-none active:scale-[0.98]";

  const sizeClasses = {
    sm: "min-h-[40px] sm:min-h-0 sm:h-9 px-3.5 text-xs gap-1.5",
    md: "min-h-[44px] sm:min-h-0 sm:h-10 px-4 text-sm sm:text-[13px] gap-2",
    lg: "min-h-[48px] sm:min-h-0 sm:h-11 px-5 text-sm gap-2",
  };

  const variantClasses = {
    primary:
      "bg-[#16466f] hover:bg-[#0f385d] dark:bg-blue-600 dark:hover:bg-blue-500 text-white border border-[#16466f] dark:border-blue-600 shadow-sm focus-visible:ring-[#16466f] dark:focus-visible:ring-blue-400",
    secondary:
      "bg-white hover:bg-slate-50 text-slate-700 border border-slate-300/90 hover:border-slate-400 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-100 dark:border-slate-700 dark:hover:border-slate-600 focus-visible:ring-slate-400",
    danger:
      "bg-rose-600 hover:bg-rose-700 text-white border border-rose-600 shadow-sm focus-visible:ring-rose-500",
    ghost:
      "bg-transparent hover:bg-slate-100 text-slate-700 dark:hover:bg-slate-800 dark:text-slate-200 border-transparent focus-visible:ring-slate-300",
    outline:
      "bg-transparent hover:bg-[#eaf2fa] text-[#16466f] border border-[#16466f] dark:hover:bg-blue-950/60 dark:text-blue-300 dark:border-blue-500/70 focus-visible:ring-[#16466f] dark:focus-visible:ring-blue-400",
  };

  return (
    <button
      type={type}
      className={`${baseClasses} ${sizeClasses[size]} ${variantClasses[variant]} ${className}`}
      disabled={disabled || isLoading}
      {...props}
    >
      {isLoading ? (
        <Loader2 className="w-4 h-4 animate-spin text-current" />
      ) : (
        icon && <span className="inline-flex shrink-0">{icon}</span>
      )}
      <span>{children}</span>
    </button>
  );
};
