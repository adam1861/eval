import { motion } from "motion/react";
import {
  Users,
  GraduationCap,
  FileText,
  TrendingUp,
  Activity,
  Shield,
  DollarSign,
  BarChart3,
  Settings,
  Zap,
  Database,
  Lock,
  AlertCircle,
  CheckCircle,
  Clock,
  Globe,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Hero } from "../Hero";
import { Button } from "../Button";
import { Card, StatCard } from "../Card";
import { api } from "../../utils/api";
import { SkeletonStatCard } from "../LoadingSkeleton";
import { Tabs } from "../Tabs";

interface Feature {
  id: string;
  name: string;
  enabled: boolean;
  usage?: number | null;
}

interface AuditEntry {
  id: string;
  action?: string;
  actor?: string | null;
  ts?: string | null;
}

interface OverviewData {
  totals: {
    institutions: number;
    users: number;
    courses: number;
    evaluations: number;
    active_subscriptions: number;
  };
  plans: {
    free_users: number;
    pro_users: number;
    school_basic: number;
    school_advanced: number;
  };
  system: {
    uptime?: string | null;
    errors_24h: number;
    api_health?: string | null;
    storage_used?: string | null;
  };
  revenue?: {
    mrr?: number | null;
    arr?: number | null;
    active_subs?: number | null;
    upgrades_this_month?: number | null;
  } | null;
  analytics: {
    active_users_30d: number;
    engagement_rate: number;
    tests_completed_30d: number;
  };
  features: Feature[];
  security: {
    failed_logins_24h: number;
    active_sessions: number;
    sso_enabled: boolean;
    last_backup?: string | null;
    recent_audit: AuditEntry[];
  };
  config: {
    environment?: string | null;
    model_mode?: string | null;
    gamification_enabled?: boolean | null;
    daily_question_cap?: number | null;
    xp_base?: number | null;
  };
}

export function SuperadminDashboard() {
  const navigate = useNavigate();
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState("overview");

  useEffect(() => {
    const load = async () => {
      try {
        setError(null);
        const data = await api<OverviewData>("/api/superadmin/overview");
        setOverview(data);
      } catch {
        setOverview(null);
        setError("Unable to load platform data right now. Please try again.");
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const totals = overview?.totals || {};
  const system = overview?.system || {};
  const revenue = overview?.revenue || {};
  const plans = overview?.plans || {};
  const analytics = overview?.analytics || {};
  const features = overview?.features || [];
  const security = overview?.security || { recent_audit: [] };
  const config = overview?.config || {};

  const formatCurrency = (value?: number | null) => {
    if (value === null || value === undefined) return "—";
    return `$${Number(value).toLocaleString()}`;
  };
  const formatPercent = (value?: number | null) => {
    if (value === null || value === undefined) return "—";
    return `${Math.round(Number(value) * 100)}%`;
  };

  const globalStats = [
    {
      icon: GraduationCap,
      label: "Total Institutions",
      value: loading ? "..." : String(totals.institutions ?? 0),
      trend: { value: "Schools & Universities", positive: true },
      iconColor: "#1865c1",
    },
    {
      icon: Users,
      label: "Total Users",
      value: loading ? "..." : String(totals.users ?? 0),
      trend: { value: "Platform-wide", positive: true },
      iconColor: "#1865c1",
    },
    {
      icon: FileText,
      label: "Total Courses",
      value: loading ? "..." : String(totals.courses ?? 0),
      trend: { value: "Across all institutions", positive: true },
      iconColor: "#22C55E",
    },
    {
      icon: BarChart3,
      label: "Total Evaluations",
      value: loading ? "..." : String(totals.evaluations ?? 0),
      trend: { value: "Completed", positive: true },
      iconColor: "#F97316",
    },
  ];

  const systemStats = [
    {
      icon: Activity,
      label: "System Uptime",
      value: loading ? "..." : system.uptime || "—",
      trend: { value: "Last 30 days", positive: true },
      iconColor: "#22C55E",
    },
    {
      icon: AlertCircle,
      label: "Errors (24h)",
      value: loading ? "..." : String(system.errors_24h ?? 0),
      trend: { value: system.api_health || "unknown", positive: (system.errors_24h ?? 0) < 10 },
      iconColor: (system.errors_24h ?? 0) < 10 ? "#22C55E" : "#EF4444",
    },
    {
      icon: Database,
      label: "Storage Backend",
      value: loading ? "..." : system.storage_used || "—",
      trend: { value: "Storage backend", positive: true },
      iconColor: "#1865c1",
    },
    {
      icon: DollarSign,
      label: "Active Subscriptions",
      value: loading ? "..." : String(totals.active_subscriptions ?? 0),
      trend: { value: "Paying customers", positive: true },
      iconColor: "#22C55E",
    },
  ];

  const revenueStats = [
    {
      icon: DollarSign,
      label: "Monthly Recurring Revenue",
      value: loading ? "..." : formatCurrency(revenue.mrr),
      trend: { value: "MRR", positive: true },
      iconColor: "#22C55E",
    },
    {
      icon: TrendingUp,
      label: "Annual Recurring Revenue",
      value: loading ? "..." : formatCurrency(revenue.arr),
      trend: { value: "ARR", positive: true },
      iconColor: "#1865c1",
    },
    {
      icon: Users,
      label: "Active Subscriptions",
      value: loading ? "..." : String(revenue.active_subs ?? totals.active_subscriptions ?? 0),
      trend: { value: "Paying customers", positive: true },
      iconColor: "#F97316",
    },
    {
      icon: TrendingUp,
      label: "Upgrades This Month",
      value: loading ? "..." : String(revenue.upgrades_this_month ?? 0),
      trend: { value: "Plan upgrades", positive: true },
      iconColor: "#22C55E",
    },
  ];

  const securityStats = [
    {
      icon: Lock,
      label: "Failed Logins (24h)",
      value: loading ? "..." : String(security.failed_logins_24h ?? 0),
      trend: { value: "Security events", positive: (security.failed_logins_24h ?? 0) < 10 },
      iconColor: (security.failed_logins_24h ?? 0) < 10 ? "#22C55E" : "#EF4444",
    },
    {
      icon: Users,
      label: "Active Sessions",
      value: loading ? "..." : String(security.active_sessions ?? 0),
      trend: { value: "Current users", positive: true },
      iconColor: "#1865c1",
    },
    {
      icon: Shield,
      label: "SSO Status",
      value: loading ? "..." : (security.sso_enabled ? "Enabled" : "Disabled"),
      trend: { value: "Single Sign-On", positive: security.sso_enabled },
      iconColor: security.sso_enabled ? "#22C55E" : "#9CA3AF",
    },
    {
      icon: Clock,
      label: "Last Backup",
      value: loading ? "..." : security.last_backup || "—",
      trend: { value: "Data backup", positive: true },
      iconColor: "#1865c1",
    },
  ];

  const tabs = [
    { id: "overview", label: "Global Overview" },
    { id: "features", label: "Product & Features" },
    { id: "analytics", label: "Analytics & Reporting" },
    { id: "billing", label: "Billing & Subscriptions" },
    { id: "security", label: "Security & Compliance" },
    { id: "config", label: "System Configuration" },
  ];

  return (
    <div className="space-y-6">
      <Hero
        title="Super Admin Dashboard"
        description="Full system-level control, monitoring, and configuration for the EFAIX platform"
        badge={{ label: "System Admin", variant: "error" }}
      />

      {error && (
        <Card>
          <p className="text-sm text-[#EF4444]">{error}</p>
        </Card>
      )}

      <Tabs tabs={tabs} activeTab={activeTab} onChange={setActiveTab} />

      {/* Global Overview Tab */}
      {activeTab === "overview" && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-6"
        >
          <div>
            <h2 className="text-lg font-semibold mb-4">Global Overview</h2>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
              {loading
                ? Array.from({ length: 4 }).map((_, i) => <SkeletonStatCard key={i} />)
                : globalStats.map((stat, i) => <StatCard key={i} {...stat} />)}
            </div>
          </div>

          <div>
            <h2 className="text-lg font-semibold mb-4">System Health</h2>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
              {loading
                ? Array.from({ length: 4 }).map((_, i) => <SkeletonStatCard key={i} />)
                : systemStats.map((stat, i) => <StatCard key={i} {...stat} />)}
            </div>
          </div>

          <Card>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold">Quick Actions</h3>
            </div>
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
              <Button
                variant="secondary"
                icon={GraduationCap}
                onClick={() => navigate("/superadmin/schools")}
              >
                Manage Schools
              </Button>
              <Button
                variant="secondary"
                icon={Users}
                onClick={() => navigate("/superadmin/users")}
              >
                Manage Users
              </Button>
              <Button
                variant="secondary"
                icon={Settings}
                onClick={() => navigate("/superadmin/settings")}
              >
                System Settings
              </Button>
              <Button
                variant="secondary"
                icon={BarChart3}
                onClick={() => setActiveTab("analytics")}
              >
                View Analytics
              </Button>
            </div>
          </Card>
        </motion.div>
      )}

      {/* Product & Features Tab */}
      {activeTab === "features" && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-6"
        >
          <Card>
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="text-lg font-semibold">Feature Control</h2>
                <p className="text-sm text-[#9CA3AF] mt-1">
                  Enable/disable features and manage feature flags across the platform
                </p>
              </div>
            </div>

            {features.length === 0 ? (
              <div className="p-4 bg-[#F8FAFC] rounded-lg text-sm text-[#64748B]">
                No feature flags configured yet.
              </div>
            ) : (
              <div className="space-y-4">
                {features.map((feature: Feature) => (
                  <div
                    key={feature.id}
                    className="flex items-center justify-between p-4 bg-[#F8FAFC] rounded-lg"
                  >
                    <div className="flex items-center gap-4">
                      <div
                        className={`w-12 h-12 rounded-lg ${
                          feature.enabled ? "bg-[#22C55E]/10" : "bg-[#9CA3AF]/10"
                        } flex items-center justify-center`}
                      >
                        {feature.enabled ? (
                          <CheckCircle className="text-[#22C55E]" size={24} />
                        ) : (
                          <AlertCircle className="text-[#9CA3AF]" size={24} />
                        )}
                      </div>
                      <div>
                        <h3 className="font-medium">{feature.name}</h3>
                        {feature.usage !== null && feature.usage !== undefined && (
                          <p className="text-sm text-[#9CA3AF]">
                            Usage: {feature.usage}% of users
                          </p>
                        )}
                      </div>
                    </div>
                    <span
                      className={`px-3 py-1 rounded-full text-xs font-medium ${
                        feature.enabled
                          ? "bg-[#22C55E]/10 text-[#22C55E]"
                          : "bg-[#9CA3AF]/10 text-[#9CA3AF]"
                      }`}
                    >
                      {feature.enabled ? "Enabled" : "Disabled"}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card>
            <h2 className="text-lg font-semibold mb-4">Platform Limits</h2>
            <div className="space-y-4">
              <div className="flex items-center justify-between p-4 bg-[#F8FAFC] rounded-lg">
                <div>
                  <h3 className="font-medium">Daily Question Cap</h3>
                  <p className="text-sm text-[#9CA3AF]">Per-user evaluation limit</p>
                </div>
                <div className="text-right">
                  <p className="text-lg font-semibold">{config.daily_question_cap ?? "—"}</p>
                </div>
              </div>
              <div className="flex items-center justify-between p-4 bg-[#F8FAFC] rounded-lg">
                <div>
                  <h3 className="font-medium">Gamification</h3>
                  <p className="text-sm text-[#9CA3AF]">XP and streaks availability</p>
                </div>
                <div className="text-right">
                  <p className="text-lg font-semibold">
                    {config.gamification_enabled ? "Enabled" : "Disabled"}
                  </p>
                </div>
              </div>
            </div>
          </Card>
        </motion.div>
      )}

      {/* Analytics & Reporting Tab */}
      {activeTab === "analytics" && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-6"
        >
          <Card>
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="text-lg font-semibold">Platform Analytics</h2>
                <p className="text-sm text-[#9CA3AF] mt-1">
                  Usage analytics and performance trends across all institutions
                </p>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              <div className="p-4 bg-[#F8FAFC] rounded-lg">
                <div className="flex items-center gap-3 mb-2">
                  <BarChart3 className="text-[#1865c1]" size={20} />
                  <h3 className="font-medium">Active Users (30d)</h3>
                </div>
                <p className="text-2xl font-bold">{analytics.active_users_30d ?? 0}</p>
                <p className="text-sm text-[#9CA3AF] mt-1">Logged in within 30 days</p>
              </div>

              <div className="p-4 bg-[#F8FAFC] rounded-lg">
                <div className="flex items-center gap-3 mb-2">
                  <TrendingUp className="text-[#22C55E]" size={20} />
                  <h3 className="font-medium">Avg. Engagement</h3>
                </div>
                <p className="text-2xl font-bold">{formatPercent(analytics.engagement_rate)}</p>
                <p className="text-sm text-[#9CA3AF] mt-1">Active users / total users</p>
              </div>

              <div className="p-4 bg-[#F8FAFC] rounded-lg">
                <div className="flex items-center gap-3 mb-2">
                  <FileText className="text-[#F97316]" size={20} />
                  <h3 className="font-medium">Tests Completed</h3>
                </div>
                <p className="text-2xl font-bold">{analytics.tests_completed_30d ?? 0}</p>
                <p className="text-sm text-[#9CA3AF] mt-1">Quiz sessions completed (30d)</p>
              </div>
            </div>
          </Card>

          <Card>
            <h2 className="text-lg font-semibold mb-4">Learning Performance Trends</h2>
            <div className="h-64 flex items-center justify-center bg-[#F8FAFC] rounded-lg">
              <p className="text-[#9CA3AF]">No time-series data available yet.</p>
            </div>
          </Card>
        </motion.div>
      )}

      {/* Billing & Subscriptions Tab */}
      {activeTab === "billing" && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-6"
        >
          <div>
            <h2 className="text-lg font-semibold mb-4">Revenue Metrics</h2>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
              {loading
                ? Array.from({ length: 4 }).map((_, i) => <SkeletonStatCard key={i} />)
                : revenueStats.map((stat, i) => <StatCard key={i} {...stat} />)}
            </div>
          </div>

          <Card>
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="text-lg font-semibold">Subscription Management</h2>
                <p className="text-sm text-[#9CA3AF] mt-1">
                  Manage plans, invoices, and payment processing
                </p>
              </div>
            </div>

            <div className="space-y-4">
              <div className="flex items-center justify-between p-4 bg-[#F8FAFC] rounded-lg">
                <div>
                  <h3 className="font-medium">School Basic Plan</h3>
                  <p className="text-sm text-[#9CA3AF]">{plans.school_basic ?? 0} active schools</p>
                </div>
                <div className="text-right">
                  <p className="text-lg font-semibold">{plans.school_basic ?? 0}</p>
                </div>
              </div>

              <div className="flex items-center justify-between p-4 bg-[#F8FAFC] rounded-lg">
                <div>
                  <h3 className="font-medium">School Advanced Plan</h3>
                  <p className="text-sm text-[#9CA3AF]">{plans.school_advanced ?? 0} active schools</p>
                </div>
                <div className="text-right">
                  <p className="text-lg font-semibold">{plans.school_advanced ?? 0}</p>
                </div>
              </div>

              <div className="flex items-center justify-between p-4 bg-[#F8FAFC] rounded-lg">
                <div>
                  <h3 className="font-medium">Pro Users</h3>
                  <p className="text-sm text-[#9CA3AF]">Individual subscriptions</p>
                </div>
                <div className="text-right">
                  <p className="text-lg font-semibold">{plans.pro_users ?? 0}</p>
                </div>
              </div>
            </div>
          </Card>
        </motion.div>
      )}

      {/* Security & Compliance Tab */}
      {activeTab === "security" && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-6"
        >
          <div>
            <h2 className="text-lg font-semibold mb-4">Security Overview</h2>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
              {loading
                ? Array.from({ length: 4 }).map((_, i) => <SkeletonStatCard key={i} />)
                : securityStats.map((stat, i) => <StatCard key={i} {...stat} />)}
            </div>
          </div>

          <Card>
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="text-lg font-semibold">Access Logs & Audit Trails</h2>
                <p className="text-sm text-[#9CA3AF] mt-1">
                  Monitor system access and critical actions
                </p>
              </div>
            </div>

            <div className="space-y-3">
              {security.recent_audit.length === 0 ? (
                <div className="p-3 bg-[#F8FAFC] rounded-lg text-sm text-[#64748B]">
                  No recent audit events.
                </div>
              ) : (
                security.recent_audit.map((log, i) => (
                  <div
                    key={log.id || i}
                    className="flex items-center justify-between p-3 bg-[#F8FAFC] rounded-lg"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-2 h-2 rounded-full bg-[#22C55E]" />
                      <div>
                        <p className="font-medium text-sm">{log.action || "Audit event"}</p>
                        <p className="text-xs text-[#9CA3AF]">{log.actor || "System"}</p>
                      </div>
                    </div>
                    <p className="text-xs text-[#9CA3AF]">
                      {log.ts ? new Date(log.ts).toLocaleString() : ""}
                    </p>
                  </div>
                ))
              )}
            </div>
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <h3 className="text-base font-semibold mb-4">Authentication Methods</h3>
              <div className="space-y-3">
                <div className="flex items-center justify-between p-3 bg-[#F8FAFC] rounded-lg">
                  <div className="flex items-center gap-3">
                    <Shield className="text-[#22C55E]" size={20} />
                    <span className="font-medium">SSO (SAML)</span>
                  </div>
                  <span className="text-sm text-[#9CA3AF]">
                    {security.sso_enabled ? "Enabled" : "Disabled"}
                  </span>
                </div>
                <div className="flex items-center justify-between p-3 bg-[#F8FAFC] rounded-lg">
                  <div className="flex items-center gap-3">
                    <Lock className="text-[#1865c1]" size={20} />
                    <span className="font-medium">Password Auth</span>
                  </div>
                  <span className="text-sm text-[#22C55E]">Enabled</span>
                </div>
              </div>
            </Card>

            <Card>
              <h3 className="text-base font-semibold mb-4">Data Privacy & Compliance</h3>
              <div className="space-y-3">
                <div className="flex items-center justify-between p-3 bg-[#F8FAFC] rounded-lg">
                  <div className="flex items-center gap-3">
                    <Database className="text-[#1865c1]" size={20} />
                    <span className="font-medium">Audit Logging</span>
                  </div>
                  <CheckCircle className="text-[#22C55E]" size={20} />
                </div>
                <div className="flex items-center justify-between p-3 bg-[#F8FAFC] rounded-lg">
                  <div className="flex items-center gap-3">
                    <Shield className="text-[#1865c1]" size={20} />
                    <span className="font-medium">Data Access Controls</span>
                  </div>
                  <CheckCircle className="text-[#22C55E]" size={20} />
                </div>
              </div>
            </Card>
          </div>
        </motion.div>
      )}

      {/* System Configuration Tab */}
      {activeTab === "config" && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-6"
        >
          <Card>
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="text-lg font-semibold">Global Settings & Defaults</h2>
                <p className="text-sm text-[#9CA3AF] mt-1">
                  Configure platform-wide settings and default values
                </p>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="p-4 bg-[#F8FAFC] rounded-lg">
                <div className="flex items-center gap-3 mb-2">
                  <Globe className="text-[#1865c1]" size={20} />
                  <h3 className="font-medium">Default Language</h3>
                </div>
                <p className="text-sm text-[#9CA3AF]">English (US)</p>
              </div>

              <div className="p-4 bg-[#F8FAFC] rounded-lg">
                <div className="flex items-center gap-3 mb-2">
                  <Clock className="text-[#1865c1]" size={20} />
                  <h3 className="font-medium">Default Timezone</h3>
                </div>
                <p className="text-sm text-[#9CA3AF]">UTC</p>
              </div>

              <div className="p-4 bg-[#F8FAFC] rounded-lg">
                <div className="flex items-center gap-3 mb-2">
                  <Globe className="text-[#1865c1]" size={20} />
                  <h3 className="font-medium">Environment</h3>
                </div>
                <p className="text-sm text-[#9CA3AF]">{config.environment || "—"}</p>
              </div>

              <div className="p-4 bg-[#F8FAFC] rounded-lg">
                <div className="flex items-center gap-3 mb-2">
                  <Zap className="text-[#1865c1]" size={20} />
                  <h3 className="font-medium">Model Mode</h3>
                </div>
                <p className="text-sm text-[#9CA3AF]">{config.model_mode || "—"}</p>
              </div>
            </div>
          </Card>

          <Card>
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="text-lg font-semibold">Gamification Defaults</h2>
                <p className="text-sm text-[#9CA3AF] mt-1">Base XP and daily limits</p>
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between p-3 bg-[#F8FAFC] rounded-lg">
                <div className="flex items-center gap-3">
                  <Zap className="text-[#1865c1]" size={20} />
                  <span className="font-medium">XP Base</span>
                </div>
                <span className="text-sm text-[#9CA3AF]">{config.xp_base ?? "—"}</span>
              </div>
              <div className="flex items-center justify-between p-3 bg-[#F8FAFC] rounded-lg">
                <div className="flex items-center gap-3">
                  <BarChart3 className="text-[#1865c1]" size={20} />
                  <span className="font-medium">Daily Question Cap</span>
                </div>
                <span className="text-sm text-[#9CA3AF]">{config.daily_question_cap ?? "—"}</span>
              </div>
            </div>
          </Card>

        </motion.div>
      )}
    </div>
  );
}
