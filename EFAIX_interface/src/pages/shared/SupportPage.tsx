import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { AlertTriangle, Copy, MessageCircle, X } from "lucide-react";
import { api } from "../../utils/api";
import { useAuth } from "../../auth/AuthContext";
import { useToast } from "../../components/Toast";
import { captureDiagnostics, formatDiagnostics } from "../../utils/diagnostics";
import { useSupport } from "../../hooks/useSupportContext";
import { SupportAssistant } from "../../components/support/SupportAssistant";

export function SupportPage() {
  const { user } = useAuth();
  const role = user?.role || "unknown";
  const { showToast } = useToast();
  const { currentError, clearError, prefilledData, setPrefilledData } = useSupport();

  const [diagnostics, setDiagnostics] = useState<ReturnType<typeof captureDiagnostics> | null>(null);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [supportHealth, setSupportHealth] = useState<any>(null);
  const [tallyReady, setTallyReady] = useState(false);

  useEffect(() => {
    // Capture diagnostics on mount.
    setDiagnostics(captureDiagnostics(role, true));

    // Fetch support health (best-effort).
    api("/api/support/health").then(setSupportHealth).catch(() => {});

    // Pick up error info from ErrorBoundary redirect, if present.
    try {
      const raw = sessionStorage.getItem("EFAIX.errorBoundary.error");
      if (raw) {
        sessionStorage.removeItem("EFAIX.errorBoundary.error");
      }
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role]);

  useEffect(() => {
    if (prefilledData && Object.keys(prefilledData).length > 0) {
      setPrefilledData({});
    }
  }, [prefilledData, setPrefilledData]);

  useEffect(() => {
    const existing = document.querySelector('script[src="https://tally.so/widgets/embed.js"]');
    const loadEmbeds = () => {
      const tally = (window as any).Tally;
      if (tally && typeof tally.loadEmbeds === "function") {
        tally.loadEmbeds();
      }
      setTallyReady(true);
    };

    if (existing) {
      loadEmbeds();
      return;
    }

    const script = document.createElement("script");
    script.src = "https://tally.so/widgets/embed.js";
    script.async = true;
    script.onload = loadEmbeds;
    document.body.appendChild(script);
  }, []);

  useEffect(() => {
    if (!tallyReady) return;
    const tally = (window as any).Tally;
    if (tally && typeof tally.loadEmbeds === "function") {
      tally.loadEmbeds();
    }
  }, [tallyReady]);

  const handleCopyDiagnostics = () => {
    if (!diagnostics) return;
    void navigator.clipboard.writeText(formatDiagnostics(diagnostics));
    showToast("Diagnostics copied to clipboard", "success");
  };

  return (
    <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} className="space-y-8">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[#0F172A]">Support Center</h1>
          <p className="text-[#475569] mt-1">Get help with EFAIX or report an issue.</p>
        </div>
        {supportHealth && (
          <div className="glass rounded-xl px-4 py-3 text-sm flex items-center gap-2">
            <span className={`w-2 h-2 rounded-full ${supportHealth.status === "ok" ? "bg-green-500" : "bg-yellow-500"}`} />
            <span className="text-[#475569]">{supportHealth.rate_limit_remaining} tickets remaining</span>
          </div>
        )}
      </div>

      {currentError && (
        <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-red-500 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <h3 className="font-medium text-red-800">An error was detected</h3>
            <p className="text-sm text-red-600 mt-1 break-words">{currentError.message}</p>
            <p className="text-xs text-red-500 mt-1">Route: {currentError.route}</p>
          </div>
          <button type="button" onClick={clearError} className="text-red-400 hover:text-red-600" aria-label="Dismiss error">
            <X className="w-5 h-5" />
          </button>
        </motion.div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-6">
          <div className="glass rounded-2xl p-6 space-y-6">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-semibold text-[#0F172A] flex items-center gap-2">
                <MessageCircle className="w-5 h-5 text-[#4169E1]" />
                Report an Issue
              </h2>
              <button
                type="button"
                onClick={() => setShowDiagnostics((v) => !v)}
                className="px-3 py-2 rounded-xl bg-white/60 border border-gray-200 hover:bg-white transition text-sm flex items-center gap-2"
              >
                <Copy className="w-4 h-4 text-[#475569]" />
                {showDiagnostics ? "Hide diagnostics" : "Show diagnostics"}
              </button>
            </div>

            <div className="rounded-2xl border border-gray-200 bg-white/60 p-3">
              <iframe
                title="EFAIX Support Form"
                data-tally-src="https://tally.so/embed/zxMol8?alignLeft=1&hideTitle=1&transparentBackground=1&dynamicHeight=1"
                className="w-full min-h-[900px] rounded-xl"
              />
            </div>

            {showDiagnostics && diagnostics && (
              <div className="rounded-2xl border border-gray-200 bg-white/60 p-4">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <p className="font-medium text-sm text-[#0F172A]">Diagnostics (auto-attached)</p>
                  <button type="button" onClick={handleCopyDiagnostics} className="text-sm text-[#4169E1] hover:underline flex items-center gap-2">
                    <Copy className="w-4 h-4" />
                    Copy
                  </button>
                </div>
                <pre className="text-xs whitespace-pre-wrap text-[#334155]">{formatDiagnostics(diagnostics)}</pre>
              </div>
            )}
          </div>
        </div>

        <div className="space-y-6">
          <SupportAssistant compact />
        </div>
      </div>
    </motion.div>
  );
}

