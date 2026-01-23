import { useState, useEffect } from "react";
import {
  FolderPlus,
  MessageSquarePlus,
  Folder,
  MessageSquare,
  ChevronRight,
  Search,
  Loader2,
  Trash2,
  MoreVertical,
  Edit2,
  FolderOpen,
} from "lucide-react";
import { Button } from "../Button";
import { motion, AnimatePresence } from "motion/react";
import {
  BotProject,
  BotConversation,
  listBotProjects,
  listBotConversations,
  createBotProject,
  deleteBotProject,
  deleteBotConversation,
  BOT_PROJECT_STANDALONE_FILTER,
} from "../../utils/botProjectsApi";

interface BotProjectsSidebarProps {
  activeProjectId: string | null;
  activeConversationId: string | null;
  onSelectProject: (projectId: string | null) => void;
  onSelectConversation: (conversationId: string) => void;
  onNewProject: () => void;
  onNewConversation: (projectId: string | null) => void;
  onRefresh?: () => void;
}

export function BotProjectsSidebar({
  activeProjectId,
  activeConversationId,
  onSelectProject,
  onSelectConversation,
  onNewProject,
  onNewConversation,
  onRefresh,
}: BotProjectsSidebarProps) {
  const [projects, setProjects] = useState<BotProject[]>([]);
  const [standaloneConversations, setStandaloneConversations] = useState<
    BotConversation[]
  >([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedProjects, setExpandedProjects] = useState<Set<string>>(
    new Set()
  );
  const [projectConversations, setProjectConversations] = useState<
    Record<string, BotConversation[]>
  >({});
  const [loadingProjects, setLoadingProjects] = useState<Set<string>>(
    new Set()
  );
  const [menuOpen, setMenuOpen] = useState<string | null>(null);

  useEffect(() => {
    loadProjects();
    loadStandaloneConversations();
  }, []);

  const loadProjects = async () => {
    try {
      const data = await listBotProjects();
      setProjects(data);
    } catch (err) {
      console.error("Failed to load projects:", err);
    } finally {
      setIsLoading(false);
    }
  };

  const loadStandaloneConversations = async () => {
    try {
      const data = await listBotConversations({ projectId: BOT_PROJECT_STANDALONE_FILTER });
      setStandaloneConversations(data);
    } catch (err) {
      console.error("Failed to load standalone conversations:", err);
    }
  };

  const loadProjectConversations = async (projectId: string) => {
    if (loadingProjects.has(projectId)) return;
    setLoadingProjects((prev) => new Set(prev).add(projectId));

    try {
      const data = await listBotConversations({ projectId });
      setProjectConversations((prev) => ({
        ...prev,
        [projectId]: data,
      }));
    } catch (err) {
      console.error("Failed to load project conversations:", err);
    } finally {
      setLoadingProjects((prev) => {
        const next = new Set(prev);
        next.delete(projectId);
        return next;
      });
    }
  };

  const toggleProjectExpanded = (projectId: string) => {
    setExpandedProjects((prev) => {
      const next = new Set(prev);
      if (next.has(projectId)) {
        next.delete(projectId);
      } else {
        next.add(projectId);
        // Load conversations if not already loaded
        if (!projectConversations[projectId]) {
          loadProjectConversations(projectId);
        }
      }
      return next;
    });
  };

  const handleDeleteProject = async (projectId: string) => {
    if (!confirm("Delete this project and all its conversations?")) return;
    try {
      await deleteBotProject(projectId);
      setProjects((prev) => prev.filter((p) => p.id !== projectId));
      if (activeProjectId === projectId) {
        onSelectProject(null);
      }
      onRefresh?.();
    } catch (err) {
      console.error("Failed to delete project:", err);
    }
    setMenuOpen(null);
  };

  const handleDeleteConversation = async (conversationId: string) => {
    if (!confirm("Delete this conversation?")) return;
    try {
      await deleteBotConversation(conversationId);
      setStandaloneConversations((prev) =>
        prev.filter((c) => c.id !== conversationId)
      );
      setProjectConversations((prev) => {
        const next = { ...prev };
        for (const pid in next) {
          next[pid] = next[pid].filter((c) => c.id !== conversationId);
        }
        return next;
      });
      if (activeConversationId === conversationId) {
        onSelectConversation("");
      }
      onRefresh?.();
    } catch (err) {
      console.error("Failed to delete conversation:", err);
    }
    setMenuOpen(null);
  };

  const filteredProjects = projects.filter(
    (p) =>
      searchQuery === "" ||
      p.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const filteredStandaloneConversations = standaloneConversations.filter(
    (c) =>
      searchQuery === "" ||
      c.title.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return "";
    const date = new Date(dateStr);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    if (days === 0) return "Today";
    if (days === 1) return "Yesterday";
    if (days < 7) return `${days} days ago`;
    return date.toLocaleDateString();
  };

  return (
    <div className="h-full flex flex-col bg-white border-r border-[#1865c1]/20">
      {/* Header */}
      <div className="p-4 border-b border-[#1865c1]/20">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-semibold text-[#1F2937]">Projects & Chats</h2>
          <div className="flex gap-1">
            <Button
              variant="tertiary"
              size="sm"
              icon={FolderPlus}
              onClick={onNewProject}
              title="New Project"
            />
            <Button
              variant="tertiary"
              size="sm"
              icon={MessageSquarePlus}
              onClick={() => onNewConversation(activeProjectId)}
              title="New Conversation"
            />
          </div>
        </div>

        {/* Search */}
        <div className="relative">
          <Search
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9CA3AF]"
          />
          <input
            type="text"
            placeholder="Search..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-8 pr-3 py-2 text-sm border border-[#1865c1]/20 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1865c1]/20"
          />
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto">
        {isLoading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="animate-spin text-[#1865c1]" size={24} />
          </div>
        ) : (
          <div className="p-2">
            {/* Projects */}
            {filteredProjects.map((project) => (
              <div key={project.id} className="mb-1">
                <div
                  className={`group flex items-center gap-2 px-3 py-2 rounded-lg cursor-pointer transition-colors ${
                    activeProjectId === project.id
                      ? "bg-[#1865c1]/10"
                      : "hover:bg-[#F8FAFC]"
                  }`}
                  onClick={() => {
                    onSelectProject(project.id);
                    toggleProjectExpanded(project.id);
                  }}
                >
                  <ChevronRight
                    size={14}
                    className={`text-[#9CA3AF] transition-transform ${
                      expandedProjects.has(project.id) ? "rotate-90" : ""
                    }`}
                  />
                  {expandedProjects.has(project.id) ? (
                    <FolderOpen size={16} className="text-[#1865c1]" />
                  ) : (
                    <Folder size={16} className="text-[#1865c1]" />
                  )}
                  <span className="flex-1 text-sm truncate">{project.name}</span>
                  <span className="text-[10px] text-[#9CA3AF] opacity-0 group-hover:opacity-100">
                    {formatDate(project.lastAccessedAt)}
                  </span>
                  <div className="relative">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setMenuOpen(
                          menuOpen === project.id ? null : project.id
                        );
                      }}
                      className="p-1 opacity-0 group-hover:opacity-100 hover:bg-[#1865c1]/10 rounded transition-colors"
                    >
                      <MoreVertical size={14} className="text-[#9CA3AF]" />
                    </button>
                    <AnimatePresence>
                      {menuOpen === project.id && (
                        <motion.div
                          initial={{ opacity: 0, scale: 0.95 }}
                          animate={{ opacity: 1, scale: 1 }}
                          exit={{ opacity: 0, scale: 0.95 }}
                          className="absolute right-0 top-full mt-1 w-32 bg-white border border-[#1865c1]/20 rounded-lg shadow-lg z-10"
                        >
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteProject(project.id);
                            }}
                            className="w-full flex items-center gap-2 px-3 py-2 text-sm text-[#EF4444] hover:bg-[#FEE2E2] rounded-lg"
                          >
                            <Trash2 size={14} />
                            Delete
                          </button>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </div>

                {/* Project conversations */}
                <AnimatePresence>
                  {expandedProjects.has(project.id) && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      className="ml-6 overflow-hidden"
                    >
                      {loadingProjects.has(project.id) ? (
                        <div className="py-2 text-center">
                          <Loader2
                            className="animate-spin text-[#9CA3AF] inline"
                            size={14}
                          />
                        </div>
                      ) : (
                        <>
                          {(projectConversations[project.id] || []).map(
                            (conv) => (
                              <div
                                key={conv.id}
                                className={`group flex items-center gap-2 px-3 py-2 rounded-lg cursor-pointer transition-colors ${
                                  activeConversationId === conv.id
                                    ? "bg-[#E3EBFF]"
                                    : "hover:bg-[#F8FAFC]"
                                }`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSelectConversation(conv.id);
                                }}
                              >
                                <MessageSquare
                                  size={14}
                                  className="text-[#9CA3AF]"
                                />
                                <span className="flex-1 text-sm truncate">
                                  {conv.title}
                                </span>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDeleteConversation(conv.id);
                                  }}
                                  className="p-1 opacity-0 group-hover:opacity-100 hover:bg-[#FEE2E2] rounded transition-colors"
                                >
                                  <Trash2 size={12} className="text-[#EF4444]" />
                                </button>
                              </div>
                            )
                          )}
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onNewConversation(project.id);
                            }}
                            className="w-full flex items-center gap-2 px-3 py-2 text-sm text-[#1865c1] hover:bg-[#1865c1]/10 rounded-lg transition-colors"
                          >
                            <MessageSquarePlus size={14} />
                            New conversation
                          </button>
                        </>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            ))}

            {/* Standalone conversations */}
            {filteredStandaloneConversations.length > 0 && (
              <div className="mt-4">
                <div className="px-3 py-2 text-xs font-medium text-[#9CA3AF] uppercase">
                  Standalone Chats
                </div>
                {filteredStandaloneConversations.map((conv) => (
                  <div
                    key={conv.id}
                    className={`group flex items-center gap-2 px-3 py-2 rounded-lg cursor-pointer transition-colors ${
                      activeConversationId === conv.id
                        ? "bg-[#E3EBFF]"
                        : "hover:bg-[#F8FAFC]"
                    }`}
                    onClick={() => {
                      onSelectProject(null);
                      onSelectConversation(conv.id);
                    }}
                  >
                    <MessageSquare size={14} className="text-[#9CA3AF]" />
                    <span className="flex-1 text-sm truncate">{conv.title}</span>
                    <span className="text-[10px] text-[#9CA3AF] opacity-0 group-hover:opacity-100">
                      {formatDate(conv.lastMessageAt)}
                    </span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteConversation(conv.id);
                      }}
                      className="p-1 opacity-0 group-hover:opacity-100 hover:bg-[#FEE2E2] rounded transition-colors"
                    >
                      <Trash2 size={12} className="text-[#EF4444]" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Empty state */}
            {filteredProjects.length === 0 &&
              filteredStandaloneConversations.length === 0 && (
                <div className="text-center py-8 text-[#9CA3AF]">
                  <Folder size={32} className="mx-auto mb-2 opacity-50" />
                  <p className="text-sm">No projects yet</p>
                  <p className="text-xs mt-1">Create one to get started</p>
                </div>
              )}
          </div>
        )}
      </div>
    </div>
  );
}
