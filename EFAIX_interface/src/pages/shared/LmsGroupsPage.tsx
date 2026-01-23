import { useEffect, useMemo, useState } from "react";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { Input, Select } from "../../components/Input";
import { useAuth } from "../../auth/AuthContext";
import { lmsApi } from "../../utils/api";

interface Course {
  id: string;
  title: string;
}

interface Group {
  id: string;
  course_id: string;
  name: string;
}

interface GroupMember {
  id: string;
  user_id: string;
  user?: {
    id: string;
    full_name?: string | null;
    email?: string | null;
    role?: string | null;
  };
}

interface Assignment {
  id: string;
  course_id: string;
  title: string;
}

export function LmsGroupsPage() {
  const { user } = useAuth();
  const canManage = ["teacher", "admin", "superadmin"].includes(String(user?.role || ""));
  const [courses, setCourses] = useState<Course[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [groups, setGroups] = useState<Group[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState("");
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [groupName, setGroupName] = useState("");
  const [memberEmail, setMemberEmail] = useState("");
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [selectedAssignmentId, setSelectedAssignmentId] = useState("");
  const [assignedGroupIds, setAssignedGroupIds] = useState<string[]>([]);

  const loadCourses = async () => {
    const data = await lmsApi<{ courses: Course[] }>("/api/courses");
    setCourses(data.courses || []);
  };

  const loadGroups = async (courseId: string) => {
    const data = await lmsApi<{ groups: Group[] }>(`/api/groups?course_id=${courseId}`);
    setGroups(data.groups || []);
  };

  const loadMembers = async (groupId: string) => {
    const data = await lmsApi<{ members: GroupMember[] }>(`/api/groups/${groupId}/members`);
    setMembers(data.members || []);
  };

  const loadAssignments = async (courseId: string) => {
    const data = await lmsApi<{ assignments: Assignment[] }>("/api/assignments");
    const filtered = (data.assignments || []).filter((row) => row.course_id === courseId);
    setAssignments(filtered);
    if (!selectedAssignmentId && filtered.length) {
      setSelectedAssignmentId(filtered[0].id);
    }
  };

  const loadTeams = async (assignmentId: string) => {
    if (!assignmentId) return;
    const data = await lmsApi<{ assigned_group_ids: string[] }>(`/api/assignments/${assignmentId}/teams`);
    setAssignedGroupIds(data.assigned_group_ids || []);
  };

  useEffect(() => {
    loadCourses().catch(() => {});
  }, []);

  useEffect(() => {
    if (!selectedCourseId && courses.length > 0) {
      setSelectedCourseId(courses[0].id);
      return;
    }
    if (selectedCourseId) {
      loadGroups(selectedCourseId).catch(() => {});
      loadAssignments(selectedCourseId).catch(() => {});
    }
  }, [courses, selectedCourseId]);

  useEffect(() => {
    if (selectedGroupId) {
      loadMembers(selectedGroupId).catch(() => {});
    } else {
      setMembers([]);
    }
  }, [selectedGroupId]);

  useEffect(() => {
    if (selectedAssignmentId) {
      loadTeams(selectedAssignmentId).catch(() => {});
    } else {
      setAssignedGroupIds([]);
    }
  }, [selectedAssignmentId]);

  const createGroup = async () => {
    if (!selectedCourseId || !groupName.trim()) return;
    await lmsApi("/api/groups", {
      method: "POST",
      body: JSON.stringify({ course_id: selectedCourseId, name: groupName.trim() }),
    });
    setGroupName("");
    await loadGroups(selectedCourseId);
  };

  const deleteGroup = async (groupId: string) => {
    await lmsApi(`/api/groups/${groupId}`, { method: "DELETE" });
    if (groupId === selectedGroupId) {
      setSelectedGroupId("");
      setMembers([]);
    }
    await loadGroups(selectedCourseId);
  };

  const addMember = async () => {
    if (!selectedGroupId || !memberEmail.trim()) return;
    await lmsApi(`/api/groups/${selectedGroupId}/members`, {
      method: "POST",
      body: JSON.stringify({ email: memberEmail.trim() }),
    });
    setMemberEmail("");
    await loadMembers(selectedGroupId);
  };

  const removeMember = async (memberId: string) => {
    await lmsApi(`/api/groups/${selectedGroupId}/members/${memberId}`, { method: "DELETE" });
    await loadMembers(selectedGroupId);
  };

  const toggleTeamGroup = (groupId: string) => {
    setAssignedGroupIds((prev) =>
      prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId]
    );
  };

  const saveTeams = async () => {
    if (!selectedAssignmentId) return;
    await lmsApi(`/api/assignments/${selectedAssignmentId}/teams`, {
      method: "PUT",
      body: JSON.stringify({ group_ids: assignedGroupIds }),
    });
  };

  const courseOptions = useMemo(
    () => courses.map((course) => ({ value: course.id, label: course.title })),
    [courses]
  );

  return (
    <div className="p-6 md:p-8 space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-[#94A3B8]">LMS</p>
          <h1 className="text-3xl font-semibold text-[#0F172A]">Groups & teams</h1>
          <p className="text-[#64748B] mt-2">Manage collaborative groups and team assignments.</p>
        </div>
      </div>

      <Card>
        <Select
          label="Course"
          value={selectedCourseId}
          onChange={(e) => setSelectedCourseId(e.target.value)}
          options={courseOptions}
        />
      </Card>

      <div className="grid gap-6 lg:grid-cols-[300px,1fr]">
        <Card>
          <h3 className="text-sm font-semibold text-[#0F172A]">Groups</h3>
          {canManage && (
            <div className="mt-3 space-y-2">
              <Input
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="New group name"
              />
              <Button variant="secondary" onClick={createGroup}>Create group</Button>
            </div>
          )}
          <div className="mt-4 space-y-2">
            {groups.length === 0 ? (
              <p className="text-sm text-[#94A3B8]">No groups yet.</p>
            ) : (
              groups.map((group) => (
                <div
                  key={group.id}
                  className={`flex items-center justify-between rounded-lg border px-3 py-2 text-sm ${
                    group.id === selectedGroupId ? "border-[#1865c1] bg-[#EEF5FF]" : "border-[#E2E8F0]"
                  }`}
                >
                  <button
                    className="text-left"
                    onClick={() => setSelectedGroupId(group.id)}
                  >
                    {group.name}
                  </button>
                  {canManage && (
                    <button className="text-xs text-[#EF4444]" onClick={() => deleteGroup(group.id)}>
                      Delete
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </Card>

        <div className="space-y-6">
          <Card>
            <h3 className="text-sm font-semibold text-[#0F172A]">Group members</h3>
            {selectedGroupId ? (
              <>
                {canManage && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Input
                      value={memberEmail}
                      onChange={(e) => setMemberEmail(e.target.value)}
                      placeholder="Student email"
                    />
                    <Button variant="secondary" onClick={addMember}>Add</Button>
                  </div>
                )}
                <div className="mt-4 space-y-2">
                  {members.length === 0 ? (
                    <p className="text-sm text-[#94A3B8]">No members yet.</p>
                  ) : (
                    members.map((member) => (
                      <div key={member.id} className="flex items-center justify-between rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm">
                        <div>
                          <p className="text-[#0F172A]">{member.user?.full_name || member.user?.email}</p>
                          <p className="text-xs text-[#94A3B8]">{member.user?.role}</p>
                        </div>
                        {canManage && (
                          <button className="text-xs text-[#EF4444]" onClick={() => removeMember(member.id)}>
                            Remove
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </>
            ) : (
              <p className="text-sm text-[#94A3B8] mt-3">Select a group to manage members.</p>
            )}
          </Card>

          <Card>
            <h3 className="text-sm font-semibold text-[#0F172A]">Team assignments</h3>
            <p className="text-sm text-[#64748B] mt-1">Assign groups to collaborate on an assignment.</p>
            <div className="mt-3 space-y-3">
              <Select
                label="Assignment"
                value={selectedAssignmentId}
                onChange={(e) => setSelectedAssignmentId(e.target.value)}
                options={assignments.map((assignment) => ({ value: assignment.id, label: assignment.title }))}
              />
              <div className="space-y-2">
                {groups.length === 0 ? (
                  <p className="text-sm text-[#94A3B8]">Create groups to assign them.</p>
                ) : (
                  groups.map((group) => (
                    <label key={group.id} className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={assignedGroupIds.includes(group.id)}
                        onChange={() => toggleTeamGroup(group.id)}
                      />
                      <span>{group.name}</span>
                    </label>
                  ))
                )}
              </div>
              {canManage && (
                <Button variant="secondary" onClick={saveTeams}>
                  Save team assignments
                </Button>
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
