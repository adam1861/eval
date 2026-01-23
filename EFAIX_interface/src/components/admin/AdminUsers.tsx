import { useEffect, useMemo, useState } from "react";
import { ChevronDown, Trash2, UserPlus } from "lucide-react";
import { Hero } from "../Hero";
import { Table } from "../Table";
import { Button } from "../Button";
import { Modal } from "../Modal";
import { Input, Select } from "../Input";
import { Chip } from "../Chip";
import { useToast } from "../Toast";
import { api, peekApiCache } from "../../utils/api";
import { useAuth } from "../../auth/AuthContext";

interface AdminUsersProps {
  schoolIdFilter?: string;
}

type MultiSelectOption = { value: string; label: string };

function MultiSelectDropdown({
  label,
  allLabel,
  options,
  selectedValues,
  onChange,
  disabled,
  placeholder,
}: {
  label: string;
  allLabel: string;
  options: MultiSelectOption[];
  selectedValues: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const display = useMemo(() => {
    if (disabled) return placeholder || "Loading...";
    if (selectedValues.length === 0) return allLabel;
    const byValue = new Map(options.map((o) => [o.value, o.label]));
    const labels = selectedValues.map((v) => byValue.get(v)).filter(Boolean) as string[];
    if (labels.length === 0) return allLabel;
    if (labels.length === 1) return labels[0];
    return `${labels[0]} +${labels.length - 1}`;
  }, [allLabel, disabled, options, placeholder, selectedValues]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest(`[data-ms-root="${label}"]`)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open, label]);

  const isAll = selectedValues.length === 0;

  const toggleValue = (value: string) => {
    onChange(selectedValues.includes(value) ? selectedValues.filter((v) => v !== value) : [...selectedValues, value]);
  };

  return (
    <div className="w-full" data-ms-root={label}>
      <p className="text-xs text-[#9CA3AF] mb-2">{label}</p>
      <div className="relative">
        <button
          type="button"
          disabled={disabled}
          onClick={() => setOpen((v) => !v)}
          className={`w-full glass rounded-xl px-3 py-2 flex items-center justify-between gap-3 ${
            disabled ? "opacity-60 cursor-not-allowed" : "hover:bg-[#1865c1]/10"
          }`}
          aria-expanded={open}
        >
          <span className="text-sm text-[#475569] truncate">{display}</span>
          <ChevronDown size={16} className="text-[#9CA3AF] shrink-0" />
        </button>

        {open && !disabled && (
          <div className="absolute z-50 mt-2 w-full glass rounded-xl p-2 shadow-xl">
            <button
              type="button"
              onClick={() => onChange([])}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors ${
                isAll ? "bg-[#1865c1]/10 text-[#1865c1]" : "hover:bg-[#1865c1]/10 text-[#475569]"
              }`}
            >
              <span>{allLabel}</span>
              <input type="checkbox" checked={isAll} readOnly />
            </button>

            <div className="max-h-60 overflow-y-auto mt-1">
              {options.map((o) => {
                const checked = selectedValues.includes(o.value);
                return (
                  <button
                    key={o.value}
                    type="button"
                    onClick={() => toggleValue(o.value)}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors ${
                      checked ? "bg-[#1865c1]/10 text-[#1865c1]" : "hover:bg-[#1865c1]/10 text-[#475569]"
                    }`}
                  >
                    <span className="truncate">{o.label}</span>
                    <input type="checkbox" checked={checked} readOnly />
                  </button>
                );
              })}
              {options.length === 0 && (
                <p className="text-sm text-[#9CA3AF] px-3 py-2">{placeholder || "No options"}</p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function AdminUsers({ schoolIdFilter }: AdminUsersProps) {
  const { user: currentUser } = useAuth();
  const isSuperadmin = currentUser?.role === "superadmin";
  const isScopedToSchool = Boolean(schoolIdFilter);
  const currentPlan = currentUser?.planLevel || "free";
  const isSchoolPlan = (plan: string) => plan === "school" || plan === "school_advanced";
  const scopedPlan = currentPlan === "school_advanced" ? "school_advanced" : "school";
  const cachedUsers = useMemo(() => peekApiCache<{ users: any[] }>("/api/users").value, []);
  const cachedClasses = useMemo(() => peekApiCache<{ classes: any[] }>("/api/classes").value, []);
  const cachedSchools = useMemo(() => peekApiCache<{ schools: any[] }>("/api/schools").value, []);
  const cachedAudit = useMemo(() => peekApiCache<{ logs: any[] }>("/api/audit?limit=6").value, []);
  const [showAddModal, setShowAddModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedRoles, setSelectedRoles] = useState<string[]>([]);
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>([]);
  const { showToast } = useToast();

  const [users, setUsers] = useState<any[]>(cachedUsers?.users || []);
  const [loading, setLoading] = useState(!cachedUsers);
  const [classes, setClasses] = useState<any[]>(cachedClasses?.classes || []);
  const [classesLoading, setClassesLoading] = useState(!cachedClasses);
  const [schools, setSchools] = useState<any[]>(cachedSchools?.schools || []);
  const [schoolsLoading, setSchoolsLoading] = useState(isSuperadmin ? !cachedSchools : false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkRole, setBulkRole] = useState("student");
  const [bulkLoading, setBulkLoading] = useState(false);
  const [auditLogs, setAuditLogs] = useState<any[]>(cachedAudit?.logs || []);
  const [auditLoading, setAuditLoading] = useState(false);
  const [addingUser, setAddingUser] = useState(false);
  const [deletingUsers, setDeletingUsers] = useState<Set<string>>(new Set());
  const [updatingUsers, setUpdatingUsers] = useState<Set<string>>(new Set());

  const [newUser, setNewUser] = useState({
    name: "",
    email: "",
    password: "",
    role: "student",
    school: "",
    country: "",
    plan_level: "free",
    school_id: "",
  });

  const planOptions = ["free", "pro", "school", "school_advanced"];
  const planSelectOptions = planOptions.map((plan) => ({
    value: plan,
    label:
      plan === "free"
        ? "Free"
        : plan === "pro"
          ? "Pro"
          : plan === "school_advanced"
            ? "School Advanced"
            : "School Basic",
  }));

  const schoolPlanById = useMemo(() => {
    const map: Record<string, string> = {};
    (schools || []).forEach((s: any) => {
      const sid = String(s?.id || "");
      if (!sid) return;
      const plan = String(s?.plan_level || s?.planLevel || "school");
      map[sid] = plan === "school_advanced" ? "school_advanced" : "school";
    });
    return map;
  }, [schools]);

  const getSchoolPlan = (schoolId: string) => schoolPlanById[String(schoolId || "")] || "school";

  const fetchUsers = async () => {
    try {
      const data = await api<{ users: any[] }>('/api/users');
      setUsers(data.users || []);
    } catch (err: any) {
      showToast(err?.message || "Failed to load users", "error");
    } finally {
      setLoading(false);
    }
  };

  const fetchClasses = async () => {
    setClassesLoading(true);
    try {
      const endpoint = isSuperadmin && schoolIdFilter ? `/api/classes?school_id=${schoolIdFilter}` : "/api/classes";
      const data = await api<{ classes: any[] }>(endpoint);
      setClasses(data.classes || []);
    } catch {
      setClasses([]);
    } finally {
      setClassesLoading(false);
    }
  };

  const fetchAuditLogs = async () => {
    setAuditLoading(true);
    try {
      const data = await api<{ logs: any[] }>("/api/audit?limit=6");
      setAuditLogs(data.logs || []);
    } catch {
      setAuditLogs([]);
    } finally {
      setAuditLoading(false);
    }
  };

  const fetchSchools = async () => {
    if (!isSuperadmin) return;
    setSchoolsLoading(true);
    try {
      const data = await api<{ schools: any[] }>("/api/schools");
      setSchools(data.schools || []);
    } catch {
      setSchools([]);
    } finally {
      setSchoolsLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
    fetchAuditLogs();
  }, []);

  useEffect(() => {
    fetchClasses();
  }, [isSuperadmin, schoolIdFilter]);

  useEffect(() => {
    fetchSchools();
  }, [isSuperadmin]);

  useEffect(() => {
    if (!isScopedToSchool) return;
    const scopedSchool = (schools || []).find((s: any) => String(s?.id || "") === String(schoolIdFilter || ""));
    const scopedPlanLevel = schoolPlanById[String(schoolIdFilter || "")] || "school";
    setNewUser((prev) => ({
      ...prev,
      plan_level: scopedPlanLevel,
      school_id: schoolIdFilter || "",
      school: scopedSchool ? String(scopedSchool.name || "") : prev.school,
    }));
  }, [isScopedToSchool, schoolIdFilter, schools, schoolPlanById]);

  useEffect(() => {
    if (!showAddModal || !isSuperadmin || isScopedToSchool) return;
    const needsSchool =
      newUser.plan_level === "school" || (newUser.role !== "student" && newUser.role !== "superadmin");
    if (!needsSchool || newUser.school_id) return;
    const firstSchool = (schools || []).find((s: any) => String(s?.id || ""));
    if (!firstSchool) return;
    setNewUser((prev) => ({
      ...prev,
      school_id: String(firstSchool.id || ""),
      school: prev.school || String(firstSchool.name || ""),
      plan_level: getSchoolPlan(String(firstSchool.id || "")),
    }));
  }, [showAddModal, isSuperadmin, isScopedToSchool, newUser.plan_level, newUser.role, newUser.school_id, schools]);

  const handleAddUser = async () => {
    if (!newUser.name || !newUser.email || !newUser.password) {
      showToast("Please fill in all required fields", "error");
      return;
    }

    if (newUser.password.length < 8) {
      showToast("Password must be at least 8 characters", "error");
      return;
    }

    if (
      isSuperadmin &&
      !schoolIdFilter &&
      (newUser.role === "admin" || newUser.role === "teacher" || isSchoolPlan(newUser.plan_level)) &&
      !newUser.school_id
    ) {
      showToast("Select a school for this user", "error");
      return;
    }

    setAddingUser(true);
    try {
      const schoolIdToUse = isSuperadmin ? (newUser.school_id || schoolIdFilter || "") : undefined;
      const planToUse = isSuperadmin
        ? schoolIdToUse
          ? getSchoolPlan(schoolIdToUse)
          : newUser.plan_level
        : undefined;
      await api('/api/users', {
        method: 'POST',
        body: JSON.stringify({
          full_name: newUser.name,
          email: newUser.email,
          password: newUser.password,
          role: newUser.role,
          school: newUser.school,
          country: newUser.country,
          plan_level: planToUse,
          school_id: schoolIdToUse,
        }),
      });
      showToast("User added successfully", "success");
      setShowAddModal(false);
      setNewUser({
        name: "",
        email: "",
        password: "",
        role: "student",
        school: "",
        country: "",
        plan_level: isScopedToSchool ? getSchoolPlan(String(schoolIdFilter || "")) : "free",
        school_id: schoolIdFilter || "",
      });
      fetchUsers();
    } catch (err: any) {
      showToast(err?.message || "Failed to add user", "error");
    } finally {
      setAddingUser(false);
    }
  };

  const handleDeleteUser = async (userId: string) => {
    setDeletingUsers((prev) => new Set(prev).add(userId));
    try {
      await api(`/api/users/${userId}`, { method: 'DELETE' });
      showToast("User deleted", "info");
      fetchUsers();
      fetchAuditLogs();
    } catch (err: any) {
      showToast(err?.message || "Failed to delete", "error");
    } finally {
      setDeletingUsers((prev) => {
        const next = new Set(prev);
        next.delete(userId);
        return next;
      });
    }
  };

  const roleOptions = useMemo(() => {
    const base = [
      { value: "student", label: "Student" },
      { value: "teacher", label: "Teacher" },
    ];
    const adminOptions = [...base, { value: "admin", label: "Admin" }];
    if (!isSuperadmin) return base;
    if (isScopedToSchool) return adminOptions;
    return [...adminOptions, { value: "superadmin", label: "Superadmin" }];
  }, [isScopedToSchool, isSuperadmin]);

  const roleSelectOptions = useMemo(() => {
    const base = ["student", "teacher"];
    const adminOptions = [...base, "admin"];
    if (!isSuperadmin) return base;
    if (isScopedToSchool) return adminOptions;
    return [...adminOptions, "superadmin"];
  }, [isScopedToSchool, isSuperadmin]);

  const schoolOptions = useMemo(
    () => (schools || []).map((s: any) => ({ value: String(s?.id || ""), label: String(s?.name || "School") })).filter((s: any) => s.value),
    [schools],
  );


  const userClassIdsByUserId = useMemo(() => {
    const map: Record<string, string[]> = {};
    (classes || []).forEach((cls: any) => {
      const classId = String(cls?.id || "");
      if (!classId) return;
      const members = [
        ...(Array.isArray(cls?.students) ? cls.students : []),
        ...(Array.isArray(cls?.teachers) ? cls.teachers : []),
      ].map((id: any) => String(id || "")).filter(Boolean);

      members.forEach((userId) => {
        map[userId] = map[userId] || [];
        if (!map[userId].includes(classId)) map[userId].push(classId);
      });
    });
    return map;
  }, [classes]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const roleFilter = selectedRoles.length === 0 ? null : new Set(selectedRoles);
    const classFilter = selectedClassIds.length === 0 ? null : new Set(selectedClassIds);

    return (Array.isArray(users) ? users : [])
      .map((u) => ({
        ...u,
        name: u.name || u.full_name || u.fullName || u.email || "Unknown",
        email: u.email || "",
      }))
      .filter((user) => {
        const userId = String(user.id || "");
        const role = String(user.role || "").toLowerCase();
        const classIds = userClassIdsByUserId[userId] || [];
        const userSchoolId = String(user.school_id || user.schoolId || "");

        const matchesRole = roleFilter ? roleFilter.has(role) : true;
        const matchesClass = classFilter ? classIds.some((cid) => classFilter.has(cid)) : true;
        const matchesSchool = schoolIdFilter ? userSchoolId === schoolIdFilter : true;

        if (!q) return matchesRole && matchesClass && matchesSchool;
        const name = String(user.name || "").toLowerCase();
        const email = String(user.email || "").toLowerCase();
        return matchesRole && matchesClass && matchesSchool && (name.includes(q) || email.includes(q));
      });
  }, [users, searchQuery, selectedRoles, selectedClassIds, userClassIdsByUserId, schoolIdFilter]);

  const classOptions = useMemo(
    () => (classes || []).map((c: any) => ({ value: String(c?.id || ""), label: String(c?.name || "Class") })).filter((c: any) => c.value),
    [classes],
  );

  const handleRoleChange = async (user: any, role: string) => {
    const userId = String(user.id || "");
    setUpdatingUsers((prev) => new Set(prev).add(userId));
    try {
      const payload: any = { role };
      if (isSuperadmin) {
        if (role === "admin" || role === "teacher") {
          const schoolId = String(user.school_id || user.schoolId || schoolIdFilter || "");
          if (!schoolId) {
            showToast("Select a school before promoting to admin or teacher.", "error");
            return;
          }
          payload.plan_level = getSchoolPlan(schoolId);
          payload.school_id = schoolId;
        }
        if (role === "superadmin") {
          payload.plan_level = "pro";
        }
      }
      await api(`/api/users/${userId}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      showToast("Role updated", "success");
      fetchUsers();
      fetchAuditLogs();
    } catch (err: any) {
      showToast(err?.message || "Failed to update role", "error");
    } finally {
      setUpdatingUsers((prev) => {
        const next = new Set(prev);
        next.delete(userId);
        return next;
      });
    }
  };

  const handlePlanChange = async (user: any, nextPlan: string) => {
    if (!isSuperadmin) return;
    const userId = String(user.id || "");
    const role = String(user.role || "").toLowerCase();
    const normalizedPlan = String(nextPlan || "").toLowerCase();
    if (!planOptions.includes(normalizedPlan)) return;
    if (String(user.school_id || user.schoolId || "")) {
      showToast("School plans are managed by the school settings.", "info");
      return;
    }
    if ((normalizedPlan === "free" || normalizedPlan === "pro") && role !== "student" && role !== "superadmin") {
      showToast("Only student accounts can be moved between Free/Pro.", "info");
      return;
    }
    const nextSchoolId = isSchoolPlan(normalizedPlan) ? String(user.school_id || user.schoolId || schoolIdFilter || "") : "";
    if (isSchoolPlan(normalizedPlan) && !nextSchoolId) {
      showToast("Select a school before assigning a School plan.", "error");
      return;
    }
    setUpdatingUsers((prev) => new Set(prev).add(userId));
    try {
      await api(`/api/users/${userId}`, {
        method: "PUT",
        body: JSON.stringify({
          plan_level: normalizedPlan,
          ...(isSchoolPlan(normalizedPlan) ? { school_id: nextSchoolId } : {}),
        }),
      });
      showToast("Plan updated", "success");
      fetchUsers();
    } catch (err: any) {
      showToast(err?.message || "Failed to update plan", "error");
    } finally {
      setUpdatingUsers((prev) => {
        const next = new Set(prev);
        next.delete(userId);
        return next;
      });
    }
  };

  const handleSchoolChange = async (user: any, nextSchoolId: string) => {
    if (!isSuperadmin) return;
    const userId = String(user.id || "");
    if (!nextSchoolId) return;
    setUpdatingUsers((prev) => new Set(prev).add(userId));
    try {
      const nextPlan = getSchoolPlan(nextSchoolId);
      await api(`/api/users/${userId}`, {
        method: "PUT",
        body: JSON.stringify({ plan_level: nextPlan, school_id: nextSchoolId }),
      });
      showToast("School updated", "success");
      fetchUsers();
    } catch (err: any) {
      showToast(err?.message || "Failed to update school", "error");
    } finally {
      setUpdatingUsers((prev) => {
        const next = new Set(prev);
        next.delete(userId);
        return next;
      });
    }
  };

  const handleStatusChange = async (userId: string, status: string) => {
    setUpdatingUsers((prev) => new Set(prev).add(userId));
    try {
      await api(`/api/users/${userId}`, {
        method: "PUT",
        body: JSON.stringify({ status }),
      });
      showToast("Status updated", "success");
      fetchUsers();
      fetchAuditLogs();
    } catch (err: any) {
      showToast(err?.message || "Failed to update status", "error");
    } finally {
      setUpdatingUsers((prev) => {
        const next = new Set(prev);
        next.delete(userId);
        return next;
      });
    }
  };

  const allIds = useMemo(() => filteredUsers.map((u) => String(u.id)), [filteredUsers]);
  const allSelected = allIds.length > 0 && allIds.every((id) => selectedIds.includes(id));

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(allIds);
    }
  };

  const toggleSelected = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const runBulkAction = async (action: string) => {
    if (selectedIds.length === 0) {
      showToast("Select at least one user", "error");
      return;
    }
    if (action === "delete") {
      const confirmed = window.confirm(
        `Delete ${selectedIds.length} user${selectedIds.length === 1 ? "" : "s"} permanently? This cannot be undone.`
      );
      if (!confirmed) return;
    }
    setBulkLoading(true);
    try {
      const payload: any = { action, user_ids: selectedIds };
      if (action === "role") payload.role = bulkRole;
      const res = await api<any>("/api/users/bulk", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      if (action === "delete") {
        const deleted = Number(res?.deleted ?? 0);
        const failed = Array.isArray(res?.failed) ? res.failed : [];
        if (failed.length > 0) {
          showToast(`Deleted ${deleted}. Failed to delete ${failed.length}.`, "error");
        } else {
          showToast(`Deleted ${deleted}.`, "success");
        }
      } else {
        showToast("Bulk action applied", "success");
      }
      setSelectedIds([]);
      fetchUsers();
      fetchAuditLogs();
    } catch (err: any) {
      showToast(err?.message || "Bulk action failed", "error");
    } finally {
      setBulkLoading(false);
    }
  };

  const formatDate = (value?: string) => {
    if (!value) return "—";
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return "—";
    return d.toLocaleDateString();
  };

  const renderRisk = (user: any) => {
    if (user.role !== "student") return <span className="text-xs text-[#9CA3AF]">—</span>;
    if (!user.risk) return <Chip variant="default" size="sm">Unknown</Chip>;
    const label = String(user.risk.label || "unknown");
    const score = user.risk.score != null ? `${user.risk.score}` : "--";
    const variant =
      label === "high" ? "error" : label === "medium" ? "warning" : label === "low" ? "success" : "default";
    return (
      <Chip variant={variant} size="sm">
        {label.toUpperCase()} · {score}
      </Chip>
    );
  };

  const columns = [
    {
      key: "select",
      label: (
        <input
          type="checkbox"
          checked={allSelected}
          onChange={toggleSelectAll}
          onClick={(e) => e.stopPropagation()}
        />
      ),
      render: (user: any) => (
        <input
          type="checkbox"
          checked={selectedIds.includes(String(user.id))}
          onChange={() => toggleSelected(String(user.id))}
          onClick={(e) => e.stopPropagation()}
        />
      ),
    },
    { key: "name", label: "Name" },
    { key: "email", label: "Email" },
    {
      key: "role",
      label: "Role",
      render: (user: any) => (
        <div className="flex items-center gap-2">
          <Chip
            variant={
              user.role === "admin" || user.role === "superadmin" ? "error" :
              user.role === "teacher" ? "secondary" : "primary"
            }
            size="sm"
          >
            {user.role}
          </Chip>
          <select
            className="glass rounded-lg px-2 py-1 text-sm outline-none disabled:opacity-50 disabled:cursor-not-allowed"
            value={user.role}
            onChange={(e) => handleRoleChange(user, e.target.value)}
            disabled={updatingUsers.has(user.id)}
          >
            {roleSelectOptions.map((role) => (
              <option key={role} value={role}>
                {role.charAt(0).toUpperCase() + role.slice(1)}
              </option>
            ))}
            {!isSuperadmin && user.role === "superadmin" && (
              <option value="superadmin" disabled>
                Superadmin
              </option>
            )}
          </select>
        </div>
      ),
    },
    {
      key: "status",
      label: "Status",
      render: (user: any) => (
        <div className="flex items-center gap-2">
          <Chip
            variant={
              user.status === "suspended"
                ? "error"
                : user.status === "invited"
                ? "warning"
                : "success"
            }
            size="sm"
          >
            {user.status || "active"}
          </Chip>
          <select
            className="glass rounded-lg px-2 py-1 text-sm outline-none disabled:opacity-50 disabled:cursor-not-allowed"
            value={user.status || "active"}
            onChange={(e) => handleStatusChange(user.id, e.target.value)}
            disabled={updatingUsers.has(user.id)}
          >
            <option value="active">Active</option>
            <option value="invited">Invited</option>
            <option value="suspended">Suspended</option>
          </select>
        </div>
      ),
    },
    ...(isSuperadmin
      ? [
          {
            key: "plan_level",
            label: "Level",
            render: (user: any) => {
              const role = String(user.role || "").toLowerCase();
              const planLevel = String(user.plan_level || user.planLevel || "free");
              const hasSchool = String(user.school_id || user.schoolId || "");
              if (role === "superadmin") {
                return <span className="text-xs text-[#9CA3AF]">System</span>;
              }
              if (role !== "student") {
                return <span className="text-xs text-[#9CA3AF]">School</span>;
              }
              if (hasSchool) {
                return (
                  <span className="text-xs text-[#9CA3AF]">
                    {planLevel === "school_advanced" ? "School Advanced" : "School Basic"}
                  </span>
                );
              }
              return (
                <select
                  value={planLevel}
                  onChange={(e) => handlePlanChange(user, e.target.value)}
                  className="text-xs bg-white/60 border border-[#E2E8F0] rounded-md px-2 py-1"
                  disabled={updatingUsers.has(user.id) || isScopedToSchool}
                >
                  {planSelectOptions.map((plan) => (
                    <option key={plan.value} value={plan.value}>
                      {plan.label}
                    </option>
                  ))}
                </select>
              );
            },
          },
          {
            key: "school",
            label: "School",
            render: (user: any) => {
              const planLevel = String(user.plan_level || user.planLevel || "free");
              if (!isSchoolPlan(planLevel)) return <span className="text-xs text-[#9CA3AF]">—</span>;
              const current = String(user.school_id || user.schoolId || "");
              const name = (schools || []).find((s: any) => String(s?.id || "") === current)?.name;
              return (
                <select
                  value={current}
                  onChange={(e) => handleSchoolChange(user, e.target.value)}
                  className="text-xs bg-white/60 border border-[#E2E8F0] rounded-md px-2 py-1"
                  disabled={updatingUsers.has(user.id) || schoolsLoading || isScopedToSchool}
                >
                  <option value="">{name || "Select school"}</option>
                  {schoolOptions.map((school) => (
                    <option key={school.value} value={school.value}>
                      {school.label}
                    </option>
                  ))}
                </select>
              );
            },
          },
        ]
      : []),
    { key: "risk", label: "Risk", render: (user: any) => renderRisk(user) },
    { key: "last_active_at", label: "Last Active", render: (user: any) => formatDate(user.last_active_at) },
    {
      key: "actions",
      label: "Actions",
      render: (user: any) => (
        <Button
          variant="destructive"
          size="sm"
          icon={Trash2}
          loading={deletingUsers.has(user.id)}
          onClick={(e) => {
            e.stopPropagation();
            handleDeleteUser(user.id);
          }}
        >
          Delete
        </Button>
      ),
    },
  ];

  return (
    <div>
      <Hero
        title="User Management"
        description="Add, edit, and manage all platform users across roles"
        primaryAction={{
          label: "Add User",
          icon: UserPlus,
          onClick: () => setShowAddModal(true),
        }}
      />

      {/* Filters */}
      <div className="flex flex-col gap-4 mb-6">
        <div className="glass rounded-2xl p-4">
          <div className="grid grid-cols-1 lg:grid-cols-[240px,240px,1fr] gap-4 items-start">
            <MultiSelectDropdown
              label="Roles"
              allLabel="All roles"
              options={roleOptions}
              selectedValues={selectedRoles}
              onChange={setSelectedRoles}
            />

            <MultiSelectDropdown
              label="Classes"
              allLabel="Any class"
              options={classOptions}
              selectedValues={selectedClassIds}
              onChange={setSelectedClassIds}
              disabled={classesLoading}
              placeholder={classesLoading ? "Loading..." : "No classes"}
            />

            <div className="w-full">
              <p className="text-xs text-[#9CA3AF] mb-2">Search</p>
              <Input
                type="text"
                placeholder="Search users..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="px-3 py-2"
              />
            </div>
          </div>
        </div>
      </div>

      {selectedIds.length > 0 && (
        <div className="glass rounded-2xl p-4 mb-6 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-sm font-semibold">Bulk actions</p>
            <p className="text-xs text-[#9CA3AF]">{selectedIds.length} users selected</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" loading={bulkLoading} onClick={() => runBulkAction("activate")}>
              Activate
            </Button>
            <Button variant="secondary" size="sm" loading={bulkLoading} onClick={() => runBulkAction("invite")}>
              Invite
            </Button>
            <Button variant="destructive" size="sm" loading={bulkLoading} onClick={() => runBulkAction("suspend")}>
              Suspend
            </Button>
            <Button variant="tertiary" size="sm" loading={bulkLoading} onClick={() => runBulkAction("delete")}>
              Delete
            </Button>
            <div className="flex items-center gap-2">
              <select
                className="glass rounded-lg px-2 py-1 text-sm outline-none disabled:opacity-50 disabled:cursor-not-allowed"
                value={bulkRole}
                onChange={(e) => setBulkRole(e.target.value)}
                disabled={bulkLoading}
              >
                {roleSelectOptions.map((role) => (
                  <option key={role} value={role}>
                    {role.charAt(0).toUpperCase() + role.slice(1)}
                  </option>
                ))}
              </select>
              <Button variant="primary" size="sm" loading={bulkLoading} onClick={() => runBulkAction("role")}>
                Change Role
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Users Table */}
      <Table data={filteredUsers} columns={columns} loading={loading} />

      {/* Audit Log */}
      <div className="glass rounded-2xl p-6 mt-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-lg">Role & Status Audit</h3>
            <p className="text-xs text-[#9CA3AF]">Recent changes across the platform.</p>
          </div>
          <Button variant="tertiary" size="sm" onClick={fetchAuditLogs} disabled={auditLoading}>
            {auditLoading ? "Refreshing..." : "Refresh"}
          </Button>
        </div>
        {auditLogs.length === 0 ? (
          <p className="text-sm text-[#9CA3AF]">No audit events yet.</p>
        ) : (
          <div className="space-y-3">
            {auditLogs.map((entry) => (
              <div key={entry.id} className="flex items-center justify-between p-3 rounded-xl bg-[#1865c1]/10">
                <div>
                  <p className="text-sm">
                    <span className="font-medium">{entry.actor_name || "System"}</span>{" "}
                    <span className="text-[#9CA3AF]">{entry.action?.replace(/_/g, " ")}</span>
                  </p>
                  <p className="text-xs text-[#9CA3AF]">{entry.created_at}</p>
                </div>
                <Chip variant="info" size="sm">
                  {entry.target_type}
                </Chip>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add User Modal */}
      <Modal
        isOpen={showAddModal}
        onClose={() => setShowAddModal(false)}
        title="Add New User"
        description="Create a new user account"
        footer={
          <>
            <Button variant="tertiary" onClick={() => setShowAddModal(false)} disabled={addingUser}>
              Cancel
            </Button>
            <Button variant="primary" onClick={handleAddUser} loading={addingUser}>
              Add User
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input
            label="Full Name *"
            value={newUser.name}
            onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
            placeholder="John Doe"
          />
          <Input
            label="Email *"
            type="email"
            value={newUser.email}
            onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
            placeholder="john@example.com"
          />
          <Input
            label="Password *"
            type="password"
            value={newUser.password}
            onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
            placeholder="••••••••"
          />
          <Select
            label="Role *"
            options={roleOptions}
            value={newUser.role}
            onChange={(e) => {
              const role = e.target.value;
              setNewUser((prev) => ({
                ...prev,
                role,
                plan_level:
                  role === "superadmin"
                    ? "pro"
                    : role === "student"
                      ? prev.school_id
                        ? getSchoolPlan(prev.school_id)
                        : prev.plan_level === "pro"
                          ? "pro"
                          : "free"
                      : prev.school_id
                        ? getSchoolPlan(prev.school_id)
                        : "school",
              }));
            }}
          />
          {isSuperadmin && !isScopedToSchool && newUser.role === "student" && !newUser.school_id && (
            <Select
              label="Plan Level"
              options={planSelectOptions}
              value={newUser.plan_level}
              onChange={(e) => setNewUser({ ...newUser, plan_level: e.target.value })}
            />
          )}
          {isSuperadmin && !isScopedToSchool && newUser.role !== "superadmin" && (
            <Select
              label="School"
              options={schoolOptions}
              value={newUser.school_id}
              onChange={(e) => {
                const nextId = e.target.value;
                const match = (schools || []).find((s: any) => String(s?.id || "") === String(nextId));
                setNewUser((prev) => {
                  const nextSchool = match ? String(match.name || "") : "";
                  const next: typeof prev = {
                    ...prev,
                    school_id: nextId,
                    school: nextSchool || prev.school,
                  };
                  if (nextId) {
                    next.plan_level = getSchoolPlan(nextId);
                  } else if (prev.role === "student") {
                    next.plan_level = prev.plan_level === "pro" ? "pro" : "free";
                  } else if (prev.role !== "superadmin") {
                    next.plan_level = "school";
                  }
                  return next;
                });
              }}
              disabled={schoolsLoading}
            />
          )}
          <Input
            label="School / Institution"
            value={newUser.school}
            onChange={(e) => setNewUser({ ...newUser, school: e.target.value })}
            placeholder="Stanford University"
          />
          <Input
            label="Country"
            value={newUser.country}
            onChange={(e) => setNewUser({ ...newUser, country: e.target.value })}
            placeholder="United States"
          />
        </div>
      </Modal>
    </div>
  );
}
