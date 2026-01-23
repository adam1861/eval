import { LucideIcon } from "lucide-react";

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "tertiary" | "destructive";
  size?: "sm" | "md" | "lg";
  icon?: LucideIcon;
  iconPosition?: "left" | "right";
  loading?: boolean;
  children: React.ReactNode;
}

export function Button({
  variant = "primary",
  size = "md",
  icon: Icon,
  iconPosition = "left",
  loading = false,
  children,
  className = "",
  disabled = false,
  ...props
}: ButtonProps) {
  const baseClasses =
    "inline-flex items-center justify-center gap-2 rounded-2xl transition-all duration-150 ease-out font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1865c1]/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[#F5F7FB] active:scale-[0.99]";
  
  const variants = {
    primary: disabled
      ? "bg-gray-300 text-gray-500 cursor-not-allowed"
      : "!bg-[#1865c1] !text-white shadow-lg shadow-blue-500/30 hover:shadow-xl hover:shadow-blue-500/40",
    secondary: disabled
      ? "border border-gray-300 text-gray-400 cursor-not-allowed"
      : "glass border-2 border-[#1865c1] text-[#1865c1] hover:bg-[#1865c1]/10",
    tertiary: disabled
      ? "text-gray-400 cursor-not-allowed"
      : "text-[#1865c1] hover:bg-[#1865c1]/10 hover:text-[#1865c1]",
    destructive: disabled
      ? "bg-gray-300 text-gray-500 cursor-not-allowed"
      : "bg-[#EF4444] text-white shadow-lg shadow-red-500/30 hover:shadow-xl hover:shadow-red-500/40",
  };

  const sizes = {
    sm: "px-4 py-2 text-sm",
    md: "px-6 py-3 text-base",
    lg: "px-8 py-4 text-lg",
  };

  const isDisabled = disabled || loading;
  const spinnerClass =
    variant === "primary" || variant === "destructive"
      ? "border-white/80 border-t-transparent"
      : "border-[#1865c1]/80 border-t-transparent";

  // Extract style from props to prevent override
  const { style, ...restProps } = props;

  // Ensure primary button always uses the brand background and white text
  const buttonStyle = variant === "primary" && !disabled && !loading
    ? { ...(style || {}), backgroundColor: "#1865c1", color: "#FFFFFF" }
    : style;

  return (
    <button
      className={`${baseClasses} ${variants[variant]} ${sizes[size]} ${className}`}
      disabled={isDisabled}
      style={buttonStyle}
      {...restProps}
    >
      {loading ? (
        <span className={`inline-block w-4 h-4 rounded-full border-2 animate-spin ${spinnerClass}`} />
      ) : (
        Icon && iconPosition === "left" && <Icon size={18} />
      )}
      <span className={loading ? "opacity-80" : undefined}>{children}</span>
      {Icon && iconPosition === "right" && <Icon size={18} />}
    </button>
  );
}
