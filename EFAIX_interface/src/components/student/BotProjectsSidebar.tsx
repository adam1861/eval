import { useEffect, useState } from "react";
import { BookOpen, Loader2, Trash2 } from "lucide-react";
import {
  BotProject,
  BotConversation,
  listBotProjects,
  listBotConversations,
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
    <div className="h-full flex flex-col bg-[#E6F1FF] border-r border-[#D7E4FF]">
      <div className="px-6 pt-6 pb-4 flex items-center justify-between">
        <img src="/efaixbot.svg" alt="EFAIXBot" className="w-auto" style={{ height: "75px" }} />
        {onCollapse ? (
          <button
            type="button"
            onClick={onCollapse}
            className="h-10 w-10 flex items-center justify-center text-[#0F172A] transition hover:bg-white/60 rounded-2xl"
            aria-label="Collapse sidebar"
          >
            <BookOpen size={22} />
          </button>
        ) : (
          <BookOpen size={22} className="text-[#0F172A]" />
        )}
      </div>

      <div className="flex-1 overflow-y-auto px-6 pb-6 space-y-8">
        <div>
          <span className="text-base font-semibold text-[#0F172A]">Projects :</span>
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
                  className={`group flex items-center gap-2 px-1 py-1 text-[15px] ${
                    activeProjectId === project.id
                      ? "font-semibold text-[#0F172A]"
                      : "text-[#0F172A] hover:text-[#1F5ED7]"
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
                  <span className="flex-1 truncate">{project.name}</span>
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
          <span className="text-base font-semibold text-[#0F172A]">Conversation :</span>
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
                  className={`group flex items-center gap-2 px-1 py-1 text-[15px] ${
                    activeConversationId === conversation.id
                      ? "font-semibold text-[#0F172A]"
                      : "text-[#0F172A] hover:text-[#1F5ED7]"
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
                  <span className="flex-1 truncate">{conversation.title}</span>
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
