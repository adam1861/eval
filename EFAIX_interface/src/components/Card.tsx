import { motion } from "motion/react";
import { LucideIcon } from "lucide-react";

interface CardProps {
  children: React.ReactNode;
  className?: string;
  hover?: boolean;
  onClick?: () => void;
}

export function Card({ children, className = "", hover = false, onClick }: CardProps) {
  return (
    <motion.div
      whileHover={
        hover
          ? { y: -2, boxShadow: "0 18px 40px rgba(15, 23, 42, 0.10)" }
          : {}
      }
      transition={{ type: "tween", duration: 0.18, ease: [0.2, 0.8, 0.2, 1] }}
      className={`glass rounded-2xl p-4 md:p-6 ${onClick ? "cursor-pointer" : ""} ${className}`}
      onClick={onClick}
    >
      {children}
    </motion.div>
  );
}

interface StatCardProps {
  icon: LucideIcon;
  label: string;
  value: string | number;
  trend?: {
    value: string;
    positive: boolean;
  };
  iconColor?: string;
}

export function StatCard({ icon: Icon, label, value, trend, iconColor = "#1865c1" }: StatCardProps) {
  return (
    <Card hover>
      <div className="flex items-start justify-between">
        <div className="flex-1">
          <p className="text-sm md:text-base text-[#9CA3AF] mb-1 md:mb-2">{label}</p>
          <p className="text-2xl md:text-3xl mb-1 md:mb-2" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>
            {value}
          </p>
          {trend && (
            <p className={`text-sm ${trend.positive ? "text-[#22C55E]" : "text-[#F97316]"}`}>
              {trend.positive ? "↑" : "↓"} {trend.value}
            </p>
          )}
        </div>
        <div
          className="w-10 h-10 md:w-12 md:h-12 rounded-xl flex items-center justify-center flex-shrink-0"
          style={{
            background: `${iconColor}15`,
          }}
        >
          <Icon size={20} className="md:w-6 md:h-6" style={{ color: iconColor }} />
        </div>
      </div>
    </Card>
  );
}
