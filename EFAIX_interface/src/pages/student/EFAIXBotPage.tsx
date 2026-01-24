import { useLocation, useNavigate } from "react-router-dom";
import { EFAIXBotWithProjects } from "../../components/student/EFAIXBotWithProjects";
import { EFAIXBot } from "../../components/student/EFAIXBot";
import { useAuth } from "../../auth/AuthContext";

export function EFAIXBotPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  
  // Extract context from navigation state
  const state = location.state as {
    mode?: "default" | "report" | "weakness";
    context?: {
      type?: "report" | "weakness" | "course";
      reportData?: any;
      weaknessData?: any;
    };
  } | null;

  const mode = state?.mode || "default";
  const initialContext = state?.context;
  const canUseProjects = (user?.planLevel || "free") !== "free";

  const handleClose = () => {
    // Navigate back or to dashboard
    if (mode === "report") {
      navigate("/student/reports");
    } else if (mode === "weakness") {
      navigate("/student/weaknesses");
    } else {
      navigate("/student/dashboard");
    }
  };

  return (
    <div className="h-[calc(100vh-120px)]">
      {canUseProjects ? (
        <EFAIXBotWithProjects
          mode={mode}
          initialContext={initialContext}
          onClose={mode !== "default" ? handleClose : undefined}
          planLevel={user?.planLevel}
          userName={user?.fullName}
        />
      ) : (
        <EFAIXBot
          mode={mode}
          initialContext={initialContext}
          onClose={mode !== "default" ? handleClose : undefined}
          planLevel={user?.planLevel}
          userName={user?.fullName}
        />
      )}
    </div>
  );
}
