/**
 * API functions for Bot Projects and Conversations
 */

import { api, apiUrl } from "./api";

// Constants
export const BOT_PROJECT_STANDALONE_FILTER = "standalone";

// Types
export interface BotProject {
  id: string;
  name: string;
  description?: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  lastAccessedAt: string;
}

export interface BotConversation {
  id: string;
  title: string;
  contextType: string;
  projectId?: string;
  lastMessageAt?: string;
  messageCount: number;
  summary?: string;
  createdAt: string;
  reportData?: any;
  weaknessData?: any;
}

export interface BotMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  thinking?: string;
  timestamp: string;
}

export interface BotProjectFile {
  id: string;
  filename: string;
  fileType: string;
  fileSize: number;
  createdAt: string;
}

// Project API functions
export async function listBotProjects(
  limit = 50,
  offset = 0
): Promise<BotProject[]> {
  const res = await api<{ projects: BotProject[] }>(
    `/api/bot/projects?limit=${limit}&offset=${offset}`
  );
  return res?.projects || [];
}

export async function getBotProject(projectId: string): Promise<{
  project: BotProject;
  files: BotProjectFile[];
  conversations: BotConversation[];
}> {
  return await api(`/api/bot/projects/${projectId}`);
}

export async function createBotProject(data: {
  name: string;
  description?: string;
  tags?: string[];
}): Promise<BotProject> {
  const res = await api<{ project: BotProject }>("/api/bot/projects", {
    method: "POST",
    body: JSON.stringify(data),
  });
  return res.project;
}

export async function updateBotProject(
  projectId: string,
  data: {
    name?: string;
    description?: string;
    tags?: string[];
  }
): Promise<void> {
  await api(`/api/bot/projects/${projectId}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
}

export async function deleteBotProject(projectId: string): Promise<void> {
  await api(`/api/bot/projects/${projectId}`, {
    method: "DELETE",
  });
}

// Conversation API functions
export async function listBotConversations(params?: {
  projectId?: string | null;
  search?: string;
  limit?: number;
  offset?: number;
}): Promise<BotConversation[]> {
  const queryParams = new URLSearchParams();
  if (params?.projectId) {
    queryParams.set("project_id", params.projectId);
  }
  if (params?.search) {
    queryParams.set("search", params.search);
  }
  if (params?.limit) {
    queryParams.set("limit", String(params.limit));
  }
  if (params?.offset) {
    queryParams.set("offset", String(params.offset));
  }

  const query = queryParams.toString();
  const res = await api<{ conversations: BotConversation[] }>(
    `/api/bot/conversations${query ? `?${query}` : ""}`
  );
  return res?.conversations || [];
}

export async function getBotConversation(
  conversationId: string,
  includeMessages = true
): Promise<{
  conversation: BotConversation;
  messages: BotMessage[];
}> {
  return await api(
    `/api/bot/conversations/${conversationId}?include_messages=${includeMessages}`
  );
}

export async function createBotConversation(data: {
  title?: string;
  project_id?: string | null;
  context_type?: string;
  report_data?: any;
  weakness_data?: any;
}): Promise<BotConversation> {
  const res = await api<{ conversation: BotConversation }>(
    "/api/bot/conversations",
    {
      method: "POST",
      body: JSON.stringify(data),
    }
  );
  return res.conversation;
}

export async function updateBotConversation(
  conversationId: string,
  data: {
    title?: string;
    project_id?: string | null;
    summary?: string;
  }
): Promise<void> {
  await api(`/api/bot/conversations/${conversationId}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
}

export async function deleteBotConversation(
  conversationId: string
): Promise<void> {
  await api(`/api/bot/conversations/${conversationId}`, {
    method: "DELETE",
  });
}

export async function sendBotMessage(
  conversationId: string,
  message: string
): Promise<{
  response: string;
  thinking?: string;
  messageId: string;
}> {
  return await api(`/api/bot/conversations/${conversationId}/messages`, {
    method: "POST",
    body: JSON.stringify({ message }),
  });
}

// Project file API functions
export async function listBotProjectFiles(
  projectId: string
): Promise<BotProjectFile[]> {
  const res = await api<{ files: BotProjectFile[] }>(
    `/api/bot/projects/${projectId}/files`
  );
  return res?.files || [];
}

export async function uploadBotProjectFile(
  projectId: string,
  file: File
): Promise<BotProjectFile> {
  const formData = new FormData();
  formData.append("file", file);

  const token = localStorage.getItem("EFAIX.access_token") || "";
  const headers: Record<string, string> = {};
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const response = await fetch(apiUrl(`/api/bot/projects/${projectId}/files`), {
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
  return res.file;
}

export async function deleteBotProjectFile(
  projectId: string,
  fileId: string
): Promise<void> {
  await api(`/api/bot/projects/${projectId}/files/${fileId}`, {
    method: "DELETE",
  });
}
