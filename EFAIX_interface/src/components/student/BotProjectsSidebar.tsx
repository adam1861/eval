import { useEffect, useState } from "react";
import { BookOpen, ChevronLeft, Loader2, MessageSquare, Plus, Trash2 } from "lucide-react";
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
  onCollapse?: () => void;
}

export function BotProjectsSidebar({
  activeProjectId,
  activeConversationId,
  onSelectProject,
  onSelectConversation,
  onNewProject,
  onNewConversation,
  onRefresh,
  onCollapse,
}: BotProjectsSidebarProps) {
  const [projects, setProjects] = useState<BotProject[]>([]);
  const [standaloneConversations, setStandaloneConversations] = useState<
    BotConversation[]
  >([]);
  const [isLoading, setIsLoading] = useState(true);
  const [projectConversations, setProjectConversations] = useState<
    Record<string, BotConversation[]>
  >({});
  const [loadingProjects, setLoadingProjects] = useState<Set<string>>(
    new Set()
  );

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
  };

  useEffect(() => {
    if (activeProjectId && !projectConversations[activeProjectId]) {
      loadProjectConversations(activeProjectId);
    }
  }, [activeProjectId, projectConversations]);

  const activeProject = projects.find((project) => project.id === activeProjectId) || null;
  const conversations = activeProjectId
    ? projectConversations[activeProjectId] || []
    : standaloneConversations;
  const isConversationsLoading = activeProjectId ? loadingProjects.has(activeProjectId) : false;

  const handleSelectProject = (projectId: string) => {
    if (activeProjectId === projectId) {
      onSelectProject(null);
      return;
    }
    onSelectProject(projectId);
    if (!projectConversations[projectId]) {
      loadProjectConversations(projectId);
    }
  };

  return (
    <div className="h-full flex flex-col bg-[#E8F1FF] border-r border-[#D6E4FF]">
      <div className="px-6 pt-6 pb-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="text-lg font-semibold text-[#0F172A]">EfaixBot</span>
          <BookOpen size={20} className="text-[#0F172A]" />
        </div>
        {onCollapse && (
          <button
            type="button"
            onClick={onCollapse}
            className="h-9 w-9 rounded-full bg-white/80 text-[#0F172A] shadow-sm transition hover:bg-white"
            aria-label="Collapse sidebar"
          >
            <ChevronLeft size={16} className="mx-auto" />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto px-6 pb-6 space-y-8">
        <div>
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-[#0F172A]">Projects :</span>
            <button
              type="button"
              onClick={onNewProject}
              className="h-8 w-8 rounded-full bg-white/80 text-[#0F172A] shadow-sm transition hover:bg-white"
              aria-label="New project"
            >
              <Plus size={16} className="mx-auto" />
            </button>
          </div>
          <div className="mt-3 space-y-2">
            {isLoading ? (
              <div className="py-6 flex items-center justify-center">
                <Loader2 className="animate-spin text-[#1F5ED7]" size={20} />
              </div>
            ) : projects.length === 0 ? (
              <p className="text-sm text-[#64748B]">No projects yet.</p>
            ) : (
              projects.map((project) => (
                <div
                  key={project.id}
                  className={`group flex items-center gap-2 rounded-2xl px-3 py-2 text-sm ${
                    activeProjectId === project.id
                      ? "bg-white shadow-sm"
                      : "hover:bg-white/70"
                  }`}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleSelectProject(project.id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      handleSelectProject(project.id);
                    }
                  }}
                >
                  <span className="flex-1 truncate text-[#0F172A]">{project.name}</span>
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      handleDeleteProject(project.id);
                    }}
                    className="opacity-0 group-hover:opacity-100 text-[#94A3B8] hover:text-[#EF4444]"
                    aria-label={`Delete ${project.name}`}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-[#0F172A]">Conversation :</span>
            <button
              type="button"
              onClick={() => onNewConversation(activeProjectId)}
              className="h-8 w-8 rounded-full bg-white/80 text-[#0F172A] shadow-sm transition hover:bg-white"
              aria-label="New conversation"
            >
              <Plus size={16} className="mx-auto" />
            </button>
          </div>
          {activeProject && (
            <p className="mt-2 text-xs text-[#64748B]">Project: {activeProject.name}</p>
          )}
          <div className="mt-3 space-y-2">
            {isConversationsLoading ? (
              <div className="py-4 flex items-center justify-center">
                <Loader2 className="animate-spin text-[#1F5ED7]" size={18} />
              </div>
            ) : conversations.length === 0 ? (
              <p className="text-sm text-[#64748B]">No conversations yet.</p>
            ) : (
              conversations.map((conversation) => (
                <div
                  key={conversation.id}
                  className={`group flex items-center gap-2 rounded-2xl px-3 py-2 text-sm ${
                    activeConversationId === conversation.id
                      ? "bg-white shadow-sm"
                      : "hover:bg-white/70"
                  }`}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    if (!activeProjectId) {
                      onSelectProject(null);
                    }
                    onSelectConversation(conversation.id);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      if (!activeProjectId) {
                        onSelectProject(null);
                      }
                      onSelectConversation(conversation.id);
                    }
                  }}
                >
                  <MessageSquare size={14} className="text-[#94A3B8]" />
                  <span className="flex-1 truncate text-[#0F172A]">{conversation.title}</span>
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      handleDeleteConversation(conversation.id);
                    }}
                    className="opacity-0 group-hover:opacity-100 text-[#94A3B8] hover:text-[#EF4444]"
                    aria-label={`Delete ${conversation.title}`}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
