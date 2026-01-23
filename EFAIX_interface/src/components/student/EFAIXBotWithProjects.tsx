import { useEffect, useRef, useState, useCallback } from "react";
import {
  Send,
  Upload,
  X,
  FileText,
  Loader2,
  Bot,
  User,
  ChevronDown,
  ChevronUp,
  Menu,
  FolderPlus,
} from "lucide-react";
import { Hero } from "../Hero";
import { Card } from "../Card";
import { Button } from "../Button";
import { Chip } from "../Chip";
import { useToast } from "../Toast";
import { motion, AnimatePresence } from "motion/react";
import { BotProjectsSidebar } from "./BotProjectsSidebar";
import { CreateProjectDialog } from "./CreateProjectDialog";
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

export function EFAIXBotWithProjects({
  initialContext,
  mode = "default",
  onClose,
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

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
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

  return (
    <div className="h-full flex">
      {/* Sidebar */}
      <AnimatePresence>
        {isSidebarOpen && (
          <motion.div
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: 280, opacity: 1 }}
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
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main content */}
      <div className="flex-1 flex flex-col h-full overflow-hidden">
        {/* Header */}
        <div className="flex items-center gap-3 p-4 border-b border-[#E3EBFF]">
          <Button
            variant="tertiary"
            size="sm"
            icon={Menu}
            onClick={() => setIsSidebarOpen(!isSidebarOpen)}
          />
          <div className="flex-1">
            {activeProject ? (
              <div>
                <h2 className="font-semibold text-[#1F2937]">{activeProject.name}</h2>
                <p className="text-xs text-[#9CA3AF]">
                  {projectFiles.length} files · {activeConversation?.title || "No conversation"}
                </p>
              </div>
            ) : activeConversation ? (
              <div>
                <h2 className="font-semibold text-[#1F2937]">{activeConversation.title}</h2>
                <p className="text-xs text-[#9CA3AF]">Standalone conversation</p>
              </div>
            ) : (
              <div>
                <h2 className="font-semibold text-[#1F2937]">EFAIXBot</h2>
                <p className="text-xs text-[#9CA3AF]">Your AI learning companion</p>
              </div>
            )}
          </div>

          {/* Mode indicator */}
          {mode !== "default" && (
            <div className="flex items-center gap-2">
              <Chip variant={mode === "weakness" ? "warning" : "primary"} size="sm">
                {getModeLabel()}
              </Chip>
              {onClose && (
                <Button variant="tertiary" size="sm" onClick={onClose}>
                  Exit Mode
                </Button>
              )}
            </div>
          )}
        </div>

        {/* Project files (if in a project) */}
        {activeProject && (
          <div className="px-4 py-3 border-b border-[#1865c1]/20 bg-[#F8FAFC]">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <FileText size={14} className="text-[#1865c1]" />
                <span className="text-sm font-medium">Project Files</span>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.pptx,.doc,.docx,.txt"
                multiple
                onChange={handleFileUpload}
                className="hidden"
              />
              <Button
                variant="tertiary"
                size="sm"
                icon={Upload}
                onClick={() => fileInputRef.current?.click()}
              >
                Upload
              </Button>
            </div>
            {projectFiles.length === 0 ? (
              <p className="text-xs text-[#9CA3AF]">
                Upload files to make them available in all conversations
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {projectFiles.map((file) => (
                  <div
                    key={file.id}
                    className="flex items-center gap-2 px-2 py-1 rounded bg-white border border-[#1865c1]/20 text-xs"
                  >
                    <FileText size={12} className="text-[#1865c1]" />
                    <span className="truncate max-w-[120px]">{file.filename}</span>
                    <span className="text-[#9CA3AF]">({formatFileSize(file.fileSize)})</span>
                    <button
                      onClick={() => handleDeleteFile(file.id)}
                      className="text-[#9CA3AF] hover:text-[#EF4444]"
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {messages.map((message) => (
            <motion.div
              key={message.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className={`flex gap-3 ${message.role === "user" ? "flex-row-reverse" : ""}`}
            >
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                  message.role === "user"
                    ? "bg-[#1865c1]"
                    : "bg-[#22C55E]"
                }`}
              >
                {message.role === "user" ? (
                  <User size={16} className="text-white" />
                ) : (
                  <Bot size={16} className="text-white" />
                )}
              </div>
              <div className="flex-1 max-w-[80%]">
                {message.role === "assistant" && message.thinking && (
                  <button
                    onClick={() => toggleThinking(message.id)}
                    className="flex items-center gap-2 mb-2 text-xs text-[#1865c1] hover:text-[#2f7ad8] transition-colors"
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
                    <div className="mb-3 rounded-xl px-4 py-3 bg-[#FEF3C7] border border-[#FCD34D]">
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
                  className={`rounded-2xl px-4 py-3 ${
                    message.role === "user" ? "bg-[#E7F0FF] text-[#111827]" : "glass"
                  }`}
                >
                  {message.role === "user" ? (
                    <p className="text-sm whitespace-pre-wrap">{message.content}</p>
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
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex gap-3">
              <div className="w-8 h-8 rounded-full bg-[#22C55E] flex items-center justify-center">
                <Bot size={16} className="text-white" />
              </div>
              <div className="glass rounded-2xl px-4 py-3 flex items-center gap-2">
                <Loader2 size={16} className="animate-spin text-[#1865c1]" />
                <span className="text-sm text-[#9CA3AF]">Thinking...</span>
              </div>
            </motion.div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Input */}
        <div className="border-t border-[#1865c1]/20 p-4">
          <div className="flex gap-3">
            <textarea
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                activeProject
                  ? "Ask about your project materials..."
                  : "Ask a question..."
              }
              className="flex-1 resize-none border-0 bg-[#F8FAFC] rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#1865c1]/20"
              rows={2}
              disabled={isLoading}
            />
            <Button
              variant="primary"
              icon={Send}
              onClick={sendMessage}
              disabled={!inputValue.trim() || isLoading}
            >
              Send
            </Button>
          </div>
          <p className="text-[10px] text-[#9CA3AF] mt-2">
            Press Enter to send, Shift+Enter for new line
            {activeProject && ` · Using ${projectFiles.length} project files as context`}
          </p>
        </div>
      </div>

      {/* Create Project Dialog */}
      <CreateProjectDialog
        isOpen={showCreateProject}
        onClose={() => setShowCreateProject(false)}
        onCreate={handleProjectCreated}
      />
    </div>
  );
}
