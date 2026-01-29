import { AlertTriangle } from "lucide-react";
import { Button } from "./Button";
import { useSupport } from "../hooks/useSupportContext";
import { useAuth } from "../auth/AuthContext";
import { captureDiagnostics, formatDiagnostics } from "../utils/diagnostics";
import { useNavigate } from "react-router-dom";
import type { Role } from "../auth/AuthContext";

interface GenerationFailedCardProps {
  /** Error message from the backend */
  error: string;
  /** Test ID for support reference */
  testId?: string;
  /** Job ID for support reference */
  jobId?: string;
  /** Test status for diagnostics */
  status?: string;
  /** Last log entries if available */
  lastLog?: string;
  /** Timestamp of failure */
  timestamp?: string;
  /** Compact mode for smaller display */
  compact?: boolean;
}

/**
 * Displays a structured error card for failed quiz/test generation.
 * Shows the error message and provides a "Report to Support" button that
 * opens the support chatbot with prefilled diagnostics and redirects to the support page.
 */
export function GenerationFailedCard({
  error,
  testId,
  jobId,
  status,
  lastLog,
  timestamp,
  compact = false,
}: GenerationFailedCardProps) {
  const { openChat, setPrefilledData } = useSupport();
  const { user } = useAuth();
  const navigate = useNavigate();

  const handleReportToSupport = () => {
    // Capture current diagnostics
    const diagnostics = captureDiagnostics(user?.role || 'unknown', true);
    
    // Build error report with test-specific information
    const errorReport = [
      '--- Generation Failed Error Report ---',
      '',
      `Test ID: ${testId || 'N/A'}`,
      `Job ID: ${jobId || 'N/A'}`,
      `Status: ${status || 'failed'}`,
      `Timestamp: ${timestamp || new Date().toISOString()}`,
      '',
      '--- Error Message ---',
      error || 'Unknown error',
      '',
    ];
    
    if (lastLog) {
      errorReport.push('--- Last Log ---');
      errorReport.push(lastLog);
      errorReport.push('');
    }
    
    errorReport.push('--- System Diagnostics ---');
    errorReport.push(formatDiagnostics(diagnostics));
    
    // Set prefilled data for support form (must match SupportPage fields)
    setPrefilledData({
      category: 'Quiz Generation',
      severity: 'high',
      summary: `Quiz generation failed: ${String(error || 'Unknown error')}`.slice(0, 200),
      steps: '',
      expected: '',
      actual: '',
      details: errorReport.join('\n').slice(0, 2000),
    });
    
    // Open support chat and record this error context
    openChat(new Error(String(error || "Quiz generation failed")));
    
    // Navigate to support page based on user role (defaults to 'student' if undefined)
    const role: Role = user?.role || 'student';
    const supportPath = role === 'superadmin' ? '/superadmin/support-tickets' : `/${role}/support`;
    navigate(supportPath);
  };

  if (compact) {
    return (
      <div className="glass rounded-xl p-3 bg-[#FEF2F2] border border-[#FCA5A5]">
        <div className="flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-[#EF4444] flex-shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-[#DC2626] mb-1">Generation failed</p>
            <p className="text-xs text-[#991B1B] break-words line-clamp-2">{error}</p>
          </div>
        </div>
        <div className="mt-2">
          <Button
            variant="tertiary"
            size="sm"
            onClick={handleReportToSupport}
            className="w-full"
          >
            Report to Support
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="glass rounded-xl p-4 bg-[#FEF2F2] border border-[#FCA5A5]">
      <div className="flex items-start gap-3 mb-3">
        <div className="w-10 h-10 rounded-full bg-[#FEE2E2] flex items-center justify-center flex-shrink-0">
          <AlertTriangle className="w-5 h-5 text-[#EF4444]" />
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="text-base font-semibold text-[#DC2626] mb-1">Generation failed</h3>
          <p className="text-sm text-[#991B1B] break-words">{error}</p>
        </div>
      </div>
      
      {(testId || jobId || timestamp) && (
        <div className="mb-3 pl-13 space-y-1">
          {testId && (
            <p className="text-xs text-[#9CA3AF]">
              <span className="font-medium">Test ID:</span> {testId}
            </p>
          )}
          {jobId && (
            <p className="text-xs text-[#9CA3AF]">
              <span className="font-medium">Job ID:</span> {jobId}
            </p>
          )}
          {timestamp && (
            <p className="text-xs text-[#9CA3AF]">
              <span className="font-medium">Time:</span> {new Date(timestamp).toLocaleString()}
            </p>
          )}
        </div>
      )}
      
      <div className="flex justify-end">
        <Button
          variant="secondary"
          size="sm"
          onClick={handleReportToSupport}
        >
          Report to Support
        </Button>
      </div>
    </div>
  );
}
