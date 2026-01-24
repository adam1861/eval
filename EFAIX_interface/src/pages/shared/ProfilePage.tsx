import { useEffect, useState } from "react";
import { Hero } from "../../components/Hero";
import { Card } from "../../components/Card";
import { Input, Select } from "../../components/Input";
import { Button } from "../../components/Button";
import { useToast } from "../../components/Toast";
import { api } from "../../utils/api";
import { useAuth, PlanLevel } from "../../auth/AuthContext";
import { ProfilePhotoManager } from "../../components/ProfilePhotoManager";

interface ProfileForm {
  fullName: string;
  email: string;
  school: string;
  country: string;
  courseName: string;
}

const DEFAULT_LEARNING_PREFS = {
  dailyGoalMinutes: "15",
  preferredDifficulty: "medium",
  focusTopics: "",
};

export function ProfilePage() {
  const { user: authUser, refresh } = useAuth();
  const [form, setForm] = useState<ProfileForm>({
    fullName: "",
    email: "",
    school: "",
    country: "",
    courseName: "",
  });
  const [learningPrefs, setLearningPrefs] = useState(DEFAULT_LEARNING_PREFS);
  const [planLevel, setPlanLevel] = useState<PlanLevel>("free");
  const [role, setRole] = useState<string>("");
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(false);
  const { showToast } = useToast();

  const difficultyOptions = [
    { value: "easy", label: "Mostly Easy" },
    { value: "medium", label: "Balanced" },
    { value: "hard", label: "Challenge" },
    { value: "mixed", label: "Mixed" },
  ];

  useEffect(() => {
    const loadProfile = async () => {
      try {
        if (authUser) {
          setRole(authUser.role || "");
          setPlanLevel(authUser.planLevel || "free");
          setForm((prev) => ({
            ...prev,
            fullName: authUser.fullName || prev.fullName,
            email: authUser.email || prev.email,
          }));
        }

        setLoading(true);
        const data = await api<{ user: any }>("/api/auth/me");
        const user = data.user || {};
        setRole(user.role || authUser?.role || "");
        setPlanLevel((user.plan_level || user.planLevel || authUser?.planLevel || "free") as PlanLevel);
        setForm((prev) => ({
          ...prev,
          fullName: user.fullName || user.full_name || prev.fullName,
          email: user.email || prev.email,
          school: user.school || "",
          country: user.country || "",
          courseName: user.course_name || user.courseName || "",
        }));
        const prefs = user.learning_preferences || user.learningPreferences || {};
        setLearningPrefs({
          dailyGoalMinutes: String(prefs.daily_goal_minutes ?? 15),
          preferredDifficulty: prefs.preferred_difficulty || "medium",
          focusTopics: Array.isArray(prefs.focus_topics)
            ? prefs.focus_topics.join(", ")
            : prefs.focus_topics || "",
        });
      } catch (err: any) {
        showToast(err?.message || "Failed to load profile", "error");
      } finally {
        setLoading(false);
      }
    };
    loadProfile();
  }, [authUser, showToast]);

  const handleChange =
    (field: keyof ProfileForm) =>
    (e: React.ChangeEvent<HTMLInputElement>) => {
      setForm((prev) => ({ ...prev, [field]: e.target.value }));
    };

  const handleSave = async () => {
    const fullName = form.fullName.trim();
    if (!fullName) {
      showToast("Full name is required", "error");
      return;
    }
    try {
      setSaving(true);
      const payload: any = {
        fullName,
        school: form.school,
        country: form.country,
      };
      if (role === "teacher" && form.courseName) {
        payload.course_name = form.courseName;
      }
      if (role === "student" && planLevel !== "free") {
        if (learningPrefs.dailyGoalMinutes) {
          payload.daily_goal_minutes = learningPrefs.dailyGoalMinutes;
        }
        if (learningPrefs.preferredDifficulty) {
          payload.preferred_difficulty = learningPrefs.preferredDifficulty;
        }
        payload.focus_topics = learningPrefs.focusTopics;
      }

      await api("/api/auth/me", {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      await refresh();
      showToast("Profile updated", "success");
    } catch (err: any) {
      showToast(err?.message || "Failed to update profile", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <Hero title="Profile" description="Update your personal information and photo." />

      <div className="grid gap-6 lg:grid-cols-[1.1fr,2fr] mt-4">
        <Card>
          <ProfilePhotoManager
            currentPhotoUrl={authUser?.photoUrl || ""}
            userName={authUser?.fullName || form.fullName || "User"}
          />
        </Card>

        <Card>
          <div className="space-y-4">
            <h2 className="text-lg font-semibold">Profile Information</h2>
            <Input
              label="Full Name"
              placeholder="Your name"
              value={form.fullName}
              onChange={handleChange("fullName")}
            />
            <Input
              label="Email"
              type="email"
              disabled
              value={form.email}
              onChange={handleChange("email")}
              helperText="Email is managed by the administrator."
            />
            <div className="grid md:grid-cols-2 gap-4">
              <Input
                label="School / Institution"
                placeholder="Your school or institution"
                value={form.school}
                onChange={handleChange("school")}
              />
              <Input
                label="Country"
                placeholder="Your country"
                value={form.country}
                onChange={handleChange("country")}
              />
            </div>
            {role === "teacher" && (
              <Input
                label="Course Name"
                placeholder="e.g., Mathematics, Physics, Computer Science"
                value={form.courseName}
                onChange={handleChange("courseName")}
                helperText="This helps students identify the subject you teach."
              />
            )}
          </div>
        </Card>
      </div>

      {role === "student" && planLevel !== "free" && (
        <div className="mt-6">
          <Card>
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-semibold">Learning Preferences</h2>
                <p className="text-sm text-[#9CA3AF]">
                  Personalize your daily plan, difficulty, and focus concepts.
                </p>
              </div>
              <div className="grid md:grid-cols-2 gap-4">
                <Input
                  label="Daily Goal (minutes)"
                  type="number"
                  min={5}
                  max={180}
                  value={learningPrefs.dailyGoalMinutes}
                  onChange={(e) =>
                    setLearningPrefs((prev) => ({ ...prev, dailyGoalMinutes: e.target.value }))
                  }
                  helperText="Used to build your daily plan."
                />
                <Select
                  label="Preferred Difficulty"
                  options={difficultyOptions}
                  value={learningPrefs.preferredDifficulty}
                  onChange={(e) =>
                    setLearningPrefs((prev) => ({ ...prev, preferredDifficulty: e.target.value }))
                  }
                />
              </div>
              <Input
                label="Focus Topics"
                placeholder="e.g., Loops, Functions"
                value={learningPrefs.focusTopics}
                onChange={(e) => setLearningPrefs((prev) => ({ ...prev, focusTopics: e.target.value }))}
                helperText="Comma-separated topics to prioritize in practice."
              />
            </div>
          </Card>
        </div>
      )}

      {role === "student" && planLevel === "free" && (
        <div className="mt-6">
          <Card>
            <h2 className="text-lg font-semibold">Learning Preferences</h2>
            <p className="text-sm text-[#9CA3AF]">
              Upgrade to Pro to unlock learning preferences and personalized planning.
            </p>
          </Card>
        </div>
      )}

      <div className="mt-6 flex justify-end">
        <Button variant="primary" onClick={handleSave} disabled={saving || loading}>
          {saving ? "Saving..." : "Save Changes"}
        </Button>
      </div>
    </div>
  );
}
