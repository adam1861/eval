import { useState } from "react";
import { X, Loader2 } from "lucide-react";
import { Button } from "../Button";
import { motion } from "motion/react";
import { createBotProject, BotProject } from "../../utils/botProjectsApi";

interface CreateProjectDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onCreate: (project: BotProject) => void;
}

export function CreateProjectDialog({
  isOpen,
  onClose,
  onCreate,
}: CreateProjectDialogProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [tagsInput, setTagsInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("Project name is required");
      return;
    }

    setIsLoading(true);
    setError("");

    try {
      const tags = tagsInput
        .split(",")
        .map((t) => t.trim())
        .filter((t) => t);
      const project = await createBotProject({
        name: name.trim(),
        description: description.trim() || undefined,
        tags: tags.length > 0 ? tags : undefined,
      });
      onCreate(project);
      // Reset form
      setName("");
      setDescription("");
      setTagsInput("");
      onClose();
    } catch (err: any) {
      setError(err?.message || "Failed to create project");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="absolute inset-0 bg-black/50"
        onClick={onClose}
      />

      {/* Dialog */}
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        className="relative w-full max-w-md bg-white rounded-2xl shadow-xl p-6"
      >
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-lg font-semibold text-[#1F2937]">
            Create New Project
          </h2>
          <button
            onClick={onClose}
            className="p-2 hover:bg-[#F8FAFC] rounded-lg transition-colors"
          >
            <X size={18} className="text-[#9CA3AF]" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit}>
          {error && (
            <div className="mb-4 px-4 py-2 bg-[#FEE2E2] text-[#EF4444] text-sm rounded-lg">
              {error}
            </div>
          )}

          <div className="mb-4">
            <label className="block text-sm font-medium text-[#4B5563] mb-1">
              Project Name *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Python Course Notes"
              className="w-full px-4 py-2 border border-[#1865c1]/20 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1865c1]/20"
              maxLength={200}
              autoFocus
            />
          </div>

          <div className="mb-4">
            <label className="block text-sm font-medium text-[#4B5563] mb-1">
              Description
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional description of what this project is about"
              className="w-full px-4 py-2 border border-[#E3EBFF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#4169E1]/20 resize-none"
              rows={3}
            />
          </div>

          <div className="mb-6">
            <label className="block text-sm font-medium text-[#4B5563] mb-1">
              Tags
            </label>
            <input
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="Comma-separated tags (e.g., python, programming)"
              className="w-full px-4 py-2 border border-[#1865c1]/20 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1865c1]/20"
            />
            <p className="mt-1 text-xs text-[#9CA3AF]">
              Use commas to separate tags
            </p>
          </div>

          {/* Actions */}
          <div className="flex justify-end gap-3">
            <Button variant="tertiary" onClick={onClose} disabled={isLoading}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" disabled={isLoading}>
              {isLoading ? (
                <>
                  <Loader2 size={16} className="animate-spin mr-2" />
                  Creating...
                </>
              ) : (
                "Create Project"
              )}
            </Button>
          </div>
        </form>

        {/* Help text */}
        <div className="mt-6 pt-6 border-t border-[#1865c1]/20">
          <p className="text-xs text-[#9CA3AF]">
            Projects help you organize related conversations and files together.
            Upload course materials to a project and all conversations within
            that project will have access to them.
          </p>
        </div>
      </motion.div>
    </div>
  );
}
