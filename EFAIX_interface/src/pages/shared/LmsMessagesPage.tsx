import { useEffect, useState } from "react";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { Input, TextArea } from "../../components/Input";
import { lmsApi } from "../../utils/api";

interface Message {
  id: string;
  sender_id?: string;
  recipient_id?: string;
  sender_name?: string;
  recipient_name?: string;
  subject?: string | null;
  body?: string;
  direction?: "inbound" | "outbound";
  is_read?: boolean;
  read_at?: string | null;
  created_at?: string;
}

export function LmsMessagesPage() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [activeTab, setActiveTab] = useState<"inbox" | "sent" | "all">("inbox");
  const [search, setSearch] = useState("");
  const [recipientEmail, setRecipientEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);

  const loadMessages = async () => {
    const data = await lmsApi<{ messages: Message[] }>("/api/messages");
    setMessages(data.messages || []);
  };

  useEffect(() => {
    loadMessages().catch(() => {});
  }, []);

  const handleMarkRead = async (messageId: string) => {
    await lmsApi(`/api/messages/${messageId}/read`, { method: "POST" });
    await loadMessages();
  };

  const handleSend = async () => {
    if (!recipientEmail || !body) return;
    setSending(true);
    try {
      await lmsApi("/api/messages", {
        method: "POST",
        body: JSON.stringify({ recipient_email: recipientEmail, subject, body }),
      });
      setRecipientEmail("");
      setSubject("");
      setBody("");
      await loadMessages();
    } finally {
      setSending(false);
    }
  };

  const filtered = messages.filter((message) => {
    if (activeTab === "inbox" && message.direction !== "inbound") return false;
    if (activeTab === "sent" && message.direction !== "outbound") return false;
    if (!search.trim()) return true;
    const haystack = `${message.subject || ""} ${message.body || ""} ${message.sender_name || ""} ${message.recipient_name || ""}`.toLowerCase();
    return haystack.includes(search.trim().toLowerCase());
  });

  const inboxCount = messages.filter((m) => m.direction === "inbound").length;
  const sentCount = messages.filter((m) => m.direction === "outbound").length;
  const unreadCount = messages.filter((m) => m.direction === "inbound" && !m.is_read).length;

  return (
    <div className="p-6 md:p-8 space-y-6">
      <div>
        <p className="text-xs uppercase tracking-[0.2em] text-[#94A3B8]">Messaging</p>
        <h1 className="text-3xl font-semibold text-[#0F172A]">Messages</h1>
        <p className="text-[#64748B] mt-2">Send updates to your teachers, students, or admins.</p>
      </div>

      <Card>
        <div className="grid gap-4 md:grid-cols-3">
          <Input
            label="Recipient email"
            value={recipientEmail}
            onChange={(e) => setRecipientEmail(e.target.value)}
            placeholder="Recipient email"
          />
          <Input
            label="Subject"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Subject (optional)"
          />
          <div className="md:col-span-2">
            <TextArea
              label="Message"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Write your message"
              rows={4}
            />
          </div>
          <div className="md:col-span-3">
            <Button onClick={handleSend} disabled={sending || !recipientEmail || !body}>
              {sending ? "Sending..." : "Send message"}
            </Button>
          </div>
        </div>
      </Card>

      <Card className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap gap-2">
          {[
            { id: "inbox", label: `Inbox (${inboxCount})`, badge: unreadCount },
            { id: "sent", label: `Sent (${sentCount})` },
            { id: "all", label: `All (${messages.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as "inbox" | "sent" | "all")}
              className={`rounded-full px-4 py-2 text-sm ${
                activeTab === tab.id
                  ? "bg-[#1865c1] text-white"
                  : "bg-white text-[#475569] border border-[#E2E8F0]"
              }`}
            >
              {tab.label}
              {"badge" in tab && tab.badge ? ` - ${tab.badge} unread` : ""}
            </button>
          ))}
        </div>
        <div className="w-full md:max-w-xs">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search messages..."
          />
        </div>
      </Card>

      <div className="space-y-3">
        {filtered.length === 0 ? (
          <Card>
            <p className="text-sm text-[#64748B]">No messages to show.</p>
          </Card>
        ) : (
          filtered.map((message) => (
            <Card key={message.id} className={message.direction === "inbound" && !message.is_read ? "border-[#1865c1]" : ""}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs text-[#94A3B8]">
                    {message.direction === "outbound" ? "To" : "From"}{" "}
                    <span className="text-[#475569]">{message.direction === "outbound" ? message.recipient_name : message.sender_name}</span>
                  </p>
                  <p className="text-sm font-semibold text-[#0F172A] mt-2">
                    {message.subject || "No subject"}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-[#94A3B8]">
                    {message.created_at ? new Date(message.created_at).toLocaleString() : ""}
                  </p>
                  {message.direction === "inbound" && !message.is_read && (
                    <p className="text-xs text-[#EF4444] mt-1">Unread</p>
                  )}
                </div>
              </div>
              <p className="text-sm text-[#0F172A] mt-3">{message.body}</p>
              <div className="flex items-center justify-between mt-3 text-xs text-[#94A3B8]">
                <span>{message.read_at ? `Read ${new Date(message.read_at).toLocaleString()}` : "Not read yet"}</span>
                {message.direction === "inbound" && !message.is_read && (
                  <button
                    onClick={() => handleMarkRead(message.id)}
                    className="text-[#1865c1] hover:underline"
                  >
                    Mark read
                  </button>
                )}
              </div>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
