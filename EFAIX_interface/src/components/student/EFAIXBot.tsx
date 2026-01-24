import { useEffect, useRef, useState } from "react";
import { ArrowUp, Bot, ChevronDown, ChevronUp, FileText, Loader2, Plus, User, X } from "lucide-react";
import { api, apiUrl } from "../../utils/api";
import { useToast } from "../Toast";
import { motion } from "motion/react";
import type { PlanLevel } from "../../auth/AuthContext";

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  thinking?: string;
  timestamp: string;
}

interface UploadedFile {
  name: string;
  size: number;
  type: string;
}

interface ChatContext {
  type?: "report" | "weakness" | "course";
  reportData?: any;
  weaknessData?: any;
  files?: UploadedFile[];
}

interface EFAIXBotProps {
  initialContext?: ChatContext;
  mode?: "default" | "report" | "weakness";
  onClose?: () => void;
  planLevel?: PlanLevel;
  userName?: string;
}

// Helper to get auth token for file upload
function getAuthToken(): string {
  return localStorage.getItem("EFAIX.access_token") || "";
}

// Component to render formatted message content with markdown support
function FormattedMessage({ content }: { content: string }) {
  const lines = content.split('\n');
  const elements: JSX.Element[] = [];
  let codeBlockLines: string[] = [];
  let inCodeBlock = false;
  let currentParagraph: string[] = [];
  let key = 0;

  const flushParagraph = () => {
    if (currentParagraph.length > 0) {
      const text = currentParagraph.join('\n');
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
    let remaining = text;
    let partKey = 0;

    // Handle bold text **text**
    const boldRegex = /\*\*(.+?)\*\*/g;
    let lastIndex = 0;
    let match;

    while ((match = boldRegex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        parts.push(remaining.substring(lastIndex, match.index));
      }
      parts.push(
        <strong key={`bold-${partKey++}`} className="font-semibold text-[#1F2937]">
          {match[1]}
        </strong>
      );
      lastIndex = match.index + match[0].length;
    }

    if (lastIndex < text.length) {
      parts.push(remaining.substring(lastIndex));
    }

    return parts.length > 0 ? parts : text;
  };

  lines.forEach((line, idx) => {
    const trimmed = line.trim();

    // Handle code blocks
    if (trimmed.startsWith('```')) {
      if (inCodeBlock) {
        // End code block
        elements.push(
          <pre key={key++} className="bg-[#1F2937] text-[#E5E7EB] rounded-lg p-3 mb-3 overflow-x-auto text-xs">
            <code>{codeBlockLines.join('\n')}</code>
          </pre>
        );
        codeBlockLines = [];
        inCodeBlock = false;
      } else {
        // Start code block
        flushParagraph();
        inCodeBlock = true;
      }
      return;
    }

    if (inCodeBlock) {
      codeBlockLines.push(line);
      return;
    }

    // Handle bullet points (• or - or *)
    if (/^[•\-\*]\s+/.test(trimmed)) {
      flushParagraph();
      const bulletText = trimmed.replace(/^[•\-\*]\s+/, '');
      elements.push(
        <div key={key++} className="flex gap-2 mb-2">
          <span className="text-[#1865c1] mt-1">•</span>
          <span className="flex-1">{formatInlineText(bulletText)}</span>
        </div>
      );
      return;
    }

    // Handle numbered lists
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

    // Handle blank lines (paragraph breaks)
    if (trimmed === '') {
      flushParagraph();
      return;
    }

    // Regular text - add to current paragraph
    currentParagraph.push(line);
  });

  // Flush remaining paragraph
  flushParagraph();

  // Flush remaining code block if any
  if (inCodeBlock && codeBlockLines.length > 0) {
    elements.push(
      <pre key={key++} className="bg-[#1F2937] text-[#E5E7EB] rounded-lg p-3 mb-3 overflow-x-auto text-xs">
        <code>{codeBlockLines.join('\n')}</code>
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

export function EFAIXBot({
  initialContext,
  mode = "default",
  onClose,
  planLevel,
  userName,
}: EFAIXBotProps) {
  const { showToast } = useToast();
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputValue, setInputValue] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFile[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [expandedThinking, setExpandedThinking] = useState<Set<string>>(new Set());
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const planLabel = getPlanLabel(planLevel);
  const greeting = getGreeting(userName);
  const hasUserMessages = messages.some((message) => message.role === "user");
  const showHero = !hasUserMessages;

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  useEffect(() => {
    // Initialize with welcome message based on mode
    let welcomeMessage = "Hello! I'm EFAIXBot, your AI learning companion. I can help you understand course materials, explain concepts, and answer your questions.";
    
    if (mode === "report" && initialContext?.reportData) {
      welcomeMessage = `I'm ready to help you understand your performance on "${initialContext.reportData.title || "this test"}". You can ask me questions like:\n\n• "Why is my answer incorrect?"\n• "Why is the provided answer correct?"\n• "Explain this concept in more depth"\n• "What should I study to avoid this mistake next time?"`;
    } else if (mode === "weakness" && initialContext?.weaknessData) {
      const concept = initialContext.weaknessData.concept || "this concept";
      welcomeMessage = `Let's work on improving your understanding of "${concept}". I've reviewed your related mistakes and I'm ready to help you master this topic.\n\nI can:\n• Explain the concept step by step\n• Show you where you made mistakes\n• Create a mini learning plan for you`;
    } else {
      welcomeMessage += "\n\nTo get started, you can:\n• Upload course files (.pdf, .pptx, .docx) for me to reference\n• Ask me any question about your studies";
    }

    setMessages([
      {
        id: "welcome",
        role: "assistant",
        content: welcomeMessage,
        timestamp: new Date().toISOString(),
      },
    ]);

    // If there's initial context with report or weakness data, store it for the session
    if (initialContext) {
      initializeSession(initialContext);
    }
  }, [mode, initialContext]);

  const initializeSession = async (context: ChatContext) => {
    try {
      const res = await api<{ session_id: string }>("/api/chatbot/session", {
        method: "POST",
        body: JSON.stringify({
          context_type: context.type || mode,
          report_data: context.reportData,
          weakness_data: context.weaknessData,
        }),
      });
      if (res?.session_id) {
        setSessionId(res.session_id);
      }
    } catch (err) {
      // Session initialization is optional, continue without it
      console.warn("Could not initialize chatbot session:", err);
    }
  };

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;

    const validExtensions = [".pdf", ".pptx", ".doc", ".docx"];
    const newFiles: UploadedFile[] = [];

    for (const file of Array.from(files)) {
      const ext = file.name.toLowerCase().slice(file.name.lastIndexOf("."));
      if (!validExtensions.includes(ext)) {
        showToast(`Invalid file type: ${file.name}. Supported: PDF, PPTX, DOC, DOCX`, "error");
        continue;
      }

      if (file.size > 20 * 1024 * 1024) {
        showToast(`File too large: ${file.name}. Maximum size is 20MB`, "error");
        continue;
      }

      newFiles.push({
        name: file.name,
        size: file.size,
        type: file.type,
      });

      // Upload file to backend using fetch directly (for FormData)
      try {
        const formData = new FormData();
        formData.append("file", file);
        if (sessionId) {
          formData.append("session_id", sessionId);
        }

        const token = getAuthToken();
        const headers: Record<string, string> = {};
        if (token) {
          headers["Authorization"] = `Bearer ${token}`;
        }

        const response = await fetch(apiUrl("/api/chatbot/upload"), {
          method: "POST",
          credentials: "include",
          headers,
          body: formData,
        });

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          throw new Error(errorData.detail || errorData.message || "Upload failed");
        }

        const res = await response.json();
        if (res?.session_id && !sessionId) {
          setSessionId(res.session_id);
        }

        showToast(`Uploaded: ${file.name}`, "success");
      } catch (err: any) {
        showToast(err?.message || `Failed to upload: ${file.name}`, "error");
        newFiles.pop(); // Remove failed file
      }
    }

    setUploadedFiles((prev) => [...prev, ...newFiles]);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const removeFile = (index: number) => {
    setUploadedFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const sendMessage = async () => {
    const trimmedInput = inputValue.trim();
    if (!trimmedInput || isLoading) return;

    const userMessage: Message = {
      id: `user-${Date.now()}`,
      role: "user",
      content: trimmedInput,
      timestamp: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInputValue("");
    setIsLoading(true);

    try {
      const res = await api<{ response: string; thinking?: string; session_id?: string }>("/api/chatbot/message", {
        method: "POST",
        body: JSON.stringify({
          message: trimmedInput,
          session_id: sessionId,
          context_type: mode,
          has_files: uploadedFiles.length > 0,
        }),
      });

      if (res?.session_id && !sessionId) {
        setSessionId(res.session_id);
      }

      const assistantMessage: Message = {
        id: `assistant-${Date.now()}`,
        role: "assistant",
        content: res?.response || "I apologize, but I couldn't generate a response. Please try again.",
        thinking: res?.thinking || "",
        timestamp: new Date().toISOString(),
      };

      setMessages((prev) => [...prev, assistantMessage]);
    } catch (err: any) {
      showToast(err?.message || "Failed to send message", "error");
      
      const errorMessage: Message = {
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

  const handleAttachClick = () => {
    if (mode !== "default") {
      showToast("Attachments are available in the default mode only.", "error");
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
          accept=".pdf,.pptx,.doc,.docx"
          multiple
          onChange={handleFileUpload}
          className="hidden"
        />
        <button
          type="button"
          onClick={handleAttachClick}
          className="absolute bottom-5 left-5 text-[#0F172A] opacity-70 transition hover:opacity-100"
          aria-label="Upload course materials"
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
        {uploadedFiles.length > 0 && ` · ${uploadedFiles.length} files attached`}
      </p>
    </div>
  );

  return (
    <div className="h-full flex flex-col bg-[#F4F6F8]">
      <div className="flex-1 w-full max-w-5xl mx-auto px-6 py-10 flex flex-col">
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
            {uploadedFiles.length > 0 && (
              <div className="flex flex-wrap justify-center gap-2">
                {uploadedFiles.map((file, idx) => (
                  <div
                    key={`${file.name}-${idx}`}
                    className="flex items-center gap-2 rounded-full bg-white px-3 py-2 text-xs text-[#0F172A] shadow-sm"
                  >
                    <FileText size={12} className="text-[#1F5ED7]" />
                    <span className="max-w-[140px] truncate">{file.name}</span>
                    <span className="text-[10px] text-[#94A3B8]">({formatFileSize(file.size)})</span>
                    <button
                      type="button"
                      onClick={() => removeFile(idx)}
                      className="text-[#94A3B8] hover:text-[#EF4444]"
                      aria-label={`Remove ${file.name}`}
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

            {uploadedFiles.length > 0 && (
              <div className="mt-6 flex flex-wrap gap-2">
                {uploadedFiles.map((file, idx) => (
                  <div
                    key={`${file.name}-${idx}`}
                    className="flex items-center gap-2 rounded-full bg-white px-3 py-2 text-xs text-[#0F172A] shadow-sm"
                  >
                    <FileText size={12} className="text-[#1F5ED7]" />
                    <span className="max-w-[140px] truncate">{file.name}</span>
                    <span className="text-[10px] text-[#94A3B8]">({formatFileSize(file.size)})</span>
                    <button
                      type="button"
                      onClick={() => removeFile(idx)}
                      className="text-[#94A3B8] hover:text-[#EF4444]"
                      aria-label={`Remove ${file.name}`}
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
  );
}
