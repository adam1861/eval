import { ErrorBoundary } from "./components/ErrorBoundary";
import { ToastProvider, useToast } from "./components/Toast";
import { AuthProvider } from "./auth/AuthContext";
import { SupportProvider } from "./hooks/useSupportContext";
import { AppRouter } from "./routes/AppRouter";

function AppInner() {
  const { showToast } = useToast();
  return (
    <AuthProvider onOAuthExchanged={() => showToast("Signed in with Google", "success")}>
      <SupportProvider>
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

