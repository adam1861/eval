"""
EFAIX Support Chatbot Service

Provides an LLM-powered chatbot that can help users navigate EFAIX features.
Falls back to suggesting the support ticket form when it cannot answer confidently.
"""

from __future__ import annotations

import json
import logging
import os
import re
from typing import Any, Dict, List, Optional

logger = logging.getLogger("EFAIX.chatbot")

# We reuse the same Cerebras client used elsewhere in the backend (EFAIXBot).
try:
    from server.EFAIX_bot import cerebras_chat  # type: ignore
except Exception:  # pragma: no cover
    cerebras_chat = None  # type: ignore

# Knowledge base about EFAIX features organized by role
EFAIX_KNOWLEDGE = {
    "general": {
        "about": "EFAIX is an AI-powered quiz generation and learning platform that helps teachers create personalized assessments and students practice effectively.",
        "roles": {
            "student": "Students can take assigned tests, practice quizzes, view their progress reports, and get help from EFAIXBot.",
            "teacher": "Teachers can create quizzes using the Quiz Studio, assign tests to classes, and view student performance reports.",
            "admin": "Admins can manage users, classes, tests, and view comprehensive reports across the platform.",
            "superadmin": "Superadmins have all admin privileges plus access to support ticket management and system-wide monitoring.",
        },
        "authentication": "Users can sign up with email or Google OAuth. Passwords must be at least 8 characters long.",
    },
    "student": {
        "dashboard": {
            "description": "The dashboard shows your recent activity, upcoming assignments, and learning progress.",
            "navigation": "Go to the dashboard by clicking 'Dashboard' in the sidebar or navigating to /student/dashboard",
        },
        "practice": {
            "description": "Practice mode allows you to generate quizzes on topics you want to improve. You can upload study materials (PDF, DOCX, PPTX) and EFAIX will generate practice questions.",
            "navigation": "Click 'Practice' in the sidebar or go to /student/practice",
            "steps": [
                "1. Click on 'Practice' in the sidebar",
                "2. Upload your study material (PDF, DOCX, or PPTX up to 20MB)",
                "3. Wait for the quiz to be generated",
                "4. Start practicing with AI-generated questions",
            ],
        },
        "assigned_tests": {
            "description": "View and take tests assigned to you by your teachers. Completed assignments show your scores and feedback.",
            "navigation": "Click 'Assigned Tests' in the sidebar or go to /student/assigned-tests",
        },
        "reports": {
            "description": "View detailed analytics about your performance, strengths, and areas for improvement.",
            "navigation": "Click 'Reports' in the sidebar",
        },
        "EFAIXbot": {
            "description": "EFAIXBot is your AI learning assistant that can help answer questions about course material.",
            "navigation": "Click 'EFAIXBot' in the sidebar",
        },
        "weaknesses": {
            "description": "See concepts where you need more practice based on your quiz performance.",
            "navigation": "Click 'Your Weaknesses' in the sidebar",
        },
    },
    "teacher": {
        "studio": {
            "description": "The Quiz Studio lets you create quizzes by uploading course materials. EFAIX uses AI to generate questions from your PDFs, DOCX, or PPTX files.",
            "navigation": "Click 'Quiz Studio' in the sidebar or go to /teacher/studio",
            "steps": [
                "1. Go to Quiz Studio",
                "2. Upload your course material (PDF, DOCX, or PPTX)",
                "3. Configure quiz settings (difficulty, number of questions)",
                "4. Wait for AI to generate the quiz",
                "5. Review and edit questions if needed",
                "6. Save or assign the quiz to classes",
            ],
        },
        "tests": {
            "description": "Manage your created quizzes. You can assign tests to classes, edit them, or view results.",
            "navigation": "Click 'My Tests' in the sidebar",
        },
        "assign": {
            "description": "Assign quizzes to your classes with due dates and time limits.",
            "steps": [
                "1. Go to 'My Tests'",
                "2. Find the quiz you want to assign",
                "3. Click 'Assign'",
                "4. Select the class",
                "5. Set due date and time limit",
                "6. Click 'Assign Test'",
            ],
        },
        "reports": {
            "description": "View student performance across all your classes and assignments. See detailed analytics about class progress.",
            "navigation": "Click 'Reports' in the sidebar",
        },
    },
    "admin": {
        "users": {
            "description": "Manage all users in the system. You can create, edit, or delete users, and assign roles.",
            "navigation": "Click 'Users' in the sidebar or go to /admin/users",
        },
        "classes": {
            "description": "Create and manage classes. Assign teachers and enroll students.",
            "navigation": "Click 'Classes' in the sidebar",
        },
        "tests": {
            "description": "View and manage all tests created by teachers across the platform.",
            "navigation": "Click 'Tests' in the sidebar",
        },
        "reports": {
            "description": "Access platform-wide analytics and reports across all classes and users.",
            "navigation": "Click 'Reports' in the sidebar",
        },
    },
    "troubleshooting": {
        "upload_failed": {
            "problem": "File upload fails or gets stuck",
            "solutions": [
                "Check that your file is under 20MB",
                "Ensure the file format is PDF, DOCX, or PPTX",
                "Try refreshing the page and uploading again",
                "Check your internet connection",
            ],
        },
        "quiz_not_generating": {
            "problem": "Quiz generation is taking too long or failing",
            "solutions": [
                "Wait a few minutes - quiz generation can take time for large documents",
                "Check if your document has readable text (scanned PDFs may not work)",
                "Try a smaller document or fewer pages",
                "Refresh the page and check 'My Tests' to see if it completed",
            ],
        },
        "cannot_see_assignment": {
            "problem": "Can't see an assigned test",
            "solutions": [
                "Refresh the page",
                "Check if you're enrolled in the correct class",
                "Verify the assignment hasn't expired",
                "Contact your teacher to confirm the assignment",
            ],
        },
        "login_issues": {
            "problem": "Cannot log in or password issues",
            "solutions": [
                "Verify you're using the correct email address",
                "Try the 'Forgot Password' link to reset",
                "Clear your browser cache and cookies",
                "Try a different browser",
                "Contact support if the issue persists",
            ],
        },
    },
}


class SupportChatbot:
    """LLM-powered support chatbot for EFAIX."""
    
    def __init__(self):
        self.confidence_threshold = 0.7
        self.fallback_message = (
            "I'm not confident I can fully answer your question. "
            "For the best assistance, I recommend using our support ticket system where our team can help you directly. "
            "You can submit a ticket by clicking 'Support' in the sidebar."
        )
        self._llm_enabled = bool(str(os.environ.get("CEREBRAS_API_KEY") or "").strip()) and cerebras_chat is not None
    
    def get_knowledge_for_role(self, role: str) -> Dict[str, Any]:
        """Get relevant knowledge for a specific role."""
        knowledge = {
            **EFAIX_KNOWLEDGE.get("general", {}),
            **EFAIX_KNOWLEDGE.get(role, {}),
            **EFAIX_KNOWLEDGE.get("troubleshooting", {}),
        }
        return knowledge
    
    def find_relevant_knowledge(
        self,
        query: str,
        role: str
    ) -> Optional[Dict[str, Any]]:
        """
        Find relevant knowledge based on the query.
        
        This is a simple keyword-based search. In production, you'd use
        embeddings and vector similarity search for better results.
        """
        query_lower = query.lower()
        knowledge = self.get_knowledge_for_role(role)
        
        # Check for key topic matches
        keywords_map = {
            "practice": knowledge.get("practice"),
            "quiz": knowledge.get("studio") or knowledge.get("practice"),
            "generate": knowledge.get("studio") or knowledge.get("practice"),
            "upload": knowledge.get("studio") or knowledge.get("practice"),
            "assign": knowledge.get("assign") or knowledge.get("assigned_tests"),
            "assignment": knowledge.get("assigned_tests"),
            "test": knowledge.get("tests") or knowledge.get("assigned_tests"),
            "report": knowledge.get("reports"),
            "dashboard": knowledge.get("dashboard"),
            "EFAIXbot": knowledge.get("EFAIXbot"),
            "weakness": knowledge.get("weaknesses"),
            "user": knowledge.get("users"),
            "class": knowledge.get("classes"),
            "student": knowledge.get("roles", {}).get("student"),
            "teacher": knowledge.get("roles", {}).get("teacher"),
            "admin": knowledge.get("roles", {}).get("admin"),
            "login": knowledge.get("login_issues"),
            "password": knowledge.get("login_issues"),
            "upload fail": knowledge.get("upload_failed"),
            "stuck": knowledge.get("quiz_not_generating"),
            "slow": knowledge.get("quiz_not_generating"),
        }
        
        for keyword, info in keywords_map.items():
            if keyword in query_lower and info:
                return {
                    "topic": keyword,
                    "info": info,
                    "confidence": 0.8,
                }
        
        return None

    def _extract_json_object(self, text: str) -> Optional[Dict[str, Any]]:
        if not isinstance(text, str):
            return None
        start = text.find("{")
        end = text.rfind("}")
        if start == -1 or end == -1 or end <= start:
            return None
        candidate = text[start : end + 1].strip()
        try:
            return json.loads(candidate)
        except Exception:
            # Sometimes the model wraps JSON in code fences
            fence_match = re.search(r"```(?:json)?\s*(\{.*\})\s*```", text, flags=re.DOTALL | re.IGNORECASE)
            if fence_match:
                try:
                    return json.loads(fence_match.group(1))
                except Exception:
                    return None
            return None

    def _llm_response(
        self,
        query: str,
        role: str,
        context: Optional[List[Dict[str, str]]] = None,
    ) -> Optional[Dict[str, Any]]:
        api_key = str(os.environ.get("CEREBRAS_API_KEY") or "").strip()
        if not api_key or cerebras_chat is None:
            return None

        model = (
            str(os.environ.get("EFAIX_SUPPORT_CHAT_MODEL") or "").strip()
            or str(os.environ.get("EFAIX_BOT_MODEL") or "").strip()
            or str(os.environ.get("CEREBRAS_MODEL") or "").strip()
            or "qwen-3-32b"
        )

        knowledge = self.get_knowledge_for_role(role)
        knowledge_json = json.dumps(knowledge, ensure_ascii=False)
        if len(knowledge_json) > 12_000:
            knowledge_json = knowledge_json[:12_000] + "..."

        system = (
            "You are EFAIX Support Assistant.\n"
            "Your job is to help users navigate EFAIX features and workflows.\n"
            "\n"
            "Grounding / safety rules:\n"
            "- You MUST ONLY use the provided KNOWLEDGE_BASE_JSON and the conversation context.\n"
            "- If the answer is not explicitly supported by the knowledge base, do NOT guess.\n"
            "- If you're not sure, set suggest_ticket=true and use the fallback guidance.\n"
            "- Respond in the same language as the user's message.\n"
            "\n"
            "Output format:\n"
            "Return ONLY valid JSON (no markdown, no extra text) with:\n"
            "{\n"
            '  "response": string,\n'
            '  "confidence": number (0..1),\n'
            '  "suggest_ticket": boolean\n'
            "}\n"
            "\n"
            f"Fallback guidance to use when suggest_ticket=true:\n{self.fallback_message}\n"
            "\n"
            f"KNOWLEDGE_BASE_JSON:\n{knowledge_json}\n"
        )

        messages: List[Dict[str, str]] = [{"role": "system", "content": system}]
        for msg in (context or [])[-8:]:
            msg_role = str(msg.get("role") or "").strip()
            content = str(msg.get("content") or "").strip()
            if msg_role in {"user", "assistant"} and content:
                messages.append({"role": msg_role, "content": content})
        messages.append({"role": "user", "content": query})

        try:
            raw = cerebras_chat(api_key=api_key, messages=messages, model=model, timeout_seconds=30)  # type: ignore[misc]
        except Exception as e:
            logger.warning("Support chatbot LLM call failed: %s", e)
            return None

        parsed = self._extract_json_object(raw)
        if not parsed:
            logger.warning("Support chatbot returned non-JSON response")
            return None

        response_text = str(parsed.get("response") or "").strip()
        suggest_ticket = bool(parsed.get("suggest_ticket", False))
        try:
            confidence = float(parsed.get("confidence", 0.0))
        except Exception:
            confidence = 0.0

        confidence = max(0.0, min(1.0, confidence))
        if not response_text:
            return None

        # Enforce guardrails even if the model forgets.
        if confidence < self.confidence_threshold:
            return {"response": self.fallback_message, "suggest_ticket": True, "confidence": confidence}

        return {"response": response_text, "suggest_ticket": suggest_ticket, "confidence": confidence}
    
    def format_response(
        self,
        knowledge: Optional[Dict[str, Any]],
        query: str,
        role: str
    ) -> Dict[str, Any]:
        """Format the chatbot response based on found knowledge."""
        if not knowledge or knowledge.get("confidence", 0) < self.confidence_threshold:
            return {
                "response": self.fallback_message,
                "suggest_ticket": True,
                "confidence": 0.0,
            }
        
        info = knowledge.get("info", {})
        response_parts = []
        
        # Add description if available
        if isinstance(info, dict):
            if "description" in info:
                response_parts.append(info["description"])
            
            # Add navigation instructions
            if "navigation" in info:
                response_parts.append(f"\n**How to access**: {info['navigation']}")
            
            # Add step-by-step guide if available
            if "steps" in info:
                response_parts.append("\n**Steps**:")
                for step in info["steps"]:
                    response_parts.append(f"  {step}")
            
            # Add solutions for troubleshooting
            if "solutions" in info:
                response_parts.append("\n**Try these solutions**:")
                for solution in info["solutions"]:
                    response_parts.append(f"  • {solution}")
        elif isinstance(info, str):
            response_parts.append(info)
        
        response = "\n".join(response_parts)
        
        # Add helpful footer
        if not response:
            response = self.fallback_message
            suggest_ticket = True
        else:
            response += "\n\nNeed more help? You can always submit a support ticket for personalized assistance."
            suggest_ticket = False
        
        return {
            "response": response,
            "suggest_ticket": suggest_ticket,
            "confidence": knowledge.get("confidence", 0.8),
        }
    
    def get_response(
        self,
        query: str,
        role: str,
        context: Optional[List[Dict[str, str]]] = None,
    ) -> Dict[str, Any]:
        """
        Get a chatbot response for a user query.
        
        Args:
            query: User's question
            role: User's role (student, teacher, admin, superadmin)
            context: Previous conversation messages for context (optional)
        
        Returns:
            Dictionary with response, suggest_ticket flag, and confidence
        """
        if not query or not query.strip():
            return {
                "response": "I'm here to help! Ask me about using EFAIX, navigating features, or troubleshooting issues.",
                "suggest_ticket": False,
                "confidence": 1.0,
            }

        # Prefer the LLM path (grounded + guardrailed). Fall back to deterministic keywords if unavailable.
        if self._llm_enabled:
            llm = self._llm_response(query=query, role=role, context=context)
            if llm:
                return llm
        
        # Find relevant knowledge
        knowledge = self.find_relevant_knowledge(query, role)
        
        # Format and return response
        return self.format_response(knowledge, query, role)
    
    def get_suggested_questions(self, role: str) -> List[str]:
        """Get suggested questions based on user role."""
        suggestions = {
            "student": [
                "How do I start a practice quiz?",
                "Where can I see my assigned tests?",
                "How do I view my performance reports?",
                "What is EFAIXBot and how do I use it?",
            ],
            "teacher": [
                "How do I create a quiz?",
                "How do I assign a test to my class?",
                "Where can I see student results?",
                "What file formats can I upload?",
            ],
            "admin": [
                "How do I manage users?",
                "How do I create a new class?",
                "Where can I view platform-wide reports?",
                "How do I assign a teacher to a class?",
            ],
            "superadmin": [
                "How do I view support tickets?",
                "How do I manage users?",
                "Where can I see system statistics?",
            ],
        }
        
        return suggestions.get(role, [
            "How do I navigate EFAIX?",
            "What can I do on the platform?",
            "How do I get help?",
        ])
