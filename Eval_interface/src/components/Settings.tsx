import { useEffect, useState } from "react";
import { Hero } from "./Hero";
import { Card } from "./Card";
import { Input } from "./Input";
import { Button } from "./Button";
import { useToast } from "./Toast";
import { api } from "../utils/api";
import { useAuth } from "../auth/AuthContext";

const DEFAULT_GAMIFICATION_CONFIG = {
  enabled: true,
  xp_base: 10,
  daily_question_cap: 60,
  improvement_bonus_multiplier: 2,
  difficulty_multipliers: { easy: 0.8, medium: 1, hard: 1.3 },
};

export function Settings() {
  const { user: authUser } = useAuth();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);

  const [teacherCanAssign, setTeacherCanAssign] = useState(false);
  const [configLoading, setConfigLoading] = useState(false);
  const [featureFlags, setFeatureFlags] = useState<Record<string, boolean>>({});
  const [adminPermissions, setAdminPermissions] = useState<Record<string, boolean>>({});
  const [modelMeta, setModelMeta] = useState<any>({});
  const [environmentMeta, setEnvironmentMeta] = useState<any>({});
  const [systemMeta, setSystemMeta] = useState<any>(null);
  const [flagsSaving, setFlagsSaving] = useState(false);
  const [permissionsSaving, setPermissionsSaving] = useState(false);
  const [gamificationConfig, setGamificationConfig] = useState<any>(DEFAULT_GAMIFICATION_CONFIG);
  const [gamificationSaving, setGamificationSaving] = useState(false);

  const { showToast } = useToast();
  const role = authUser?.role || "";

  useEffect(() => {
    const loadAdminConfig = async () => {
      if (role !== "admin") return;
      setConfigLoading(true);
      try {
        const cfg = await api<{ config: any }>("/api/config");
        setTeacherCanAssign(!!cfg?.config?.teacher_can_assign);
        setFeatureFlags(cfg?.config?.feature_flags || {});
        setAdminPermissions(cfg?.config?.admin_permissions || {});
        setModelMeta(cfg?.config?.model_meta || {});
        setEnvironmentMeta(cfg?.config?.environment || {});
        setGamificationConfig(cfg?.config?.gamification || DEFAULT_GAMIFICATION_CONFIG);
        const meta = await api<any>("/api/system/meta").catch(() => null);
        if (meta) {
          setSystemMeta(meta);
          if (!cfg?.config?.environment) {
            setEnvironmentMeta(meta.environment || {});
          }
          if (!cfg?.config?.model_meta) {
            setModelMeta(meta.model_meta || {});
          }
        }
      } catch (err: any) {
        showToast(err?.message || "Failed to load admin settings", "error");
      } finally {
        setConfigLoading(false);
      }
    };
    loadAdminConfig();
  }, [role, showToast]);

  const handleSave = async () => {
    if (!password) {
      showToast("Enter a new password to continue", "error");
      return;
    }
    if (password !== confirmPassword) {
      showToast("Passwords do not match", "error");
      return;
    }
    try {
      setSaving(true);
      await api("/api/auth/me", {
        method: "PUT",
        body: JSON.stringify({ password }),
      });
      showToast("Password updated", "success");
      setPassword("");
      setConfirmPassword("");
    } catch (err: any) {
      showToast(err?.message || "Failed to update password", "error");
    } finally {
      setSaving(false);
    }
  };

  const formatMetaDate = (value?: string) => {
    if (!value) return "—";
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return value;
    return d.toLocaleString();
  };

  const updateFeatureFlag = async (key: string, value: boolean) => {
    const next = { ...featureFlags, [key]: value };
    setFeatureFlags(next);
    setFlagsSaving(true);
    try {
      await api("/api/config", {
        method: "PUT",
        body: JSON.stringify({ feature_flags: next }),
      });
      showToast("Feature flags updated", "success");
    } catch (err: any) {
      showToast(err?.message || "Failed to update feature flags", "error");
    } finally {
      setFlagsSaving(false);
    }
  };

  const updatePermission = async (key: string, value: boolean) => {
    const next = { ...adminPermissions, [key]: value };
    setAdminPermissions(next);
    setPermissionsSaving(true);
    try {
      await api("/api/config", {
        method: "PUT",
        body: JSON.stringify({ admin_permissions: next }),
      });
      showToast("Permissions updated", "success");
    } catch (err: any) {
      showToast(err?.message || "Failed to update permissions", "error");
    } finally {
      setPermissionsSaving(false);
    }
  };

  const saveGamificationConfig = async (nextConfig: any) => {
    setGamificationConfig(nextConfig);
    setGamificationSaving(true);
    try {
      await api("/api/config", {
        method: "PUT",
        body: JSON.stringify({ gamification: nextConfig }),
      });
      showToast("Gamification settings updated", "success");
    } catch (err: any) {
      showToast(err?.message || "Failed to update gamification", "error");
    } finally {
      setGamificationSaving(false);
    }
  };

  return (
    <div>
      <Hero title="Settings" description="Change your password and manage security." />

      <div className="mt-4">
        <Card>
          <div className="space-y-4">
            <h2 className="text-lg font-semibold">Password</h2>
            <p className="text-xs text-[#9CA3AF]">
              Enter a new password and confirm it below.
            </p>
            <Input
              label="New Password"
              type="password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <Input
              label="Confirm New Password"
              type="password"
              placeholder="••••••••"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
          </div>
        </Card>
      </div>

      <div className="mt-6 flex justify-end">
        <Button variant="primary" onClick={handleSave} disabled={saving}>
          {saving ? "Saving..." : "Save Changes"}
        </Button>
      </div>

      {role === "admin" && (
        <>
          <div className="grid gap-6 md:grid-cols-2 mt-6">
            <Card>
              <h2 className="text-lg font-semibold mb-2">AI Model</h2>
              <p className="text-sm text-[#9CA3AF] mb-4">
                Active evaluation model and last update time.
              </p>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-[#9CA3AF]">Provider</span>
                  <span>{modelMeta?.provider || systemMeta?.model_meta?.provider || "—"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#9CA3AF]">Model</span>
                  <span>{modelMeta?.active_model || systemMeta?.model_meta?.active_model || "—"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#9CA3AF]">Last Updated</span>
                  <span>{formatMetaDate(modelMeta?.last_updated_at || systemMeta?.model_meta?.last_updated_at)}</span>
                </div>
              </div>
            </Card>

            <Card>
              <h2 className="text-lg font-semibold mb-2">Environment</h2>
              <p className="text-sm text-[#9CA3AF] mb-4">
                Runtime and database health indicators.
              </p>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-[#9CA3AF]">Environment</span>
                  <span>{environmentMeta?.name || systemMeta?.environment?.name || "—"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#9CA3AF]">Version</span>
                  <span>{environmentMeta?.version || systemMeta?.environment?.version || "—"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#9CA3AF]">Database</span>
                  <span className={systemMeta?.db?.db_ok ? "text-[#22C55E]" : "text-[#EF4444]"}>
                    {systemMeta?.db?.db_ok ? "Connected" : "Unavailable"}
                  </span>
                </div>
              </div>
            </Card>
          </div>

          <div className="grid gap-6 md:grid-cols-2 mt-6">
            <Card>
              <h2 className="text-lg font-semibold mb-2">Feature Flags</h2>
              <p className="text-sm text-[#9CA3AF] mb-4">Control AI-driven product features.</p>
              <div className="space-y-3">
                {Object.keys(featureFlags).length === 0 && (
                  <p className="text-sm text-[#9CA3AF]">No feature flags configured.</p>
                )}
                {Object.entries(featureFlags).map(([key, value]) => (
                  <div key={key} className="flex items-center justify-between">
                    <span className="text-sm">{key.replace(/_/g, " ")}</span>
                    <Button
                      variant={value ? "secondary" : "primary"}
                      size="sm"
                      disabled={flagsSaving}
                      onClick={() => updateFeatureFlag(key, !value)}
                    >
                      {value ? "On" : "Off"}
                    </Button>
                  </div>
                ))}
              </div>
            </Card>

            <Card>
              <h2 className="text-lg font-semibold mb-2">Admin Permissions</h2>
              <p className="text-sm text-[#9CA3AF] mb-4">Granular controls for admin scope.</p>
              <div className="space-y-3">
                {Object.keys(adminPermissions).length === 0 && (
                  <p className="text-sm text-[#9CA3AF]">No permissions configured.</p>
                )}
                {Object.entries(adminPermissions).map(([key, value]) => (
                  <div key={key} className="flex items-center justify-between">
                    <span className="text-sm">{key.replace(/_/g, " ")}</span>
                    <Button
                      variant={value ? "secondary" : "primary"}
                      size="sm"
                      disabled={permissionsSaving}
                      onClick={() => updatePermission(key, !value)}
                    >
                      {value ? "Enabled" : "Disabled"}
                    </Button>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          <div className="grid gap-6 md:grid-cols-2 mt-6">
            <Card>
              <h2 className="text-lg font-semibold mb-2">Gamification</h2>
              <div className="flex items-center justify-between mb-4">
                <p className="text-sm text-[#475569]">Enable gamified XP, events, and streaks.</p>
                <Button
                  variant={gamificationConfig.enabled ? "secondary" : "primary"}
                  size="sm"
                  disabled={gamificationSaving}
                  onClick={() =>
                    saveGamificationConfig({ ...gamificationConfig, enabled: !gamificationConfig.enabled })
                  }
                >
                  {gamificationConfig.enabled ? "Disable" : "Enable"}
                </Button>
              </div>
              <div className="grid md:grid-cols-3 gap-3">
                <Input
                  label="XP Base"
                  type="number"
                  value={gamificationConfig.xp_base}
                  onChange={(e) =>
                    setGamificationConfig((prev: any) => ({ ...prev, xp_base: Number(e.target.value) }))
                  }
                />
                <Input
                  label="Daily question cap"
                  type="number"
                  value={gamificationConfig.daily_question_cap}
                  onChange={(e) =>
                    setGamificationConfig((prev: any) => ({
                      ...prev,
                      daily_question_cap: Number(e.target.value),
                    }))
                  }
                />
                <Input
                  label="Improvement multiplier"
                  type="number"
                  value={gamificationConfig.improvement_bonus_multiplier}
                  onChange={(e) =>
                    setGamificationConfig((prev: any) => ({
                      ...prev,
                      improvement_bonus_multiplier: Number(e.target.value),
                    }))
                  }
                />
              </div>
              <div className="grid md:grid-cols-3 gap-3 mt-3">
                <Input
                  label="Easy multiplier"
                  type="number"
                  value={gamificationConfig.difficulty_multipliers?.easy}
                  onChange={(e) =>
                    setGamificationConfig((prev: any) => ({
                      ...prev,
                      difficulty_multipliers: {
                        ...(prev.difficulty_multipliers || {}),
                        easy: Number(e.target.value),
                      },
                    }))
                  }
                />
                <Input
                  label="Medium multiplier"
                  type="number"
                  value={gamificationConfig.difficulty_multipliers?.medium}
                  onChange={(e) =>
                    setGamificationConfig((prev: any) => ({
                      ...prev,
                      difficulty_multipliers: {
                        ...(prev.difficulty_multipliers || {}),
                        medium: Number(e.target.value),
                      },
                    }))
                  }
                />
                <Input
                  label="Hard multiplier"
                  type="number"
                  value={gamificationConfig.difficulty_multipliers?.hard}
                  onChange={(e) =>
                    setGamificationConfig((prev: any) => ({
                      ...prev,
                      difficulty_multipliers: {
                        ...(prev.difficulty_multipliers || {}),
                        hard: Number(e.target.value),
                      },
                    }))
                  }
                />
              </div>
              <div className="mt-4 flex justify-end">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => saveGamificationConfig(gamificationConfig)}
                  disabled={gamificationSaving}
                >
                  {gamificationSaving ? "Saving..." : "Save"}
                </Button>
              </div>
            </Card>
          </div>

          <div className="mt-6">
            <Card>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-lg font-semibold">Teacher Assignment Rules</h2>
                  <p className="text-sm text-[#9CA3AF] mt-1">
                    Allow teachers to assign tests directly to classes they teach.
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span
                    className={`
                      px-3 py-1 rounded-full text-sm font-medium
                      ${teacherCanAssign ? "bg-[#22C55E]/10 text-[#22C55E]" : "bg-[#F97316]/10 text-[#F97316]"}
                    `}
                  >
                    {teacherCanAssign ? "ON" : "OFF"}
                  </span>
                  <Button
                    variant={teacherCanAssign ? "secondary" : "primary"}
                    size="sm"
                    disabled={configLoading}
                    onClick={async () => {
                      try {
                        const next = !teacherCanAssign;
                        setTeacherCanAssign(next);
                        await api("/api/config", {
                          method: "PUT",
                          body: JSON.stringify({ teacher_can_assign: next }),
                        });
                        showToast(
                          next ? "Teacher direct assignment enabled" : "Teacher direct assignment disabled",
                          "success"
                        );
                      } catch (err: any) {
                        showToast(err?.message || "Failed to update admin settings", "error");
                      }
                    }}
                  >
                    {teacherCanAssign ? "Disable" : "Enable"}
                  </Button>
                </div>
              </div>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
