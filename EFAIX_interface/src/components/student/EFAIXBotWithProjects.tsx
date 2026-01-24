import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  BookOpen,
  Bot,
  ChevronDown,
  ChevronUp,
  FileText,
  Folder,
  Loader2,
  Plus,
  PlusCircle,
  User,
  X,
} from "lucide-react";
import { useToast } from "../Toast";
import { motion, AnimatePresence } from "motion/react";
import { BotProjectsSidebar } from "./BotProjectsSidebar";
import { CreateProjectDialog } from "./CreateProjectDialog";
import type { PlanLevel } from "../../auth/AuthContext";
import {
  BotProject,
  BotConversation,
  BotMessage,
  BotProjectFile,
  getBotProject,
  getBotConversation,
  createBotConversation,
  sendBotMessage,
  uploadBotProjectFile,
  deleteBotProjectFile,
} from "../../utils/botProjectsApi";

interface EFAIXBotWithProjectsProps {
  initialContext?: {
    type?: "report" | "weakness" | "course";
    reportData?: any;
    weaknessData?: any;
  };
  mode?: "default" | "report" | "weakness";
  onClose?: () => void;
  planLevel?: PlanLevel;
  userName?: string;
}

// Component to render formatted message content with markdown support
function FormattedMessage({ content }: { content: string }) {
  const lines = content.split("\n");
  const elements: JSX.Element[] = [];
  let codeBlockLines: string[] = [];
  let inCodeBlock = false;
  let currentParagraph: string[] = [];
  let key = 0;

  const flushParagraph = () => {
    if (currentParagraph.length > 0) {
      const text = currentParagraph.join("\n");
      elements.push(
        <p key={key++} className="mb-3 last:mb-0">
          {formatInlineText(text)}
        </p>
      );
      currentParagraph = [];
    }
  };

  const formatInlineText = (text: string) => {
    const parts: (string | JSX.Element)[] = [];
    const boldRegex = /\*\*(.+?)\*\*/g;
    let lastIndex = 0;
    let match;
    let partKey = 0;

    while ((match = boldRegex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        parts.push(text.substring(lastIndex, match.index));
      }
      parts.push(
        <strong key={`bold-${partKey++}`} className="font-semibold text-[#1F2937]">
          {match[1]}
        </strong>
      );
      lastIndex = match.index + match[0].length;
    }

    if (lastIndex < text.length) {
      parts.push(text.substring(lastIndex));
    }

    return parts.length > 0 ? parts : text;
  };

  lines.forEach((line) => {
    const trimmed = line.trim();

    if (trimmed.startsWith("```")) {
      if (inCodeBlock) {
        elements.push(
          <pre
            key={key++}
            className="bg-[#1F2937] text-[#E5E7EB] rounded-lg p-3 mb-3 overflow-x-auto text-xs"
          >
            <code>{codeBlockLines.join("\n")}</code>
          </pre>
        );
        codeBlockLines = [];
        inCodeBlock = false;
      } else {
        flushParagraph();
        inCodeBlock = true;
      }
      return;
    }

    if (inCodeBlock) {
      codeBlockLines.push(line);
      return;
    }

    if (/^[•\-\*]\s+/.test(trimmed)) {
      flushParagraph();
      const bulletText = trimmed.replace(/^[•\-\*]\s+/, "");
      elements.push(
        <div key={key++} className="flex gap-2 mb-2">
          <span className="text-[#1865c1] mt-1">•</span>
          <span className="flex-1">{formatInlineText(bulletText)}</span>
        </div>
      );
      return;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      flushParagraph();
      const match = trimmed.match(/^(\d+)\.\s+(.+)$/);
      if (match) {
        elements.push(
          <div key={key++} className="flex gap-2 mb-2">
            <span className="text-[#1865c1] font-semibold">{match[1]}.</span>
            <span className="flex-1">{formatInlineText(match[2])}</span>
          </div>
        );
      }
      return;
    }

    if (trimmed === "") {
      flushParagraph();
      return;
    }

    currentParagraph.push(line);
  });

  flushParagraph();

  if (inCodeBlock && codeBlockLines.length > 0) {
    elements.push(
      <pre
        key={key++}
        className="bg-[#1F2937] text-[#E5E7EB] rounded-lg p-3 mb-3 overflow-x-auto text-xs"
      >
        <code>{codeBlockLines.join("\n")}</code>
      </pre>
    );
  }

  return <div className="text-sm leading-relaxed">{elements}</div>;
}

const planLabels: Record<PlanLevel, string> = {
  free: "Free Plan",
  pro: "Pro Plan",
  school: "Student",
  school_advanced: "Student",
};

const getPlanLabel = (planLevel?: PlanLevel) => {
  if (planLevel && planLabels[planLevel]) return planLabels[planLevel];
  return planLabels.free;
};

const getFirstName = (name?: string) => {
  if (!name) return "there";
  return name.split(" ")[0] || "there";
};

const getGreeting = (name?: string) => {
  const hour = new Date().getHours();
  const greeting = hour < 18 ? "Bonjour" : "Bonsoir";
  return `${greeting}, ${getFirstName(name)}.`;
};

export function EFAIXBotWithProjects({
  initialContext,
  mode = "default",
  onClose,
  planLevel,
  userName,
}: EFAIXBotWithProjectsProps) {
  const { showToast } = useToast();

  // Project and conversation state
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [activeProject, setActiveProject] = useState<BotProject | null>(null);
  const [activeConversation, setActiveConversation] = useState<BotConversation | null>(null);
  const [projectFiles, setProjectFiles] = useState<BotProjectFile[]>([]);

  // UI state
  const [messages, setMessages] = useState<BotMessage[]>([]);
  const [inputValue, setInputValue] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [showCreateProject, setShowCreateProject] = useState(false);
  const [expandedThinking, setExpandedThinking] = useState<Set<string>>(new Set());

  const planLabel = getPlanLabel(planLevel);
  const greeting = getGreeting(userName);
  const hasUserMessages = messages.some((message) => message.role === "user");
  const showHero = !hasUserMessages;
  
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // Load project details when project changes
  useEffect(() => {
    if (activeProjectId) {
      loadProject(activeProjectId);
    } else {
      setActiveProject(null);
      setProjectFiles([]);
    }
  }, [activeProjectId]);

  // Load conversation when conversation changes
  useEffect(() => {
    if (activeConversationId) {
      loadConversation(activeConversationId);
    } else {
      setActiveConversation(null);
      setMessages([]);
      // Show welcome message when no conversation is active
      showWelcomeMessage();
    }
  }, [activeConversationId]);

  const showWelcomeMessage = () => {
    let welcomeMessage =
      "Hello! I'm EFAIXBot, your AI learning companion. I can help you understand course materials, explain concepts, and answer your questions.";

    if (mode === "report" && initialContext?.reportData) {
      welcomeMessage = `I'm ready to help you understand your performance on "${
        initialContext.reportData.title || "this test"
      }". You can ask me questions like:\n\n• "Why is my answer incorrect?"\n• "Why is the provided answer correct?"\n• "Explain this concept in more depth"\n• "What should I study to avoid this mistake next time?"`;
    } else if (mode === "weakness" && initialContext?.weaknessData) {
      const concept = initialContext.weaknessData.concept || "this concept";
      welcomeMessage = `Let's work on improving your understanding of "${concept}". I've reviewed your related mistakes and I'm ready to help you master this topic.\n\nI can:\n• Explain the concept step by step\n• Show you where you made mistakes\n• Create a mini learning plan for you`;
    } else {
      welcomeMessage +=
        "\n\n**To get started:**\n• Create a project to organize your work\n• Upload course files (.pdf, .pptx, .docx) to a project\n• Start a conversation to ask questions";
    }

    setMessages([
      {
        id: "welcome",
        role: "assistant",
        content: welcomeMessage,
        timestamp: new Date().toISOString(),
      },
    ]);
  };

  const loadProject = async (projectId: string) => {
    try {
      const data = await getBotProject(projectId);
      setActiveProject(data.project);
      setProjectFiles(data.files);
    } catch (err) {
      console.error("Failed to load project:", err);
      showToast("Failed to load project", "error");
    }
  };

  const loadConversation = async (conversationId: string) => {
    try {
      const data = await getBotConversation(conversationId);
      setActiveConversation(data.conversation);
      setMessages(data.messages);
    } catch (err) {
      console.error("Failed to load conversation:", err);
      showToast("Failed to load conversation", "error");
    }
  };

  const handleSelectProject = (projectId: string | null) => {
    setActiveProjectId(projectId);
    setActiveConversationId(null);
  };

  const handleSelectConversation = (conversationId: string) => {
    setActiveConversationId(conversationId);
  };

  const handleNewProject = () => {
    setShowCreateProject(true);
  };

  const handleProjectCreated = (project: BotProject) => {
    setActiveProjectId(project.id);
    setActiveProject(project);
    showToast(`Project "${project.name}" created`, "success");
  };

  const handleNewConversation = async (projectId: string | null) => {
    try {
      const conversation = await createBotConversation({
        project_id: projectId,
        context_type: mode === "default" ? "default" : mode,
        report_data: mode === "report" ? initialContext?.reportData : undefined,
        weakness_data: mode === "weakness" ? initialContext?.weaknessData : undefined,
      });
      setActiveConversationId(conversation.id);
      setActiveConversation(conversation);
      setMessages([]);
      showWelcomeMessage();
    } catch (err: any) {
      showToast(err?.message || "Failed to create conversation", "error");
    }
  };

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files || files.length === 0 || !activeProjectId) return;

    const validExtensions = [".pdf", ".pptx", ".doc", ".docx", ".txt"];

    for (const file of Array.from(files)) {
      const ext = file.name.toLowerCase().slice(file.name.lastIndexOf("."));
      if (!validExtensions.includes(ext)) {
        showToast(
          `Invalid file type: ${file.name}. Supported: PDF, PPTX, DOC, DOCX, TXT`,
          "error"
        );
        continue;
      }

      if (file.size > 20 * 1024 * 1024) {
        showToast(`File too large: ${file.name}. Maximum size is 20MB`, "error");
        continue;
      }

      try {
        const uploaded = await uploadBotProjectFile(activeProjectId, file);
        setProjectFiles((prev) => [uploaded, ...prev]);
        showToast(`Uploaded: ${file.name}`, "success");
      } catch (err: any) {
        showToast(err?.message || `Failed to upload: ${file.name}`, "error");
      }
    }

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleDeleteFile = async (fileId: string) => {
    if (!activeProjectId) return;
    try {
      await deleteBotProjectFile(activeProjectId, fileId);
      setProjectFiles((prev) => prev.filter((f) => f.id !== fileId));
      showToast("File deleted", "success");
    } catch (err: any) {
      showToast(err?.message || "Failed to delete file", "error");
    }
  };

  const sendMessage = async () => {
    const trimmedInput = inputValue.trim();
    if (!trimmedInput || isLoading) return;

    // Create conversation if none exists
    if (!activeConversationId) {
      try {
        const conversation = await createBotConversation({
          title: trimmedInput.slice(0, 50),
          project_id: activeProjectId,
          context_type: mode === "default" ? "default" : mode,
          report_data: mode === "report" ? initialContext?.reportData : undefined,
          weakness_data: mode === "weakness" ? initialContext?.weaknessData : undefined,
        });
        setActiveConversationId(conversation.id);
        setActiveConversation(conversation);
        // Continue with the message
        await sendMessageToConversation(conversation.id, trimmedInput);
      } catch (err: any) {
        showToast(err?.message || "Failed to start conversation", "error");
        return;
      }
    } else {
      await sendMessageToConversation(activeConversationId, trimmedInput);
    }
  };

  const sendMessageToConversation = async (conversationId: string, message: string) => {
    const userMessage: BotMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content: message,
      timestamp: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInputValue("");
    setIsLoading(true);

    try {
      const res = await sendBotMessage(conversationId, message);

      const assistantMessage: BotMessage = {
        id: res.messageId || `assistant-${Date.now()}`,
        role: "assistant",
        content: res.response || "I apologize, but I couldn't generate a response. Please try again.",
        thinking: res.thinking,
        timestamp: new Date().toISOString(),
      };

      setMessages((prev) => [...prev, assistantMessage]);
    } catch (err: any) {
      showToast(err?.message || "Failed to send message", "error");

      const errorMessage: BotMessage = {
        id: `error-${Date.now()}`,
        role: "assistant",
        content: "I'm sorry, I encountered an error processing your request. Please try again.",
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, errorMessage]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const toggleThinking = (messageId: string) => {
    setExpandedThinking((prev) => {
      const next = new Set(prev);
      if (next.has(messageId)) {
        next.delete(messageId);
      } else {
        next.add(messageId);
      }
      return next;
    });
  };

  const getModeLabel = () => {
    if (mode === "report") return "Report Analysis";
    if (mode === "weakness") return "Weakness Focus";
    return "Course Assistant";
  };

  const handleAttachClick = () => {
    if (!activeProjectId) {
      showToast("Select a project to upload files.", "error");
      return;
    }
    fileInputRef.current?.click();
  };

  const inputArea = (
    <div className="w-full max-w-[860px] mx-auto">
      <div className="relative rounded-[32px] bg-[#9EC5FF] px-6 py-6">
        <textarea
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="How can I help you?"
          className="min-h-[120px] w-full resize-none bg-transparent text-xl text-[#0F172A] placeholder:text-[#6B7280] focus:outline-none md:text-2xl"
          rows={3}
          disabled={isLoading}
        />
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.pptx,.doc,.docx,.txt"
          multiple
          onChange={handleFileUpload}
          className="hidden"
        />
        <button
          type="button"
          onClick={handleAttachClick}
          className="absolute bottom-5 left-5 text-[#0F172A] opacity-70 transition hover:opacity-100"
          aria-label="Upload project files"
        >
          <Plus size={22} />
        </button>
        <button
          type="button"
          onClick={sendMessage}
          disabled={!inputValue.trim() || isLoading}
          className="absolute bottom-5 right-5 flex h-11 w-11 items-center justify-center rounded-full bg-[#1F5ED7] text-white transition hover:bg-[#1A4FC0] disabled:cursor-not-allowed disabled:opacity-50"
          aria-label="Send message"
        >
          <ArrowUp size={18} />
        </button>
      </div>
      <p className="text-[11px] text-[#94A3B8] mt-3 text-center">
        Press Enter to send, Shift+Enter for new line
        {activeProject && ` · Using ${projectFiles.length} project files`}
      </p>
    </div>
  );

  return (
    <div className="h-full flex bg-[#F4F6F8]">
      <AnimatePresence>
        {isSidebarOpen && (
          <motion.div
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: 288, opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            className="h-full overflow-hidden"
          >
            <BotProjectsSidebar
              activeProjectId={activeProjectId}
              activeConversationId={activeConversationId}
              onSelectProject={handleSelectProject}
              onSelectConversation={handleSelectConversation}
              onNewProject={handleNewProject}
              onNewConversation={handleNewConversation}
              onCollapse={() => setIsSidebarOpen(false)}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {!isSidebarOpen && (
        <div className="w-20 bg-[#E6F1FF] border-r border-[#D7E4FF] flex flex-col items-center py-8 gap-7">
          <button
            type="button"
            onClick={() => setIsSidebarOpen(true)}
            className="h-12 w-12 flex items-center justify-center text-[#0F172A] transition hover:bg-white/60 rounded-2xl"
            aria-label="Open projects sidebar"
          >
            <BookOpen size={24} />
          </button>
          <button
            type="button"
            onClick={() => handleNewConversation(activeProjectId)}
            className="h-12 w-12 flex items-center justify-center text-[#0F172A] transition hover:bg-white/60 rounded-2xl"
            aria-label="New conversation"
          >
            <PlusCircle size={26} />
          </button>
          <button
            type="button"
            onClick={handleNewProject}
            className="h-12 w-12 flex items-center justify-center text-[#0F172A] transition hover:bg-white/60 rounded-2xl"
            aria-label="New project"
          >
            <Folder size={24} />
          </button>
        </div>
      )}

      <div className="flex-1 flex flex-col items-center overflow-hidden">
        <div className="flex-1 w-full max-w-5xl px-6 py-10 flex flex-col">
          <div className="relative flex flex-col items-center">
            <span className="rounded-full bg-[#9EC5FF] px-12 py-3 text-[15px] font-semibold text-[#0F172A] md:text-base">
              {planLabel}
            </span>
            {mode !== "default" && (
              <div className="mt-3 flex flex-wrap items-center justify-center gap-3">
                <span className="rounded-full border border-[#C7D6FF] px-4 py-1 text-xs font-semibold text-[#1F5ED7]">
                  {getModeLabel()}
                </span>
                {onClose && (
                  <button
                    type="button"
                    onClick={onClose}
                    className="text-xs font-semibold text-[#64748B] underline-offset-4 hover:underline"
                  >
                    Exit mode
                  </button>
                )}
              </div>
            )}
          </div>

          {showHero ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-8">
            <div className="flex items-center gap-5">
              <span className="flex h-[60px] w-[60px] items-center justify-center rounded-full border-2 border-[#0F172A]">
                <img src="/icon.svg" alt="EFAIX" className="w-auto" style={{ height: "50px" }} />
              </span>
              <h1 className="text-2xl font-medium text-[#0F172A] md:text-3xl">{greeting}</h1>
            </div>
              {inputArea}
              {activeProject && projectFiles.length > 0 && (
                <div className="flex flex-wrap justify-center gap-2">
                  {projectFiles.map((file) => (
                    <div
                      key={file.id}
                      className="flex items-center gap-2 rounded-full bg-white px-3 py-2 text-xs text-[#0F172A] shadow-sm"
                    >
                      <FileText size={12} className="text-[#1F5ED7]" />
                      <span className="max-w-[140px] truncate">{file.filename}</span>
                      <button
                        type="button"
                        onClick={() => handleDeleteFile(file.id)}
                        className="text-[#94A3B8] hover:text-[#EF4444]"
                        aria-label={`Remove ${file.filename}`}
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="flex-1 overflow-y-auto mt-6 space-y-6">
                {messages.map((message) => (
                  <motion.div
                    key={message.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={`flex gap-4 ${message.role === "user" ? "flex-row-reverse" : ""}`}
                  >
                    <div
                      className={`h-10 w-10 rounded-full flex items-center justify-center shrink-0 ${
                        message.role === "user" ? "bg-[#1F5ED7]" : "bg-[#22C55E]"
                      }`}
                    >
                      {message.role === "user" ? (
                        <User size={18} className="text-white" />
                      ) : (
                        <Bot size={18} className="text-white" />
                      )}
                    </div>
                    <div className="flex-1 max-w-[80%]">
                      {message.role === "assistant" && message.thinking && (
                        <button
                          onClick={() => toggleThinking(message.id)}
                          className="flex items-center gap-2 mb-2 text-xs text-[#1F5ED7] hover:text-[#2f7ad8] transition-colors"
                        >
                          {expandedThinking.has(message.id) ? (
                            <>
                              <ChevronUp size={14} />
                              <span>Hide Thinking</span>
                            </>
                          ) : (
                            <>
                              <ChevronDown size={14} />
                              <span>Show Thinking</span>
                            </>
                          )}
                        </button>
                      )}

                      {message.role === "assistant" &&
                        message.thinking &&
                        expandedThinking.has(message.id) && (
                          <div className="mb-3 rounded-2xl px-4 py-3 bg-[#FEF3C7] border border-[#FCD34D]">
                            <div className="flex items-center gap-2 mb-2">
                              <span className="text-xs font-semibold text-[#92400E]">
                                💭 Thinking Process
                              </span>
                            </div>
                            <p className="text-xs text-[#78350F] whitespace-pre-wrap leading-relaxed">
                              {message.thinking}
                            </p>
                          </div>
                        )}

                      <div
                        className={`rounded-2xl px-4 py-3 text-sm ${
                          message.role === "user"
                            ? "bg-[#D9E9FF] text-[#0F172A]"
                            : "bg-white text-[#0F172A] shadow-sm border border-[#E5E7EB]"
                        }`}
                      >
                        {message.role === "user" ? (
                          <p className="whitespace-pre-wrap">{message.content}</p>
                        ) : (
                          <FormattedMessage content={message.content} />
                        )}
                        <p
                          className={`text-[10px] mt-2 ${
                            message.role === "user" ? "text-[#6B7280]" : "text-[#9CA3AF]"
                          }`}
                        >
                          {new Date(message.timestamp).toLocaleTimeString()}
                        </p>
                      </div>
                    </div>
                  </motion.div>
                ))}

                {isLoading && (
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex gap-4">
                    <div className="h-10 w-10 rounded-full bg-[#22C55E] flex items-center justify-center">
                      <Bot size={18} className="text-white" />
                    </div>
                    <div className="rounded-2xl px-4 py-3 bg-white shadow-sm border border-[#E5E7EB] flex items-center gap-2">
                      <Loader2 size={16} className="animate-spin text-[#1F5ED7]" />
                      <span className="text-sm text-[#9CA3AF]">Thinking...</span>
                    </div>
                  </motion.div>
                )}

                <div ref={messagesEndRef} />
              </div>

              {activeProject && projectFiles.length > 0 && (
                <div className="mt-6 flex flex-wrap gap-2">
                  {projectFiles.map((file) => (
                    <div
                      key={file.id}
                      className="flex items-center gap-2 rounded-full bg-white px-3 py-2 text-xs text-[#0F172A] shadow-sm"
                    >
                      <FileText size={12} className="text-[#1F5ED7]" />
                      <span className="max-w-[140px] truncate">{file.filename}</span>
                      <button
                        type="button"
                        onClick={() => handleDeleteFile(file.id)}
                        className="text-[#94A3B8] hover:text-[#EF4444]"
                        aria-label={`Remove ${file.filename}`}
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="mt-6">{inputArea}</div>
            </>
          )}
        </div>
      </div>

      <CreateProjectDialog
        isOpen={showCreateProject}
        onClose={() => setShowCreateProject(false)}
        onCreate={handleProjectCreated}
      />
    </div>
  );
}
