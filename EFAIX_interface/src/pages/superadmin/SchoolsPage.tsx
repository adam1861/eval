import { useEffect, useMemo, useState } from "react";
import { Plus, UserCog } from "lucide-react";
import { Hero } from "../../components/Hero";
import { Table } from "../../components/Table";
import { Button } from "../../components/Button";
import { Modal } from "../../components/Modal";
import { Input, Select } from "../../components/Input";
import { Card } from "../../components/Card";
import { Chip } from "../../components/Chip";
import { useToast } from "../../components/Toast";
import { api } from "../../utils/api";
import { AdminClasses } from "../../components/admin/AdminClasses";
import { AdminUsers } from "../../components/admin/AdminUsers";

export function SuperadminSchoolsPage() {
  const { showToast } = useToast();
  const [schools, setSchools] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [usersLoading, setUsersLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showAssignAdminModal, setShowAssignAdminModal] = useState(false);
  const [assigningSchoolId, setAssigningSchoolId] = useState<string | null>(null);
  const [selectedAdminId, setSelectedAdminId] = useState<string>("");
  const [newSchoolName, setNewSchoolName] = useState("");
  const [newSchoolPlan, setNewSchoolPlan] = useState("school");
  const [creating, setCreating] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [selectedSchoolId, setSelectedSchoolId] = useState<string | null>(null);

  const fetchSchools = async () => {
    setLoading(true);
    try {
      const data = await api<{ schools: any[] }>("/api/schools");
      setSchools(data.schools || []);
    } catch (err: any) {
      showToast(err?.message || "Failed to load schools", "error");
    } finally {
      setLoading(false);
    }
  };

  const fetchUsers = async () => {
    setUsersLoading(true);
    try {
      const data = await api<{ users: any[] }>("/api/users");
      setUsers(data.users || []);
    } catch (err: any) {
      // Silently fail - users might not have access
      setUsers([]);
    } finally {
      setUsersLoading(false);
    }
  };

  useEffect(() => {
    fetchSchools();
    fetchUsers();
  }, []);

  const selectedSchool = useMemo(
    () => schools.find((s) => String(s.id || "") === String(selectedSchoolId || "")) || null,
    [schools, selectedSchoolId],
  );

  // Get admin users not already assigned to another school (or assigned to the current school)
  const availableAdmins = useMemo(() => {
    const assignedAdminIds = new Set(
      schools
        .filter((s) => s.admin_id || s.adminId)
        .filter((s) => String(s.id || "") !== String(assigningSchoolId || ""))
        .map((s) => String(s.admin_id || s.adminId || ""))
    );
    return users.filter(
      (u) =>
        String(u.role || "").toLowerCase() === "admin" &&
        !assignedAdminIds.has(String(u.id || ""))
    );
  }, [users, schools, assigningSchoolId]);

  // Map admin ID to admin name for display
  const adminNameById = useMemo(() => {
    const map: Record<string, string> = {};
    users.forEach((u) => {
      const uid = String(u.id || "");
      if (uid) {
        map[uid] = u.name || u.full_name || u.fullName || u.email || "Unknown";
      }
    });
    return map;
  }, [users]);

  const handleCreateSchool = async () => {
    const name = newSchoolName.trim();
    if (!name) {
      showToast("School name is required", "error");
      return;
    }
    setCreating(true);
    try {
      await api("/api/schools", {
        method: "POST",
        body: JSON.stringify({ name, plan_level: newSchoolPlan }),
      });
      showToast("School created", "success");
      setShowCreateModal(false);
      setNewSchoolName("");
      setNewSchoolPlan("school");
      fetchSchools();
    } catch (err: any) {
      showToast(err?.message || "Failed to create school", "error");
    } finally {
      setCreating(false);
    }
  };

  const openAssignAdminModal = (schoolId: string) => {
    const school = schools.find((s) => String(s.id || "") === schoolId);
    setAssigningSchoolId(schoolId);
    setSelectedAdminId(String(school?.admin_id || school?.adminId || ""));
    setShowAssignAdminModal(true);
  };

  const handleAssignAdmin = async () => {
    if (!assigningSchoolId) return;
    setAssigning(true);
    try {
      await api(`/api/schools/${assigningSchoolId}`, {
        method: "PUT",
        body: JSON.stringify({ admin_id: selectedAdminId || null }),
      });
      showToast(selectedAdminId ? "Admin assigned successfully" : "Admin removed from school", "success");
      setShowAssignAdminModal(false);
      setAssigningSchoolId(null);
      setSelectedAdminId("");
      fetchSchools();
    } catch (err: any) {
      showToast(err?.message || "Failed to assign admin", "error");
    } finally {
      setAssigning(false);
    }
  };

  const columns = [
    { key: "name", label: "School" },
    { key: "status", label: "Status" },
    {
      key: "plan_level",
      label: "Plan",
      render: (school: any) => (
        <Chip variant="secondary" size="sm">
          {school.plan_level === "school_advanced" ? "School Advanced" : "School Basic"}
        </Chip>
      ),
    },
    {
      key: "admin",
      label: "Admin",
      render: (school: any) => {
        const adminId = String(school.admin_id || school.adminId || "");
        const adminName = adminId ? adminNameById[adminId] : null;
        return adminName ? (
          <Chip variant="secondary" size="sm">
            {adminName}
          </Chip>
        ) : (
          <span className="text-xs text-[#9CA3AF]">Not assigned</span>
        );
      },
    },
    { key: "createdAt", label: "Created" },
    {
      key: "actions",
      label: "Actions",
      render: (school: any) => (
        <div className="flex items-center gap-2">
          <Button
            variant="tertiary"
            size="sm"
            icon={UserCog}
            onClick={(e) => {
              e.stopPropagation();
              openAssignAdminModal(String(school.id || ""));
            }}
          >
            Assign Admin
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setSelectedSchoolId(String(school.id || ""))}
          >
            Manage
          </Button>
        </div>
      ),
    },
  ];

  const assigningSchool = useMemo(
    () => schools.find((s) => String(s.id || "") === String(assigningSchoolId || "")) || null,
    [schools, assigningSchoolId],
  );

  return (
    <div>
      <Hero
        title="Schools"
        description="Create schools and manage their classes and users"
        primaryAction={{
          label: "Create School",
          icon: Plus,
          onClick: () => setShowCreateModal(true),
        }}
      />

      <Table data={schools} columns={columns} loading={loading} />

      {selectedSchool && (
        <div className="mt-8 space-y-6">
          <Card>
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div>
                <h2 className="text-lg font-semibold">{selectedSchool.name}</h2>
                <p className="text-sm text-[#9CA3AF]">Status: {selectedSchool.status || "active"}</p>
                <p className="text-sm text-[#9CA3AF]">
                  Plan: {selectedSchool.plan_level === "school_advanced" ? "School Advanced" : "School Basic"}
                </p>
                {(selectedSchool.admin_id || selectedSchool.adminId) && (
                  <p className="text-sm text-[#9CA3AF]">
                    Admin: {adminNameById[String(selectedSchool.admin_id || selectedSchool.adminId || "")] || "Unknown"}
                  </p>
                )}
              </div>
              <Button variant="tertiary" onClick={() => setSelectedSchoolId(null)}>
                Back to schools
              </Button>
            </div>
          </Card>

          <AdminClasses
            key={`classes-${selectedSchool.id}`}
            schoolId={String(selectedSchool.id)}
            title={`Classes at ${selectedSchool.name}`}
            description="Create and manage classes for this school."
          />

          <AdminUsers
            key={`users-${selectedSchool.id}`}
            schoolIdFilter={String(selectedSchool.id)}
          />
        </div>
      )}

      <Modal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="Create School"
        description="Add a new school to the platform"
        footer={
          <>
            <Button variant="tertiary" onClick={() => setShowCreateModal(false)} disabled={creating}>
              Cancel
            </Button>
            <Button variant="primary" onClick={handleCreateSchool} loading={creating}>
              Create School
            </Button>
          </>
        }
      >
        <Input
          label="School name"
          value={newSchoolName}
          onChange={(e) => setNewSchoolName(e.target.value)}
          placeholder="EFAIX Academy"
        />
        <Select
          label="Plan"
          value={newSchoolPlan}
          onChange={(e) => setNewSchoolPlan(e.target.value)}
          options={[
            { value: "school", label: "School Basic" },
            { value: "school_advanced", label: "School Advanced" },
          ]}
        />
      </Modal>

      <Modal
        isOpen={showAssignAdminModal}
        onClose={() => {
          setShowAssignAdminModal(false);
          setAssigningSchoolId(null);
          setSelectedAdminId("");
        }}
        title="Assign School Admin"
        description={`Assign an admin user to ${assigningSchool?.name || "this school"}. Each school can have only one admin.`}
        footer={
          <>
            <Button
              variant="tertiary"
              onClick={() => {
                setShowAssignAdminModal(false);
                setAssigningSchoolId(null);
                setSelectedAdminId("");
              }}
              disabled={assigning}
            >
              Cancel
            </Button>
            <Button variant="primary" onClick={handleAssignAdmin} loading={assigning}>
              {selectedAdminId ? "Assign Admin" : "Remove Admin"}
            </Button>
          </>
        }
      >
        <Select
          label="Select Admin"
          value={selectedAdminId}
          onChange={(e) => setSelectedAdminId(e.target.value)}
          options={[
            { value: "", label: "No admin assigned" },
            ...availableAdmins.map((u) => ({
              value: String(u.id || ""),
              label: u.name || u.full_name || u.fullName || u.email || "Unknown",
            })),
          ]}
          disabled={usersLoading}
        />
        {availableAdmins.length === 0 && !usersLoading && (
          <p className="text-sm text-[#9CA3AF] mt-2">
            No admin users available. Create an admin user first in the Users section.
          </p>
        )}
      </Modal>
    </div>
  );
}
