import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertCircle,
  CheckCircle,
  Clock,
  Eye,
  Filter,
  MessageSquare,
  RefreshCw,
  Save,
  Search,
  Settings,
  Trash2,
  UserCircle,
  XCircle,
} from "lucide-react";
import { api } from "../../utils/api";
import { useToast } from "../../components/Toast";
import { formatDistance } from "date-fns";
import HeroAnimation from "../../components/HeroAnimation";
import { Button } from "../../components/Button";

interface SupportTicket {
  id: string;
  user_id: string;
  category: string;
  severity: string;
  status: string;
  summary: string;
  screenshot_url?: string;
  created_at: string;
  updated_at: string;
}

interface SupportStats {
  total: number;
  open: number;
  in_progress: number;
  waiting_user: number;
  resolved: number;
  closed: number;
  by_severity: {
    high: number;
    medium: number;
    low: number;
  };
  by_category: Record<string, number>;
}

interface SupportConfig {
  support_ticket_limit: number;
  support_ticket_period: string;
  rate_limit_window_hours: number;
}

const statusColors = {
  open: "bg-[#1865c1]/10 text-[#1865c1]",
  in_progress: "bg-[#F59E0B]/15 text-[#B45309]",
  waiting_user: "bg-[#1865c1]/10 text-[#1865c1]",
  resolved: "bg-[#22C55E]/10 text-[#16A34A]",
  closed: "bg-slate-100 text-slate-600",
};

const severityColors = {
  high: "bg-[#FEE2E2] text-[#B91C1C]",
  medium: "bg-[#FEF3C7] text-[#B45309]",
  low: "bg-[#1865c1]/10 text-[#1865c1]",
};

const categoryLabels: Record<string, string> = {
  bug: "Bug Report",
  account: "Account Issue",
  quiz_generation: "Quiz Generation",
  payments: "Payments",
  usability: "Usability",
  other: "Other",
};

export function SupportTicketsPage() {
  const { showToast } = useToast();
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [stats, setStats] = useState<SupportStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedStatus, setSelectedStatus] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null);
  
  // Config state
  const [config, setConfig] = useState<SupportConfig | null>(null);
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [editingLimit, setEditingLimit] = useState<number>(10);
  const [editingPeriod, setEditingPeriod] = useState<string>("daily");
  const [savingConfig, setSavingConfig] = useState(false);

  const loadTickets = async () => {
    setLoading(true);
    try {
      const statusParam = selectedStatus !== "all" ? `?status=${selectedStatus}` : "";
      const response = await api(`/api/support/tickets${statusParam}`);
      setTickets(response.tickets || []);
    } catch (error: any) {
      showToast(error?.body?.detail || "Failed to load tickets", "error");
    } finally {
      setLoading(false);
    }
  };

  const loadStats = async () => {
    try {
      const stats = await api("/api/support/stats");
      setStats(stats);
    } catch (error: any) {
      console.error("Failed to load stats:", error);
    }
  };

  const loadConfig = async () => {
    try {
      const configData = await api("/api/support/config");
      setConfig(configData);
      setEditingLimit(configData.support_ticket_limit);
      setEditingPeriod(configData.support_ticket_period || "daily");
    } catch (error: any) {
      console.error("Failed to load config:", error);
    }
  };

  const handleSaveConfig = async () => {
    if (!editingLimit || editingLimit < 1 || editingLimit > 1000) {
      showToast("Ticket limit must be between 1 and 1000", "error");
      return;
    }

    setSavingConfig(true);
    try {
      const updatedConfig = await api("/api/support/config", {
        method: "PUT",
        body: JSON.stringify({ 
          support_ticket_limit: editingLimit,
          support_ticket_period: editingPeriod
        }),
      });
      setConfig(updatedConfig);
      setShowConfigModal(false);
      showToast("Ticket settings updated successfully", "success");
    } catch (error: any) {
      showToast(error?.body?.detail || "Failed to update config", "error");
    } finally {
      setSavingConfig(false);
    }
  };

  useEffect(() => {
    void loadTickets();
    void loadStats();
    void loadConfig();
  }, [selectedStatus]);

  const filteredTickets = tickets.filter((ticket) => {
    if (!searchQuery) return true;
    const query = searchQuery.toLowerCase();
    return (
      ticket.summary.toLowerCase().includes(query) ||
      ticket.id.toLowerCase().includes(query) ||
      ticket.category.toLowerCase().includes(query)
    );
  });

  const handleTicketClick = (ticket: SupportTicket) => {
    setSelectedTicket(ticket);
  };

  const handleCloseDetails = () => {
    setSelectedTicket(null);
  };

  const handleUpdateStatus = async (ticketId: string, newStatus: string) => {
    try {
      await api(`/api/support/tickets/${ticketId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: newStatus }),
      });
      showToast("Ticket status updated", "success");
      void loadTickets();
      void loadStats();
      if (selectedTicket?.id === ticketId) {
        setSelectedTicket({ ...selectedTicket, status: newStatus });
      }
    } catch (error: any) {
      showToast(error?.body?.detail || "Failed to update status", "error");
    }
  };

  const handleDeleteTicket = async (ticketId: string) => {
    if (!window.confirm("Are you sure you want to delete this ticket? This action cannot be undone.")) {
      return;
    }

    try {
      await api(`/api/support/tickets/${ticketId}`, {
        method: "DELETE",
      });
      showToast("Ticket deleted successfully", "success");
      void loadTickets();
      void loadStats();
      if (selectedTicket?.id === ticketId) {
        setSelectedTicket(null);
      }
    } catch (error: any) {
      showToast(error?.body?.detail || "Failed to delete ticket", "error");
    }
  };

  const formatDate = (dateString: string) => {
    try {
      const date = new Date(dateString);
      return formatDistance(date, new Date(), { addSuffix: true });
    } catch {
      return dateString;
    }
  };

  return (
    <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      {/* Header */}
      <div className="glass rounded-2xl p-6 md:p-8 relative overflow-hidden">
        <HeroAnimation />
        <div className="relative z-10 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-[#1865c1]/10 text-[#1865c1]">
              <span className="w-2 h-2 rounded-full bg-[#1865c1] animate-pulse" />
              EFAIX Support Console
            </span>
            <h1 className="text-3xl md:text-4xl font-semibold text-[#0F172A] mt-3">Support Tickets</h1>
            <p className="text-[#475569] mt-2 max-w-2xl">Manage and respond to user support requests</p>
          </div>
          <Button variant="primary" size="sm" icon={Settings} onClick={() => setShowConfigModal(true)}>
            Settings
          </Button>
        </div>
      </div>

      {/* Stats Overview */}
      {stats && (
        <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
          <div className="glass rounded-2xl p-4 transition-all hover:shadow-lg hover:-translate-y-1 border border-[#1865c1]/10 bg-gradient-to-br from-white via-white to-[#1865c1]/5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-[#64748B]">Total</p>
                <p className="text-2xl font-bold text-[#1865c1] mt-1">{stats.total}</p>
              </div>
              <div className="p-2 bg-[#1865c1]/10 rounded-lg">
                <MessageSquare className="w-8 h-8 text-[#1865c1]" />
              </div>
            </div>
          </div>

          <div className="glass rounded-2xl p-4 transition-all hover:shadow-lg hover:-translate-y-1 border border-[#1865c1]/10 bg-gradient-to-br from-white via-white to-[#1865c1]/5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-[#64748B]">Open</p>
                <p className="text-2xl font-bold text-[#1865c1] mt-1">{stats.open}</p>
              </div>
              <div className="p-2 bg-[#1865c1]/10 rounded-lg">
                <AlertCircle className="w-8 h-8 text-[#1865c1]" />
              </div>
            </div>
          </div>

          <div className="glass rounded-2xl p-4 transition-all hover:shadow-lg hover:-translate-y-1 border border-[#1865c1]/10 bg-gradient-to-br from-white via-white to-[#1865c1]/5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-[#64748B]">In Progress</p>
                <p className="text-2xl font-bold text-[#1865c1] mt-1">{stats.in_progress}</p>
              </div>
              <div className="p-2 bg-[#1865c1]/10 rounded-lg">
                <Clock className="w-8 h-8 text-[#1865c1]" />
              </div>
            </div>
          </div>

          <div className="glass rounded-2xl p-4 transition-all hover:shadow-lg hover:-translate-y-1 border border-[#1865c1]/10 bg-gradient-to-br from-white via-white to-[#1865c1]/5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-[#64748B]">Resolved</p>
                <p className="text-2xl font-bold text-green-600 mt-1">{stats.resolved}</p>
              </div>
              <div className="p-2 bg-green-100 rounded-lg">
                <CheckCircle className="w-8 h-8 text-green-500" />
              </div>
            </div>
          </div>

          <div className="glass rounded-2xl p-4 transition-all hover:shadow-lg hover:-translate-y-1 border border-[#1865c1]/10 bg-gradient-to-br from-white via-white to-[#1865c1]/5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-[#64748B]">High Priority</p>
                <p className="text-2xl font-bold text-red-600 mt-1">{stats.by_severity.high}</p>
              </div>
              <div className="p-2 bg-red-100 rounded-lg">
                <AlertCircle className="w-8 h-8 text-red-500" />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Filters and Search */}
      <div className="glass rounded-2xl p-4 flex flex-wrap items-center gap-4 border border-[#1865c1]/10">
        <div className="flex items-center gap-2 flex-1 min-w-[250px]">
          <Search className="w-5 h-5 text-[#64748B]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search tickets..."
            className="flex-1 px-3 py-2 rounded-lg border border-gray-200 bg-white/70 focus:outline-none focus:ring-2 focus:ring-[#1865c1]/30"
          />
        </div>

        <div className="flex items-center gap-2">
          <Filter className="w-5 h-5 text-[#64748B]" />
          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="px-3 py-2 rounded-lg border border-gray-200 bg-white/70 focus:outline-none focus:ring-2 focus:ring-[#1865c1]/30"
          >
            <option value="all">All Status</option>
            <option value="open">Open</option>
            <option value="in_progress">In Progress</option>
            <option value="waiting_user">Waiting User</option>
            <option value="resolved">Resolved</option>
            <option value="closed">Closed</option>
          </select>
        </div>

        <Button variant="primary" size="sm" icon={RefreshCw} onClick={() => void loadTickets()}>
          Refresh
        </Button>
      </div>

      {/* Tickets List */}
      <div className="glass rounded-2xl overflow-hidden border border-[#1865c1]/10">
        {loading ? (
          <div className="p-12 text-center">
            <RefreshCw className="w-8 h-8 text-[#1865c1] animate-spin mx-auto mb-3" />
            <p className="text-[#64748B]">Loading tickets...</p>
          </div>
        ) : filteredTickets.length === 0 ? (
          <div className="p-12 text-center">
            <MessageSquare className="w-12 h-12 text-[#1865c1]/50 mx-auto mb-3" />
            <p className="text-[#64748B]">No tickets found</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-[#475569] uppercase bg-[#1865c1]/5">
                <tr>
                  <th scope="col" className="px-6 py-3">Ticket ID</th>
                  <th scope="col" className="px-6 py-3">Summary</th>
                  <th scope="col" className="px-6 py-3">Status</th>
                  <th scope="col" className="px-6 py-3">Severity</th>
                  <th scope="col" className="px-6 py-3">Category</th>
                  <th scope="col" className="px-6 py-3">Created</th>
                  <th scope="col" className="px-6 py-3">User</th>
                  <th scope="col" className="px-6 py-3"><span className="sr-only">View</span></th>
                </tr>
              </thead>
              <tbody>
                {filteredTickets.map((ticket) => (
                  <tr key={ticket.id} onClick={() => handleTicketClick(ticket)} className="border-b border-[#1865c1]/10 hover:bg-[#1865c1]/10 cursor-pointer">
                    <td className="px-6 py-4 font-mono text-gray-500 text-xs">{ticket.id.slice(0, 8)}...</td>
                    <td className="px-6 py-4 font-medium text-gray-900">{ticket.summary}</td>
                    <td className="px-6 py-4">
                      <span className={`px-2 py-1 rounded-full text-xs font-medium ${statusColors[ticket.status as keyof typeof statusColors]}`}>
                        {ticket.status.replace("_", " ")}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <span className={`px-2 py-1 rounded-full text-xs font-medium ${severityColors[ticket.severity as keyof typeof severityColors]}`}>
                        {ticket.severity}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <span className="px-2 py-1 rounded-full text-xs font-medium bg-[#1865c1]/10 text-[#1865c1]">
                        {categoryLabels[ticket.category] || ticket.category}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-gray-500">{formatDate(ticket.created_at)}</td>
                    <td className="px-6 py-4 text-gray-500 font-mono text-xs">{ticket.user_id.slice(0, 8)}...</td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button 
                          className="p-2 rounded-lg hover:bg-[#1865c1]/10 transition"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleTicketClick(ticket);
                          }}
                        >
                          <Eye className="w-5 h-5 text-[#64748B]" />
                        </button>
                        <button 
                          className="p-2 rounded-lg hover:bg-red-100 transition"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDeleteTicket(ticket.id);
                          }}
                        >
                          <Trash2 className="w-5 h-5 text-red-500" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Ticket Details Modal */}
      <AnimatePresence>
        {selectedTicket && (
          <motion.div
            key="ticket-details-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50"
            onClick={handleCloseDetails}
          >
            <motion.div
              key="ticket-details-modal"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              className="glass rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="p-6 border-b border-[#1865c1]/10">
                <div className="flex items-start justify-between">
                  <div>
                    <h2 className="text-xl font-semibold text-[#0F172A]">Ticket Details</h2>
                    <p className="text-sm text-[#64748B] mt-1">{selectedTicket.id}</p>
                  </div>
                  <button onClick={handleCloseDetails} className="p-2 rounded-lg hover:bg-gray-100 transition">
                    <XCircle className="w-5 h-5 text-[#64748B]" />
                  </button>
                </div>
              </div>

              <div className="p-6 space-y-4">
                <div>
                  <label className="text-sm font-medium text-[#64748B]">Summary</label>
                  <p className="text-[#0F172A] mt-1">{selectedTicket.summary}</p>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-sm font-medium text-[#64748B]">Category</label>
                    <p className="text-[#0F172A] mt-1">
                      {categoryLabels[selectedTicket.category] || selectedTicket.category}
                    </p>
                  </div>

                  <div>
                    <label className="text-sm font-medium text-[#64748B]">Severity</label>
                    <p className="text-[#0F172A] mt-1 capitalize">{selectedTicket.severity}</p>
                  </div>

                  <div>
                    <label className="text-sm font-medium text-[#64748B]">Status</label>
                    <p className="text-[#0F172A] mt-1 capitalize">{selectedTicket.status.replace("_", " ")}</p>
                  </div>

                  <div>
                    <label className="text-sm font-medium text-[#64748B]">Created</label>
                    <p className="text-[#0F172A] mt-1">{formatDate(selectedTicket.created_at)}</p>
                  </div>
                </div>

                {selectedTicket.screenshot_url && (
                  <div>
                    <label className="text-sm font-medium text-[#64748B] mb-2 block">Screenshot</label>
                    <img
                      src={selectedTicket.screenshot_url}
                      alt="Issue screenshot"
                      className="rounded-xl border border-[#1865c1]/10 max-h-96 w-full object-contain bg-gray-50"
                    />
                  </div>
                )}

                <div className="pt-4 border-t border-[#1865c1]/10">
                  <label className="text-sm font-medium text-[#64748B] mb-2 block">Update Status</label>
                  <div className="flex flex-wrap gap-2">
                    {["open", "in_progress", "waiting_user", "resolved", "closed"].map((status) => (
                      <button
                        key={status}
                        onClick={() => void handleUpdateStatus(selectedTicket.id, status)}
                        className={`px-4 py-2 rounded-lg text-sm font-medium transition ${
                          selectedTicket.status === status
                            ? "bg-[#1865c1] text-white hover:bg-[#1452a0]"
                            : "bg-gray-100 text-gray-700 hover:bg-[#1865c1]/10"
                        }`}
                      >
                        {status.replace("_", " ")}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="p-6 pt-4 border-t border-[#1865c1]/10">
                <label className="text-sm font-medium text-[#64748B] mb-2 block">Delete Ticket</label>
                <button
                  onClick={() => void handleDeleteTicket(selectedTicket.id)}
                  className="px-4 py-2 rounded-lg text-sm font-medium bg-red-100 text-red-700 hover:bg-red-200 transition flex items-center gap-2"
                >
                  <Trash2 className="w-4 h-4" />
                  Delete Ticket
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}

      {/* Config Modal */}
      {showConfigModal && config && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50" onClick={() => setShowConfigModal(false)}>
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="glass rounded-2xl max-w-md w-full"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-6 border-b border-[#1865c1]/10">
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="text-xl font-semibold text-[#0F172A]">Support Settings</h2>
                  <p className="text-sm text-[#64748B] mt-1">Configure support ticket limits</p>
                </div>
                <button onClick={() => setShowConfigModal(false)} className="p-2 rounded-lg hover:bg-gray-100 transition">
                  <XCircle className="w-5 h-5 text-[#64748B]" />
                </button>
              </div>
            </div>

            <div className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-[#64748B] mb-2">
                  Ticket Limit per User
                </label>
                <p className="text-xs text-[#9CA3AF] mb-3">
                  Maximum number of tickets a user can submit per {
                    editingPeriod === "daily" ? "day" :
                    editingPeriod === "weekly" ? "week" :
                    editingPeriod === "monthly" ? "month" : "period"
                  }
                </p>
                <input
                  type="number"
                  min="1"
                  max="1000"
                  value={editingLimit}
                  onChange={(e) => {
                    const rawValue = e.target.value;
                    // Allow empty field for editing
                    if (rawValue === "") {
                      setEditingLimit(1);
                      return;
                    }
                    const value = parseInt(rawValue);
                    if (!isNaN(value)) {
                      setEditingLimit(value);
                    }
                  }}
                  className="w-full px-4 py-3 rounded-xl border border-gray-200 bg-white/70 focus:outline-none focus:ring-2 focus:ring-[#1865c1]/30"
                  placeholder="Enter ticket limit"
                />
                <p className="text-xs text-[#64748B] mt-2">
                  Current limit: <span className="font-semibold text-[#0F172A]">{config.support_ticket_limit}</span> tickets per {
                    config.support_ticket_period === "daily" ? "day" :
                    config.support_ticket_period === "weekly" ? "week" :
                    config.support_ticket_period === "monthly" ? "month" : "period"
                  }
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium text-[#64748B] mb-2">
                  Renewal Frequency
                </label>
                <p className="text-xs text-[#9CA3AF] mb-3">
                  How often the ticket limit resets (does not accumulate)
                </p>
                <select
                  value={editingPeriod}
                  onChange={(e) => setEditingPeriod(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl border border-gray-200 bg-white/70 focus:outline-none focus:ring-2 focus:ring-[#1865c1]/30"
                >
                  <option value="daily">Per Day</option>
                  <option value="weekly">Per Week</option>
                  <option value="monthly">Per Month</option>
                </select>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#1865c1]/10">
                <button
                  onClick={() => setShowConfigModal(false)}
                  className="px-4 py-2 rounded-xl bg-white/60 border border-[#1865c1]/20 hover:bg-white transition"
                >
                  Cancel
                </button>
                <button
                  onClick={() => void handleSaveConfig()}
                  disabled={savingConfig}
                  className="px-6 py-2 rounded-xl bg-[#1865c1] hover:bg-[#1452a0] text-white transition flex items-center gap-2 disabled:opacity-60 shadow-lg shadow-blue-500/20"
                >
                  {savingConfig ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      Save Changes
                    </>
                  )}
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
      </AnimatePresence>
    </motion.div>
  );
}
