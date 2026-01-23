import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { Bot, ExternalLink, Send, Sparkles, RefreshCw, AlertCircle } from "lucide-react";
import { useAuth } from "../../auth/AuthContext";
import { useNavigate } from "react-router-dom";
import { useSupport } from "../../hooks/useSupportContext";
import { api } from "../../utils/api";
import { useToast } from "../Toast";

interface SupportAssistantProps {
  compact?: boolean;
}

interface Message {
  from: "assistant" | "user";
  text: string;
  suggestTicket?: boolean;
}

export function SupportAssistant({ compact = false }: SupportAssistantProps) {
  const { user } = useAuth();
  const role = user?.role || "student";
  const navigate = useNavigate();
  const { currentError, setPrefilledData } = useSupport();
  const { showToast } = useToast();
  
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [suggestedQuestions, setSuggestedQuestions] = useState<string[]>([]);
  const [messages, setMessages] = useState<Message[]>([
    {
      from: "assistant",
      text: "Hi! I'm your AI Support Assistant. I can help you navigate EFAIX features, answer questions, and troubleshoot issues. What can I help you with?",
    },
  ]);

  const supportPath = `/${role === "superadmin" ? "superadmin" : role}/support${role === "superadmin" ? "-tickets" : ""}`;

  // Keep the UI snappy: show local suggestions immediately (no network call).
  useEffect(() => {
    const suggestionsByRole: Record<string, string[]> = {
      student: [
        "How do I generate a practice quiz?",
        "Why can't I see my assigned tests?",
        "How do I download my report?",
        "How do I retake a quiz I already took?",
      ],
      teacher: [
        "How do I create a quiz in Quiz Studio?",
        "How do I assign a test to a class?",
        "Where can I view student reports?",
        "Why did quiz generation fail?",
      ],
      admin: [
        "How do I manage users and roles?",
        "How do I create/manage classes?",
        "Where do I see platform reports?",
        "Why can't I access a student's report?",
      ],
      superadmin: [
        "How do I view and manage support tickets?",
        "How do I respond to a ticket?",
        "How do I see support stats?",
        "Why is a backend endpoint failing?",
      ],
    };

    setSuggestedQuestions(suggestionsByRole[role] || suggestionsByRole.student);
  }, [role]);

  const quickActions = [
    { 
      label: "Dashboard", 
      to: role === "superadmin" ? "/superadmin/support-tickets" : `/${role}/dashboard`, 
      icon: ExternalLink 
    },
  ];

  const submit = async () => {
    const q = input.trim();
    if (!q) return;

    setMessages((prev) => [...prev, { from: "user", text: q }]);
    setInput("");
    setLoading(true);

    try {
      // Get previous messages for context (last 4 messages)
      const context = messages.slice(-4).map((m) => ({
        role: m.from === "user" ? "user" : "assistant",
        content: m.text,
      }));

      const response = await api("/api/support/chatbot", {
        method: "POST",
        body: JSON.stringify({
          query: q,
          context,
        }),
      });

      setMessages((prev) => [
        ...prev,
        {
          from: "assistant",
          text: response.response || "I'm having trouble responding right now. Please try again or submit a support ticket.",
          suggestTicket: response.suggest_ticket,
        },
      ]);

      if (response.suggested_questions) {
        setSuggestedQuestions(response.suggested_questions);
      }
    } catch (error: any) {
      showToast("Failed to get response from chatbot", "error");
      setMessages((prev) => [
        ...prev,
        {
          from: "assistant",
          text: "I'm having trouble connecting right now. Please try again later or submit a support ticket for help.",
          suggestTicket: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleSuggestedQuestion = (question: string) => {
    setInput(question);
  };

  return (
    <div className={`glass rounded-2xl ${compact ? "p-4" : "p-5"}`}>
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-full bg-blue-100 flex items-center justify-center">
            <Bot className="w-5 h-5 text-[#1865c1]" />
          </div>
          <div>
            <p className="font-semibold text-[#0F172A] leading-tight">AI Support Assistant</p>
            <p className="text-xs text-[#64748B]">
              {currentError ? "Error detected — I can help" : "Ask me anything about EFAIX"}
            </p>
          </div>
        </div>
        <Sparkles className="w-4 h-4 text-[#1865c1]" />
      </div>

      {currentError && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 mb-3">
          <p className="text-xs font-semibold text-red-700 flex items-center gap-1">
            <AlertCircle className="w-3 h-3" />
            Detected error
          </p>
          <p className="text-xs text-red-600 break-words mt-1">{currentError.message}</p>
        </div>
      )}

      <div className="flex flex-wrap gap-2 mb-3">
        {quickActions.map((action) => (
          <button
            key={action.label}
            type="button"
            onClick={() => navigate(action.to)}
            className="px-3 py-2 rounded-xl bg-white/70 border border-gray-200 hover:bg-white transition text-sm flex items-center gap-2"
          >
            <span>{action.label}</span>
            <action.icon className="w-4 h-4 text-[#4169E1]" />
          </button>
        ))}
      </div>

      <div className="space-y-2 mb-3 max-h-56 overflow-auto pr-1">
        {messages.slice(-6).map((m, idx) => (
          <motion.div
            key={`${m.from}-${idx}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            className={`rounded-2xl px-3 py-2 text-sm whitespace-pre-line ${
              m.from === "user"
                ? "bg-[#1865c1] text-white ml-8"
                : "bg-white/70 border border-gray-200 text-[#0F172A] mr-8"
            }`}
          >
            {m.text}
            {m.suggestTicket && (
              <button
                onClick={() => navigate(supportPath)}
                className="mt-2 w-full px-3 py-2 rounded-lg bg-[#1865c1] hover:bg-[#1452a0] text-white text-xs font-medium transition flex items-center justify-center gap-2"
              >
                <Send className="w-3 h-3" />
                Submit Support Ticket
              </button>
            )}
          </motion.div>
        ))}
        {loading && (
          <div className="flex items-center gap-2 text-sm text-[#64748B]">
            <RefreshCw className="w-4 h-4 animate-spin" />
            <span>Thinking...</span>
          </div>
        )}
      </div>

      <div className="flex items-center gap-2">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !loading) submit();
          }}
          disabled={loading}
          placeholder="Ask for help (e.g., 'How do I create a quiz?')"
          className="flex-1 px-4 py-2 rounded-xl border border-gray-200 bg-white/70 focus:outline-none focus:ring-2 focus:ring-[#1865c1]/30 disabled:opacity-50"
        />
        <button
          type="button"
          onClick={submit}
          disabled={loading || !input.trim()}
          className="w-11 h-11 rounded-xl bg-[#1865c1] hover:bg-[#1452a0] transition flex items-center justify-center text-white disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <Send className="w-5 h-5" />
        </button>
      </div>

      {suggestedQuestions.length > 0 && (
        <div className="mt-3 rounded-xl border border-gray-200 bg-white/60 p-3">
          <p className="text-xs font-semibold text-[#475569] mb-2">Suggested questions</p>
          <div className="space-y-2">
            {suggestedQuestions.slice(0, 3).map((question) => (
              <button
                key={question}
                type="button"
                onClick={() => handleSuggestedQuestion(question)}
                className="w-full text-left px-3 py-2 rounded-xl hover:bg-white transition border border-gray-100 text-sm text-[#0F172A]"
              >
                {question}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
