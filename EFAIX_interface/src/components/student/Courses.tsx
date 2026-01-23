import { useEffect, useState } from "react";
import { Plus, BookOpen, ChevronRight, Edit2, Trash2 } from "lucide-react";
import { Hero } from "../Hero";
import { Card } from "../Card";
import { Button } from "../Button";
import { Input } from "../Input";
import { Modal } from "../Modal";
import { useToast } from "../Toast";
import { motion } from "motion/react";
import { api, peekApiCache } from "../../utils/api";

interface Course {
  id: string;
  name: string;
  userId: string;
  createdAt: string;
  updatedAt?: string;
  quizCount?: number;
}

interface CoursesProps {
  onSelectCourse: (courseId: string, courseName: string) => void;
}

export function Courses({ onSelectCourse }: CoursesProps) {
  // Initialize from cache for instant display
  const cachedCourses = peekApiCache<{ courses: Course[] }>("/api/courses").value;
  const hasCachedData = Boolean(cachedCourses?.courses);
  
  const [courses, setCourses] = useState<Course[]>(cachedCourses?.courses || []);
  const [loading, setLoading] = useState(!hasCachedData);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);
  const [courseName, setCourseName] = useState("");
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<Set<string>>(new Set());
  const { showToast } = useToast();

  const fetchCourses = async () => {
    try {
      // Only show loading state if we didn't have initial cached data
      if (!hasCachedData) {
        setLoading(true);
      }
      const data = await api<{ courses: Course[] }>("/api/courses");
      setCourses(data.courses || []);
    } catch (err: any) {
      showToast(err?.message || "Failed to load courses", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCourses();
  }, []);

  const handleCreateCourse = async () => {
    const name = courseName.trim();
    if (!name) {
      showToast("Please enter a course name", "error");
      return;
    }
    if (name.length > 200) {
      showToast("Course name must be at most 200 characters", "error");
      return;
    }
    
    try {
      setCreating(true);
      await api<{ course: Course }>("/api/courses", {
        method: "POST",
        body: JSON.stringify({ name }),
      });
      showToast("Course created successfully", "success");
      setCourseName("");
      setShowCreateModal(false);
      fetchCourses();
    } catch (err: any) {
      showToast(err?.message || "Failed to create course", "error");
    } finally {
      setCreating(false);
    }
  };

  const handleUpdateCourse = async () => {
    if (!editingCourse) return;
    const name = courseName.trim();
    if (!name) {
      showToast("Please enter a course name", "error");
      return;
    }
    if (name.length > 200) {
      showToast("Course name must be at most 200 characters", "error");
      return;
    }
    
    try {
      setCreating(true);
      await api(`/api/courses/${editingCourse.id}`, {
        method: "PUT",
        body: JSON.stringify({ name }),
      });
      showToast("Course updated successfully", "success");
      setCourseName("");
      setShowEditModal(false);
      setEditingCourse(null);
      fetchCourses();
    } catch (err: any) {
      showToast(err?.message || "Failed to update course", "error");
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteCourse = async (course: Course) => {
    if (!window.confirm(`Delete "${course.name}"? Quizzes in this course will not be deleted.`)) {
      return;
    }
    
    try {
      setDeleting((prev) => new Set(prev).add(course.id));
      await api(`/api/courses/${course.id}`, { method: "DELETE" });
      showToast("Course deleted successfully", "success");
      fetchCourses();
    } catch (err: any) {
      showToast(err?.message || "Failed to delete course", "error");
    } finally {
      setDeleting((prev) => {
        const next = new Set(prev);
        next.delete(course.id);
        return next;
      });
    }
  };

  const openEditModal = (course: Course) => {
    setEditingCourse(course);
    setCourseName(course.name);
    setShowEditModal(true);
  };

  return (
    <div>
      <Hero
        title="My Courses"
        description="Organize your practice quizzes by creating courses for different subjects."
        primaryAction={{
          label: "Create Course",
          icon: Plus,
          onClick: () => {
            setCourseName("");
            setShowCreateModal(true);
          },
        }}
      />

      {loading && (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <Card key={i}>
              <div className="animate-pulse space-y-4">
                <div className="h-6 w-2/3 rounded-full bg-[#1865c1]/10" />
                <div className="h-4 w-1/3 rounded-full bg-[#1865c1]/10" />
              </div>
            </Card>
          ))}
        </div>
      )}

      {!loading && courses.length === 0 && (
        <Card>
          <div className="flex flex-col items-center justify-center py-12">
            <div className="w-20 h-20 rounded-full bg-[#E3EBFF]/30 flex items-center justify-center mb-4">
              <BookOpen size={32} className="text-[#4169E1]" />
            </div>
            <h3 className="text-xl mb-2">No courses yet</h3>
            <p className="text-sm text-[#9CA3AF] mb-6 text-center max-w-md">
              Create your first course to start organizing your practice quizzes by subject or topic.
            </p>
            <Button variant="primary" icon={Plus} onClick={() => setShowCreateModal(true)}>
              Create Your First Course
            </Button>
          </div>
        </Card>
      )}

      {!loading && courses.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {courses.map((course, index) => (
            <motion.div
              key={course.id}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.05 }}
            >
              <Card hover>
                <div className="flex flex-col h-full">
                  <div className="flex items-start justify-between mb-4">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-2">
                        <div className="w-10 h-10 rounded-xl bg-[#1865c1] flex items-center justify-center">
                          <BookOpen size={20} className="text-white" />
                        </div>
                        <h3 className="text-lg font-semibold">{course.name}</h3>
                      </div>
                      <p className="text-xs text-[#9CA3AF]">
                        Created: {new Date(course.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                  </div>

                  <div className="mt-auto flex gap-2">
                    <Button
                      variant="primary"
                      icon={ChevronRight}
                      onClick={() => onSelectCourse(course.id, course.name)}
                      className="flex-1"
                    >
                      Open Course
                    </Button>
                    <Button
                      variant="secondary"
                      icon={Edit2}
                      onClick={() => openEditModal(course)}
                      size="sm"
                    />
                    <Button
                      variant="tertiary"
                      icon={Trash2}
                      onClick={() => handleDeleteCourse(course)}
                      loading={deleting.has(course.id)}
                      size="sm"
                    />
                  </div>
                </div>
              </Card>
            </motion.div>
          ))}
        </div>
      )}

      {/* Create Course Modal */}
      <Modal
        isOpen={showCreateModal}
        onClose={() => {
          setShowCreateModal(false);
          setCourseName("");
        }}
        title="Create New Course"
        description="Give your course a meaningful name to help organize your practice quizzes."
        footer={
          <>
            <Button variant="tertiary" onClick={() => setShowCreateModal(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={handleCreateCourse}
              loading={creating}
              disabled={!courseName.trim()}
            >
              Create Course
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input
            label="Course Name *"
            value={courseName}
            onChange={(e) => setCourseName(e.target.value)}
            placeholder="e.g., Calculus I, Data Structures, Physics 101"
            maxLength={200}
            helperText={`${courseName.length}/200 characters`}
            autoFocus
          />
        </div>
      </Modal>

      {/* Edit Course Modal */}
      <Modal
        isOpen={showEditModal}
        onClose={() => {
          setShowEditModal(false);
          setCourseName("");
          setEditingCourse(null);
        }}
        title="Edit Course"
        description="Update the course name."
        footer={
          <>
            <Button
              variant="tertiary"
              onClick={() => {
                setShowEditModal(false);
                setCourseName("");
                setEditingCourse(null);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={handleUpdateCourse}
              loading={creating}
              disabled={!courseName.trim()}
            >
              Save Changes
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input
            label="Course Name *"
            value={courseName}
            onChange={(e) => setCourseName(e.target.value)}
            placeholder="e.g., Calculus I, Data Structures, Physics 101"
            maxLength={200}
            helperText={`${courseName.length}/200 characters`}
            autoFocus
          />
        </div>
      </Modal>
    </div>
  );
}
