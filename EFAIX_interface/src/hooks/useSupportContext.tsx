import { createContext, useCallback, useContext, useState, useEffect, ReactNode } from 'react';
import { captureDiagnostics, recordError, getLastError, clearLastError } from '../utils/diagnostics';

interface SupportError {
  name: string;
  message: string;
  stack?: string;
  route: string;
  timestamp: string;
}

interface SupportContextValue {
  /** Whether the support chatbot is open */
  isChatOpen: boolean;
  /** Open the support chatbot */
  openChat: (error?: Error | unknown) => void;
  /** Close the support chatbot */
  closeChat: () => void;
  /** Toggle the support chatbot */
  toggleChat: () => void;
  /** Current error that triggered support (if any) */
  currentError: SupportError | null;
  /** Clear the current error */
  clearError: () => void;
  /** Pre-filled form data for support ticket */
  prefilledData: Record<string, string>;
  /** Set pre-filled form data */
  setPrefilledData: (data: Record<string, string>) => void;
}

const SupportContext = createContext<SupportContextValue | null>(null);

interface SupportProviderProps {
  children: ReactNode;
}

export function SupportProvider({ children }: SupportProviderProps) {
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [currentError, setCurrentError] = useState<SupportError | null>(null);
  const [prefilledData, setPrefilledData] = useState<Record<string, string>>({});

  const openChat = useCallback((error?: Error | unknown) => {
    if (error) {
      recordError(error);
      const errorInfo = getLastError();
      
      if (errorInfo) {
        setCurrentError({
          name: errorInfo.name,
          message: errorInfo.message,
          stack: errorInfo.stack,
          route: window.location.pathname,
          timestamp: new Date().toISOString(),
        });
      }
    }
    setIsChatOpen(true);
  }, []);

  const closeChat = useCallback(() => {
    setIsChatOpen(false);
  }, []);

  const toggleChat = useCallback(() => {
    setIsChatOpen(prev => !prev);
  }, []);

  const clearError = useCallback(() => {
    setCurrentError(null);
    clearLastError();
  }, []);

  // Listen for global errors and open support
  useEffect(() => {
    const handleError = (event: ErrorEvent) => {
      recordError(event.error || event.message);
      // Don't auto-open chat for every error, but surface it for the floating badge.
      try {
        const err = getLastError();
        const message = String(err?.message || event.message || "");
        if (/aborted|canceled/i.test(message)) return;
        if (err) {
          setCurrentError({
            name: err.name,
            message: err.message,
            stack: err.stack,
            route: window.location.pathname,
            timestamp: new Date().toISOString(),
          });
        }
      } catch {}
    };

    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      recordError(event.reason);
      try {
        const err = getLastError();
        const message = String(err?.message || "");
        if (/aborted|canceled/i.test(message)) return;
        if (err) {
          setCurrentError({
            name: err.name,
            message: err.message,
            stack: err.stack,
            route: window.location.pathname,
            timestamp: new Date().toISOString(),
          });
        }
      } catch {}
    };

    window.addEventListener('error', handleError);
    window.addEventListener('unhandledrejection', handleUnhandledRejection);

    return () => {
      window.removeEventListener('error', handleError);
      window.removeEventListener('unhandledrejection', handleUnhandledRejection);
    };
  }, []);

  const value: SupportContextValue = {
    isChatOpen,
    openChat,
    closeChat,
    toggleChat,
    currentError,
    clearError,
    prefilledData,
    setPrefilledData,
  };

  return (
    <SupportContext.Provider value={value}>
      {children}
    </SupportContext.Provider>
  );
}

export function useSupport(): SupportContextValue {
  const context = useContext(SupportContext);
  if (!context) {
    throw new Error('useSupport must be used within SupportProvider');
  }
  return context;
}
