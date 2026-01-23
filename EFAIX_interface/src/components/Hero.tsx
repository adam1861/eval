import { motion } from "motion/react";
import { LucideIcon } from "lucide-react";
import { Button } from "./Button";
import HeroAnimation from "./HeroAnimation";

interface HeroProps {
  title: string;
  description: string;
  primaryAction?: {
    label: string;
    icon?: LucideIcon;
    onClick: () => void;
  };
  secondaryAction?: {
    label: string;
    icon?: LucideIcon;
    onClick: () => void;
  };
  badge?: {
    label: string;
    variant?: "success" | "warning" | "info";
  };
}

export function Hero({ title, description, primaryAction, secondaryAction, badge }: HeroProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="relative glass rounded-2xl p-8 mb-8 overflow-hidden"
    >
      {/* Animated Background */}
      <HeroAnimation />

      {/* Content */}
      <div className="relative z-10">
        {badge && (
          <div className="mb-4">
            <span
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-sm ${
                badge.variant === "success"
                  ? "bg-[#22C55E]/10 text-[#22C55E]"
                  : badge.variant === "warning"
                  ? "bg-[#F97316]/10 text-[#F97316]"
                  : "bg-[#1865c1]/10 text-[#1865c1]"
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-current animate-pulse" />
              {badge.label}
            </span>
          </div>
        )}
        
        <h1 className="text-4xl mb-3">{title}</h1>
        <p className="text-lg text-[#475569] mb-6 max-w-3xl">{description}</p>
        
        {(primaryAction || secondaryAction) && (
          <div className="flex gap-3">
            {primaryAction && (
              <Button
                variant="primary"
                size="lg"
                icon={primaryAction.icon}
                onClick={primaryAction.onClick}
              >
                {primaryAction.label}
              </Button>
            )}
            {secondaryAction && (
              <Button
                variant="secondary"
                size="lg"
                icon={secondaryAction.icon}
                onClick={secondaryAction.onClick}
              >
                {secondaryAction.label}
              </Button>
            )}
          </div>
        )}
      </div>
    </motion.div>
  );
}
