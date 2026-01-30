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

  const role = user?.role || "student";
  const mode = state?.mode || "default";
  const initialContext = state?.context;
  const planLevel = user?.planLevel;

  // Projects are not available on the student's free plan, but staff users can use them.
  const canUseProjects = role === "student" ? (planLevel || "free") !== "free" : true;

  const handleClose = () => {
    if (mode === "report") {
      navigate(`/${role}/reports`);
      return;
    }
    if (mode === "weakness") {
      if (role === "student") navigate("/student/weaknesses");
      else navigate(`/${role}/dashboard`);
      return;
    }
    navigate(`/${role}/dashboard`);
  };

  return (
    <div className="h-[calc(100vh-120px)]">
      {canUseProjects ? (
        <EvalBotWithProjects
          mode={mode}
          initialContext={initialContext}
          onClose={mode !== "default" ? handleClose : undefined}
          planLevel={planLevel}
          userName={user?.fullName}
        />
      ) : (
        <EvalBot
          mode={mode}
          initialContext={initialContext}
          onClose={mode !== "default" ? handleClose : undefined}
          planLevel={planLevel}
          userName={user?.fullName}
        />
      )}
    </div>
  );
}

