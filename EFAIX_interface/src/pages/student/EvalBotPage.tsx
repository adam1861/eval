import { useLocation, useNavigate } from "react-router-dom";
import { EvalBotWithProjects } from "../../components/student/EvalBotWithProjects";
import { EvalBot } from "../../components/student/EvalBot";
import { useAuth } from "../../auth/AuthContext";

export function EvalBotPage() {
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
        <EvalBotWithProjects
          mode={mode}
          initialContext={initialContext}
          onClose={mode !== "default" ? handleClose : undefined}
          planLevel={user?.planLevel}
          userName={user?.fullName}
        />
      ) : (
        <EvalBot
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
