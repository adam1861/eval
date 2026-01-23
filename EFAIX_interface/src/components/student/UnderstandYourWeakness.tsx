import { useEffect, useState } from "react";
import { AlertTriangle, TrendingDown, MessageSquare, ChevronRight } from "lucide-react";
import { Hero } from "../Hero";
import { Card } from "../Card";
import { Button } from "../Button";
import { Chip } from "../Chip";
import { api, peekApiCache } from "../../utils/api";
import { useToast } from "../Toast";
import { motion } from "motion/react";

interface Weakness {
  concept: string;
  severity: "low" | "medium" | "high";
  frequency: number;
  avg_mastery: number;
  incorrect_count: number;
  related_questions?: unknown[];
}

interface ConceptMastery {
  concept: string;
  avg_mastery: number;
  attempts?: number;
  incorrect?: number;
}

interface Misconception {
  concept: string;
  frequency?: number;
  count?: number;
}

interface WeakConcept {
  concept: string;
  mastery: number;
}

interface InsightsResponse {
  concept_mastery?: ConceptMastery[];
  misconceptions?: Misconception[];
}

interface OverviewResponse {
  mastery?: {
    weak?: WeakConcept[];
  };
}

interface UnderstandYourWeaknessProps {
  onAskBot: (weakness: Weakness) => void;
}

export function UnderstandYourWeakness({ onAskBot }: UnderstandYourWeaknessProps) {
  const { showToast } = useToast();
  
  // Initialize from cache for instant display
  const cachedInsights = peekApiCache<InsightsResponse>("/api/reports/insights").value;
  const cachedOverview = peekApiCache<OverviewResponse>("/api/student/overview").value;
  const hasCachedData = Boolean(cachedInsights || cachedOverview);
  
  // Compute initial weaknesses from cache if available
  const computeWeaknesses = (insightsRes: InsightsResponse | null, overviewRes: OverviewResponse | null): Weakness[] => {
    if (!insightsRes && !overviewRes) return [];
    
    const conceptMastery = insightsRes?.concept_mastery || [];
    const misconceptions = insightsRes?.misconceptions || [];
    const weakConcepts = overviewRes?.mastery?.weak || [];

    // Build weakness list from concept mastery data
    const weaknessMap = new Map<string, Weakness>();

    // Add from concept mastery (lower mastery = higher severity)
    conceptMastery.forEach((cm: ConceptMastery) => {
      const mastery = cm.avg_mastery || 0;
      let severity: "low" | "medium" | "high" = "low";
      if (mastery < 40) severity = "high";
      else if (mastery < 60) severity = "medium";

      if (mastery < 70) {
        weaknessMap.set(cm.concept, {
          concept: cm.concept,
          severity,
          frequency: cm.attempts || 1,
          avg_mastery: mastery,
          incorrect_count: cm.incorrect || 0,
        });
      }
    });

    // Enhance with misconception data
    misconceptions.forEach((mc: Misconception) => {
      const existing = weaknessMap.get(mc.concept);
      if (existing) {
        existing.incorrect_count = Math.max(existing.incorrect_count, mc.frequency || mc.count || 0);
        if (existing.incorrect_count >= 3) existing.severity = "high";
      } else if (mc.frequency || mc.count) {
        weaknessMap.set(mc.concept, {
          concept: mc.concept,
          severity: (mc.frequency || mc.count || 0) >= 3 ? "high" : "medium",
          frequency: mc.frequency || mc.count || 1,
          avg_mastery: 50,
          incorrect_count: mc.frequency || mc.count || 0,
        });
      }
    });

    // Also add from weak concepts in overview
    weakConcepts.forEach((wc: WeakConcept) => {
      if (!weaknessMap.has(wc.concept)) {
        weaknessMap.set(wc.concept, {
          concept: wc.concept,
          severity: wc.mastery < 40 ? "high" : wc.mastery < 60 ? "medium" : "low",
          frequency: 1,
          avg_mastery: wc.mastery || 0,
          incorrect_count: 0,
        });
      }
    });

    // Sort by severity (high first), then by mastery (lowest first)
    return Array.from(weaknessMap.values()).sort((a, b) => {
      const severityOrder = { high: 0, medium: 1, low: 2 };
      if (severityOrder[a.severity] !== severityOrder[b.severity]) {
        return severityOrder[a.severity] - severityOrder[b.severity];
      }
      return a.avg_mastery - b.avg_mastery;
    });
  };
  
  const initialWeaknesses = computeWeaknesses(cachedInsights, cachedOverview);
  const [weaknesses, setWeaknesses] = useState<Weakness[]>(initialWeaknesses);
  const [loading, setLoading] = useState(!hasCachedData);

  useEffect(() => {
    const loadWeaknesses = async () => {
      // Only show loading state if we didn't have initial cached data
      if (!hasCachedData) {
        setLoading(true);
      }
      try {
        // Fetch weakness data from the reports/insights endpoint
        const [insightsRes, overviewRes] = await Promise.all([
          api<InsightsResponse>("/api/reports/insights"),
          api<OverviewResponse>("/api/student/overview"),
        ]);

        const sortedWeaknesses = computeWeaknesses(insightsRes, overviewRes);
        setWeaknesses(sortedWeaknesses);
      } catch (err: any) {
        showToast(err?.message || "Failed to load weakness data", "error");
      } finally {
        setLoading(false);
      }
    };

    loadWeaknesses();
  }, [showToast]);

  const getSeverityColor = (severity: string) => {
    switch (severity) {
      case "high":
        return { bg: "bg-[#EF4444]/10", text: "text-[#EF4444]", border: "border-[#EF4444]/30" };
      case "medium":
        return { bg: "bg-[#F97316]/10", text: "text-[#F97316]", border: "border-[#F97316]/30" };
      default:
        return { bg: "bg-[#EAB308]/10", text: "text-[#EAB308]", border: "border-[#EAB308]/30" };
    }
  };

  const getSeverityLabel = (severity: string) => {
    switch (severity) {
      case "high":
        return "Needs urgent attention";
      case "medium":
        return "Requires practice";
      default:
        return "Minor gap";
    }
  };

  return (
    <div>
      <Hero
        title="Understand Your Weaknesses"
        description="Identify and address knowledge gaps across all your tests and practice sessions."
      />

      {/* Summary Cards */}
      <div className="grid gap-6 md:grid-cols-3 mb-8">
        <Card>
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-lg font-semibold">Total Weak Areas</h3>
            <AlertTriangle className="text-[#F97316]" size={20} />
          </div>
          <p
            className="text-3xl"
            style={{ fontFamily: "'Space Grotesk', sans-serif" }}
          >
            {loading ? "—" : weaknesses.length}
          </p>
          <p className="text-xs text-[#9CA3AF] mt-1">
            Concepts below 70% mastery
          </p>
        </Card>

        <Card>
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-lg font-semibold">Critical Weaknesses</h3>
            <TrendingDown className="text-[#EF4444]" size={20} />
          </div>
          <p
            className="text-3xl text-[#EF4444]"
            style={{ fontFamily: "'Space Grotesk', sans-serif" }}
          >
            {loading ? "—" : weaknesses.filter((w) => w.severity === "high").length}
          </p>
          <p className="text-xs text-[#9CA3AF] mt-1">
            Concepts below 40% mastery
          </p>
        </Card>

        <Card>
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-lg font-semibold">Improvement Tip</h3>
            <MessageSquare className="text-[#1865c1]" size={20} />
          </div>
          <p className="text-sm text-[#475569]">
            Click on any weakness card to chat with EFAIXBot and get personalized help.
          </p>
        </Card>
      </div>

      {/* Weakness Cards */}
      <div className="space-y-4">
        <h2 className="text-xl font-semibold">Your Weaknesses</h2>
        
        {loading ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((idx) => (
              <Card key={idx}>
                <div className="animate-pulse space-y-3">
                  <div className="h-5 w-2/3 rounded-full bg-[#1865c1]/10" />
                  <div className="h-4 w-1/2 rounded-full bg-[#1865c1]/10" />
                  <div className="h-8 w-full rounded-xl bg-[#1865c1]/10" />
                </div>
              </Card>
            ))}
          </div>
        ) : weaknesses.length === 0 ? (
          <Card>
            <div className="text-center py-8">
              <div className="w-16 h-16 rounded-full bg-[#22C55E]/10 flex items-center justify-center mx-auto mb-4">
                <AlertTriangle className="text-[#22C55E]" size={32} />
              </div>
              <h3 className="text-lg font-semibold mb-2">No weaknesses detected!</h3>
              <p className="text-sm text-[#9CA3AF]">
                Great job! Keep practicing to maintain your mastery levels.
              </p>
            </div>
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {weaknesses.map((weakness, idx) => {
              const colors = getSeverityColor(weakness.severity);
              return (
                <motion.div
                  key={weakness.concept}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.05 }}
                >
                  <Card
                    hover
                    className={`cursor-pointer border ${colors.border} transition-all hover:shadow-lg`}
                    onClick={() => onAskBot(weakness)}
                  >
                    <div className="flex items-start justify-between mb-3">
                      <div className="flex-1 min-w-0">
                        <h3 className="text-lg font-semibold truncate">
                          {weakness.concept}
                        </h3>
                        <p className={`text-xs ${colors.text}`}>
                          {getSeverityLabel(weakness.severity)}
                        </p>
                      </div>
                      <Chip
                        variant={
                          weakness.severity === "high"
                            ? "error"
                            : weakness.severity === "medium"
                            ? "warning"
                            : "secondary"
                        }
                        size="sm"
                      >
                        {weakness.severity}
                      </Chip>
                    </div>

                    <div className="space-y-2 mb-4">
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-[#9CA3AF]">Mastery</span>
                        <span
                          className={weakness.avg_mastery < 40 ? "text-[#EF4444]" : "text-[#475569]"}
                        >
                          {Math.round(weakness.avg_mastery)}%
                        </span>
                      </div>
                      <div className="h-2 bg-[#E5E7EB] rounded-full overflow-hidden">
                        <div
                          className={`h-full ${
                            weakness.avg_mastery < 40
                              ? "bg-[#EF4444]"
                              : weakness.avg_mastery < 60
                              ? "bg-[#F97316]"
                              : "bg-[#EAB308]"
                          }`}
                          style={{ width: `${Math.min(100, weakness.avg_mastery)}%` }}
                        />
                      </div>
                      {weakness.incorrect_count > 0 && (
                        <p className="text-xs text-[#9CA3AF]">
                          {weakness.incorrect_count} incorrect answer{weakness.incorrect_count > 1 ? "s" : ""}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between">
                      <Button
                        variant="primary"
                        size="sm"
                        icon={MessageSquare}
                        onClick={(e) => {
                          e.stopPropagation();
                          onAskBot(weakness);
                        }}
                      >
                        Ask EFAIXBot
                      </Button>
                      <ChevronRight size={18} className="text-[#9CA3AF]" />
                    </div>
                  </Card>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
