import { DemoHeader } from "./components/DemoHeader";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { ToastProvider } from "./components/Toast";
import { AuthProvider } from "./auth/AuthContext";
import { SupportProvider } from "./hooks/useSupportContext";
import { AppRouter } from "./routes/AppRouter";

function AppInner() {
  return (
    <AuthProvider>
      <SupportProvider>
        <DemoHeader />
        <AppRouter />
      </SupportProvider>
    </AuthProvider>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AppInner />
      </ToastProvider>
    </ErrorBoundary>
  );
}

