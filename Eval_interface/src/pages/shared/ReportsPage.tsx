import { Reports } from "../../components/Reports";
import { Hero } from "../../components/Hero";
import { Card } from "../../components/Card";
import { useAuth } from "../../auth/AuthContext";
import { useNavigate } from "react-router-dom";

export function ReportsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const planLevel = user?.planLevel || "free";

  if (user?.role === "student" && planLevel === "free") {
    return (
      <div>
        <Hero
          title="Reports"
          description="Upgrade to Pro to access full analytics and insights."
          primaryAction={{
            label: "Go to Practice",
            onClick: () => navigate("/student/practice/courses"),
          }}
        />
        <Card>
          <p className="text-sm text-[#475569]">
            Reports and weakness insights are available on Pro or School plan.
          </p>
        </Card>
      </div>
    );
  }

  return <Reports />;
}
