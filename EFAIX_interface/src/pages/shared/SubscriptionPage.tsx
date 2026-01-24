import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { Hero } from "../../components/Hero";
import { Card } from "../../components/Card";
import { Button } from "../../components/Button";
import { useAuth } from "../../auth/AuthContext";

export function SubscriptionPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const planLevel = user?.planLevel || "free";
  const role = user?.role || "student";

  const supportAction = () => {
    if (role === "admin") navigate("/admin/support");
    else if (role === "teacher") navigate("/teacher/support");
    else if (role === "superadmin") navigate("/superadmin/support");
    else navigate("/student/support");
  };

  const planDetails = useMemo(() => {
    switch (planLevel) {
      case "pro":
        return {
          name: "Pro",
          price: "$5 / month",
          description: "Unlimited practice, full reports, and weakness analysis.",
          cta: "Manage billing",
          action: () => navigate("/signup-pro"),
        };
      case "school":
        return {
          name: "School Basic",
          price: "Managed by your institution",
          description: "Teacher/student dashboards, assigned tests, class management.",
          cta: "Contact admin",
          action: supportAction,
        };
      case "school_advanced":
        return {
          name: "School Advanced",
          price: "Managed by your institution",
          description: "Everything in School Basic plus LMS features and advanced analytics.",
          cta: "Contact admin",
          action: supportAction,
        };
      default:
        return {
          name: "Free",
          price: "$0 / month",
          description: "Limited practice quizzes and basic dashboard access.",
          cta: "Upgrade to Pro",
          action: () => navigate("/signup-pro"),
        };
    }
  }, [navigate, planLevel, role]);

  return (
    <div>
      <Hero title="Subscription" description="Review your current plan and manage upgrades." />

      <div className="mt-4 grid gap-6 lg:grid-cols-[2fr,1fr]">
        <Card>
          <div className="space-y-3">
            <p className="text-xs uppercase tracking-[0.2em] text-[#94A3B8]">Current plan</p>
            <h2 className="text-2xl font-semibold">{planDetails.name}</h2>
            <p className="text-sm text-[#64748B]">{planDetails.price}</p>
            <p className="text-sm text-[#475569]">{planDetails.description}</p>
            <div className="pt-2">
              <Button variant="primary" onClick={planDetails.action}>
                {planDetails.cta}
              </Button>
            </div>
          </div>
        </Card>

        <Card>
          <div className="space-y-3">
            <h3 className="text-lg font-semibold">Need help?</h3>
            <p className="text-sm text-[#64748B]">
              Contact support if you have billing questions or need to change your plan.
            </p>
            <Button variant="secondary" onClick={supportAction}>
              Contact Support
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}
