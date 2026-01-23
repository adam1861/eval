import { useEffect, useRef, useState } from "react";
import { Send, Upload, X, FileText, Loader2, Bot, User, ChevronDown, ChevronUp } from "lucide-react";
import { Hero } from "../Hero";
import { Card } from "../Card";
import { Button } from "../Button";
import { Chip } from "../Chip";
import { api, apiUrl } from "../../utils/api";
import { useToast } from "../Toast";
import { motion } from "motion/react";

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

export function EFAIXBot({ initialContext, mode = "default", onClose }: EFAIXBotProps) {
  const { showToast } = useToast();
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputValue, setInputValue] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFile[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [expandedThinking, setExpandedThinking] = useState<Set<string>>(new Set());
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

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

  const getModeColor = () => {
    if (mode === "report") return "#4169E1";
    if (mode === "weakness") return "#F97316";
    return "#1865c1";
  };

  return (
    <div className="h-full flex flex-col">
      <Hero
        title="EFAIXBot"
        description="Your AI-powered learning companion. Upload course materials and ask questions to deepen your understanding."
      />

      {/* Mode indicator */}
      {mode !== "default" && (
        <div className="mb-4 flex items-center gap-2">
          <Chip
            variant={mode === "weakness" ? "warning" : "primary"}
            size="sm"
          >
            {getModeLabel()}
          </Chip>
          {mode === "weakness" && initialContext?.weaknessData?.concept && (
            <span className="text-sm text-[#9CA3AF]">
              Focusing on: {initialContext.weaknessData.concept}
            </span>
          )}
          {mode === "report" && initialContext?.reportData?.title && (
            <span className="text-sm text-[#9CA3AF]">
              Analyzing: {initialContext.reportData.title}
            </span>
          )}
          {onClose && (
            <Button variant="tertiary" size="sm" onClick={onClose}>
              Exit Mode
            </Button>
          )}
        </div>
      )}

      {/* File upload area */}
      {mode === "default" && (
        <Card className="mb-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Upload size={18} className="text-[#1865c1]" />
              <h3 className="text-sm font-semibold">Course Materials</h3>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.pptx,.doc,.docx"
              multiple
              onChange={handleFileUpload}
              className="hidden"
            />
            <Button
              variant="secondary"
              size="sm"
              icon={Upload}
              onClick={() => fileInputRef.current?.click()}
            >
              Upload Files
            </Button>
          </div>
          
          {uploadedFiles.length === 0 ? (
            <p className="text-xs text-[#9CA3AF]">
              Upload PDF, PPTX, or DOCX files to ground the conversation in your course content.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {uploadedFiles.map((file, idx) => (
                <div
                  key={`${file.name}-${idx}`}
                  className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[#1865c1]/10 text-sm"
                >
                  <FileText size={14} className="text-[#1865c1]" />
                  <span className="truncate max-w-[150px]">{file.name}</span>
                  <span className="text-xs text-[#9CA3AF]">({formatFileSize(file.size)})</span>
                  <button
                    onClick={() => removeFile(idx)}
                    className="text-[#9CA3AF] hover:text-[#EF4444] transition-colors"
                  >
                    <X size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* Chat messages */}
      <Card className="flex-1 flex flex-col min-h-0 overflow-hidden">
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
                {/* Thinking toggle button (only for assistant with thinking) */}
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

                {/* Thinking section (collapsible) */}
                {message.role === "assistant" && message.thinking && expandedThinking.has(message.id) && (
                  <div className="mb-3 rounded-xl px-4 py-3 bg-[#FEF3C7] border border-[#FCD34D]">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="text-xs font-semibold text-[#92400E]">💭 Thinking Process</span>
                    </div>
                    <p className="text-xs text-[#78350F] whitespace-pre-wrap leading-relaxed">
                      {message.thinking}
                    </p>
                  </div>
                )}

                {/* Message content */}
                <div
                  className={`rounded-2xl px-4 py-3 ${
                    message.role === "user"
                      ? "bg-[#E7F0FF] text-[#111827]"
                      : "glass"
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
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="flex gap-3"
            >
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

        {/* Input area */}
        <div className="border-t border-[#1865c1]/20 p-4">
          <div className="flex gap-3">
            <textarea
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask a question about your course materials..."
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
          </p>
        </div>
      </Card>
    </div>
  );
}
