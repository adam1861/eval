import { useNavigate } from "react-router-dom";
import { UnderstandYourWeakness } from "../../components/student/UnderstandYourWeakness";
import { Hero } from "../../components/Hero";
import { Card } from "../../components/Card";
import { useAuth } from "../../auth/AuthContext";

interface Weakness {
  concept: string;
  severity: "low" | "medium" | "high";
  avg_mastery: number;
  incorrect_count: number;
  frequency: number;
}

export function WeaknessPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const planLevel = user?.planLevel || "free";

  const handleAskBot = (weakness: Weakness) => {
    // Navigate to EvalBot with weakness context
    navigate("/student/Evalbot", {
      state: {
        mode: "weakness",
        context: {
          type: "weakness",
          weaknessData: {
            concept: weakness.concept,
            severity: weakness.severity,
            avg_mastery: weakness.avg_mastery,
            incorrect_count: weakness.incorrect_count,
            frequency: weakness.frequency,
          },
        },
      },
    });
  };

  if (planLevel === "free") {
    return (
      <div>
        <Hero
          title="Your Weaknesses"
          description="Upgrade to Pro to unlock personalized weakness insights."
          primaryAction={{
            label: "Go to Practice",
            onClick: () => navigate("/student/practice/courses"),
          }}
        />
        <Card>
          <p className="text-sm text-[#475569]">
            Weakness insights are available for Pro or School plan. Keep practicing to improve, or upgrade to unlock
            deeper analytics.
          </p>
        </Card>
      </div>
    );
  }

  return <UnderstandYourWeakness onAskBot={handleAskBot} />;
}
