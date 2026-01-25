import { motion, AnimatePresence } from "motion/react";
import { X } from "lucide-react";
import { Button } from "./Button";

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
}

export function Modal({ isOpen, onClose, title, description, children, footer, size = "md" }: ModalProps) {
  const sizes = {
    sm: "max-w-md",
    md: "max-w-2xl",
    lg: "max-w-4xl",
    xl: "max-w-6xl",
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-black/40 backdrop-blur-md"
            onClick={onClose}
            aria-hidden="true"
          />
          <div className="absolute inset-0 z-10 flex items-center justify-center p-3 md:p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ type: "spring", duration: 0.3 }}
              className={`glass rounded-2xl shadow-2xl w-full ${sizes[size]} max-h-[90vh] overflow-hidden flex flex-col`}
            >
              {/* Header */}
              <div className="flex items-start justify-between p-4 md:p-6 border-b border-[#1E293B]/10">
                <div className="flex-1">
                  <h3 className="text-xl md:text-2xl mb-1">{title}</h3>
                  {description && <p className="text-sm md:text-base text-[#9CA3AF]">{description}</p>}
                </div>
                <button
                  onClick={onClose}
                  aria-label="Close"
                  className="text-[#9CA3AF] hover:text-[#475569] transition-colors ml-3 md:ml-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1865c1]/50 focus-visible:ring-offset-2 focus-visible:ring-offset-white/80 w-11 h-11 flex items-center justify-center"
                >
                  <X size={20} className="md:w-6 md:h-6" />
                </button>
              </div>

              {/* Content */}
              <div className="flex-1 overflow-y-auto p-4 md:p-6">
                {children}
              </div>

              {/* Footer */}
              {footer && (
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2 sm:gap-3 p-4 md:p-6 border-t border-[#1E293B]/10">
                  {footer}
                </div>
              )}
            </motion.div>
          </div>
        </div>
      )}
    </AnimatePresence>
  );
}
