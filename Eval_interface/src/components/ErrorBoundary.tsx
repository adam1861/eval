import React from "react";
import { recordError } from "../utils/diagnostics";

interface ErrorBoundaryState {
  hasError: boolean;
  message?: string;
  errorInfo?: {
    name: string;
    message: string;
    stack?: string;
  };
}

export class ErrorBoundary extends React.Component<React.PropsWithChildren<{}>, ErrorBoundaryState> {
  constructor(props: React.PropsWithChildren<{}>) {
    super(props);
    this.state = { hasError: false, message: undefined, errorInfo: undefined };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { 
      hasError: true, 
      message: error?.message,
      errorInfo: {
        name: error?.name || 'Error',
        message: error?.message || 'An unexpected error occurred',
        stack: error?.stack,
      }
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error("UI ErrorBoundary caught", error, info);
    // Record error for support diagnostics
    recordError(error);
  }

  private _detectRole(): "admin" | "teacher" | "student" | "superadmin" {
    try {
      const seg = window.location.pathname.split("/").filter(Boolean)[0] || "";
      if (seg === "admin" || seg === "teacher" || seg === "student" || seg === "superadmin") return seg;
      const cached = String(localStorage.getItem("Eval.user_role") || "").toLowerCase();
      if (cached === "admin" || cached === "teacher" || cached === "student" || cached === "superadmin") return cached as any;
    } catch {}
    return "student";
  }

  handleGoHome = () => {
    const role = this._detectRole();
    const dest = role === "superadmin" ? "/superadmin/support-tickets" : `/${role}/dashboard`;
    window.location.href = dest;
  };

  handleReportIssue = () => {
    // Navigate to support page with error context
    const errorParams = new URLSearchParams();
    if (this.state.errorInfo) {
      errorParams.set('error', this.state.errorInfo.message);
      errorParams.set('errorName', this.state.errorInfo.name);
    }
    // Store error info in sessionStorage for the support page to pick up
    try {
      sessionStorage.setItem('Eval.errorBoundary.error', JSON.stringify({
        name: this.state.errorInfo?.name || 'Error',
        message: this.state.errorInfo?.message || 'Unknown error',
        stack: this.state.errorInfo?.stack,
        route: window.location.pathname,
        timestamp: new Date().toISOString(),
      }));
    } catch {}

    // Try to navigate to the correct role support page.
    const role = this._detectRole();
    const dest = role === "superadmin" ? "/superadmin/support-tickets" : `/${role}/support`;
    window.location.href = dest + "?" + errorParams.toString();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#f5f7fb] px-6">
          <div className="max-w-md w-full text-center bg-white/80 backdrop-blur-xl p-8 rounded-2xl shadow-lg">
            <div className="w-16 h-16 mx-auto mb-4 bg-red-100 rounded-full flex items-center justify-center">
              <svg className="w-8 h-8 text-red-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            </div>
            <h1 className="text-2xl font-semibold mb-2">Something went wrong</h1>
            <p className="text-sm text-[#475569] mb-4">
              {this.state.message || "The page encountered an error. You can report it to Support or go back to your dashboard."}
            </p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <button
                onClick={this.handleGoHome}
                className="px-4 py-2 rounded-lg bg-[#1865c1] text-white shadow hover:bg-[#1452a0] transition"
              >
                Go to dashboard
              </button>
              <button
                onClick={this.handleReportIssue}
                className="px-4 py-2 rounded-lg border border-gray-200 text-[#475569] hover:bg-gray-50 transition"
              >
                Report Issue
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
