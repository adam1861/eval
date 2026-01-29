import { useEffect, useState } from "react";
import { useRef } from "react";
import { motion } from "motion/react";
import { X, Clock, CheckCircle, Trophy, Download, Bug, ListChecks } from "lucide-react";
import { Button } from "./Button";
import { Card } from "./Card";
import { ProgressBar } from "./ProgressBar";
import { Chip } from "./Chip";
import { api, downloadFileFromApi } from "../utils/api";
import { useToast } from "./Toast";

interface QuizTakingProps {
  mode: "assigned" | "practice";
  assignmentId?: string;
  testId?: string;
  onExit: () => void;
}

interface Question {
  id: string;
  question: string;
  options: string[];
  correct_answer?: string;
  section?: string;
  difficulty?: string;
}

export function QuizTaking({ mode, assignmentId, testId, onExit }: QuizTakingProps) {
  const { showToast } = useToast();
  const allowDebug = import.meta.env.VITE_SHOW_DEBUG === "true";
  const [questions, setQuestions] = useState<Question[]>([]);
  const [current, setCurrent] = useState<Question | null>(null);
  const [asked, setAsked] = useState<string[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [phase, setPhase] = useState<"quiz" | "completion">("quiz");
  const [score, setScore] = useState<number>(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [debugPayload, setDebugPayload] = useState<any>(null);
  const [showDebug, setShowDebug] = useState(false);
  const [total, setTotal] = useState(0);
  const [remaining, setRemaining] = useState(0);
  const [userId, setUserId] = useState<string | null>(null);
  const [resolvedTestId, setResolvedTestId] = useState<string | null>(null);
  const [questionNumber, setQuestionNumber] = useState(1);
  const [assignedQuestionNumber, setAssignedQuestionNumber] = useState(1);
  const [assignedLimit, setAssignedLimit] = useState(0);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [questionStartedAt, setQuestionStartedAt] = useState<number | null>(null);
  const [reviewMode, setReviewMode] = useState(false);
  const [feedback, setFeedback] = useState<any>(null);
  const [pendingQuestion, setPendingQuestion] = useState<Question | null>(null);
  const [pendingMeta, setPendingMeta] = useState<any>(null);
  const [sessionXp, setSessionXp] = useState<any | null>(null);
  const [achievementsUnlocked, setAchievementsUnlocked] = useState<string[]>([]);
  const [timeLimitSeconds, setTimeLimitSeconds] = useState<number | null>(null);
  const [timeLeftSeconds, setTimeLeftSeconds] = useState<number | null>(null);
  const [expired, setExpired] = useState(false);
  const autoSubmittedRef = useRef(false);

  const startPractice = async () => {
    if (!testId) return;
    const data = await api<any>("/api/practice/start", {
      method: "POST",
      body: JSON.stringify({ test_id: testId }),
    });
    if (allowDebug) {
      setDebugPayload({ mode: "practice-start", data });
    }
    const serverStartedAt = data?.startedAt || data?.started_at;
    const parsedStartedAt = serverStartedAt ? Date.parse(String(serverStartedAt)) : NaN;
    const startedAtMs = Number.isNaN(parsedStartedAt) ? Date.now() : parsedStartedAt;
    const tlsRaw = data?.timeLimitSeconds ?? data?.time_limit_seconds;
    const tls = typeof tlsRaw === "number" ? tlsRaw : tlsRaw != null ? parseInt(String(tlsRaw), 10) : null;
    const q = data.question;
    if (!q) {
      if (data?.done) {
        setResolvedTestId(String(testId));
        if (data?.limit != null) setTotal(data.limit);
        setScore(data?.score ?? 0);
        setElapsedSeconds(Math.max(0, Math.floor((Date.now() - startedAtMs) / 1000)));
        setStartedAt(startedAtMs);
        setTimeLimitSeconds(Number.isFinite(tls as any) ? Number(tls) : null);
        setTimeLeftSeconds(null);
        setExpired(!!data?.expired);
        setPhase("completion");
        if (data?.expired) showToast("Time is up. Quiz submitted.", "info");
        return;
      }
      throw new Error("No question returned");
    }
    setCurrent({
      id: q.id || q.question,
      question: q.question,
      options: q.options || [],
      correct_answer: q.correct_answer,
      section: q.section,
      difficulty: q.difficulty,
    });
    setAsked([q.question]);
    setResolvedTestId(String(testId));
    const limit = data.totalQuestions || data.total || 0;
    setTotal(limit);
    setRemaining(data.remaining ?? Math.max(0, limit - 1));
    setQuestionNumber(data.questionNumber || 1);
    setScore(0);
    setElapsedSeconds(Math.max(0, Math.floor((Date.now() - startedAtMs) / 1000)));
    setStartedAt(startedAtMs);
    setQuestionStartedAt(Date.now());
    setReviewMode(false);
    setFeedback(null);
    setPendingQuestion(null);
    setPendingMeta(null);
    setSessionXp(null);
    setAchievementsUnlocked([]);
    setTimeLimitSeconds(Number.isFinite(tls as any) ? Number(tls) : null);
    setTimeLeftSeconds(null);
    setExpired(false);
    autoSubmittedRef.current = false;
  };

  // Assigned test: use session endpoints (unchanged)
  const loadAssigned = async () => {
    if (!assignmentId) return;
    try {
      const data = await api<any>("/api/sessions/start", {
        method: "POST",
        body: JSON.stringify({ assignment_id: assignmentId }),
      });
      const tid = data?.test_id || data?.testId;
      if (tid) setResolvedTestId(String(tid));
      const q = data.question;
      const serverStartedAt = data?.startedAt || data?.started_at;
      const parsedStartedAt = serverStartedAt ? Date.parse(String(serverStartedAt)) : NaN;
      const startedAtMs = Number.isNaN(parsedStartedAt) ? Date.now() : parsedStartedAt;
      const tlsRaw = data?.timeLimitSeconds ?? data?.time_limit_seconds;
      const tls = typeof tlsRaw === "number" ? tlsRaw : tlsRaw != null ? parseInt(String(tlsRaw), 10) : null;
      if (!q) {
        if (data?.done) {
          setScore(data?.score ?? 0);
          if (data?.limit != null) setTotal(data.limit);
          setElapsedSeconds(Math.max(0, Math.floor((Date.now() - startedAtMs) / 1000)));
          setStartedAt(startedAtMs);
          setTimeLimitSeconds(Number.isFinite(tls as any) ? Number(tls) : null);
          setTimeLeftSeconds(null);
          setExpired(!!data?.expired);
          setPhase("completion");
          if (data?.expired) showToast("Time is up. Quiz submitted.", "info");
          return;
        }
        throw new Error("No question returned");
      }
      const first = { id: q.id || q.question, question: q.question, options: q.options || [], difficulty: q.difficulty };
      setQuestions([first]);
      setCurrent(first);
      const limit = data.totalQuestions || data.total || 0;
      setTotal(limit);
      setAssignedLimit(limit);
    setAssignedQuestionNumber(data.questionNumber || 1);
    setElapsedSeconds(Math.max(0, Math.floor((Date.now() - startedAtMs) / 1000)));
    setStartedAt(startedAtMs);
    setQuestionStartedAt(Date.now());
    setReviewMode(false);
    setFeedback(null);
    setPendingQuestion(null);
    setPendingMeta(null);
    setSessionXp(null);
    setAchievementsUnlocked([]);
    setTimeLimitSeconds(Number.isFinite(tls as any) ? Number(tls) : null);
    setTimeLeftSeconds(null);
    setExpired(false);
    autoSubmittedRef.current = false;
  } catch (err: any) {
      showToast(err?.message || "Failed to start test", "error");
      onExit();
    } finally {
      setLoading(false);
    }
  };

  const loadPractice = async () => {
    try {
      setScore(0);
      await startPractice();
    } catch (err: any) {
      showToast(err?.message || "Failed to load quiz", "error");
      onExit();
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    api<{ user: any }>("/api/auth/me")
      .then((res) => setUserId(res?.user?.id || null))
      .catch(() => setUserId(null));
    if (mode === "assigned") {
      loadAssigned();
    } else {
      loadPractice();
    }
  }, [mode, assignmentId, testId]);

  useEffect(() => {
    if (phase !== "quiz" || startedAt == null) return;
    const tick = () => {
      const elapsed = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
      setElapsedSeconds(elapsed);
      if (timeLimitSeconds != null) {
        const left = Math.max(0, timeLimitSeconds - elapsed);
        setTimeLeftSeconds(left);
        if (left === 0) setExpired(true);
      } else {
        setTimeLeftSeconds(null);
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [phase, startedAt, timeLimitSeconds]);

  useEffect(() => {
    if (phase !== "quiz") return;
    if (!expired) return;
    if (submitting) return;
    if (autoSubmittedRef.current) return;
    autoSubmittedRef.current = true;

    const submitExpired = async () => {
      try {
        setSubmitting(true);
        if (mode === "practice") {
          if (!testId) throw new Error("Missing test id");
          const res = await api<any>("/api/practice/submit", {
            method: "POST",
            body: JSON.stringify({ test_id: testId }),
          });
          if (allowDebug) {
            setDebugPayload({ mode: "practice-submit", data: res });
          }
          setScore(res?.score ?? 0);
          if (res?.limit != null) setTotal(res.limit);
        } else {
          if (!assignmentId) throw new Error("Missing assignment id");
          const res = await api<any>("/api/sessions/submit", {
            method: "POST",
            body: JSON.stringify({ assignment_id: assignmentId }),
          });
          if (allowDebug) {
            setDebugPayload({ mode: "assigned-submit", data: res });
          }
          setScore(res?.score ?? 0);
          if (res?.limit != null) setTotal(res.limit);
        }
        setFeedback(null);
        setReviewMode(false);
        setPhase("completion");
        showToast("Time is up. Quiz submitted.", "info");
      } catch (err: any) {
        showToast(err?.message || "Failed to submit timed quiz", "error");
        setPhase("completion");
      } finally {
        setSubmitting(false);
      }
    };

    void submitExpired();
  }, [expired, phase, submitting, mode, testId, assignmentId, showToast]);

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  };

  const handleAnswer = (qid: string, val: string) => {
    setAnswers((prev) => ({ ...prev, [qid]: val }));
  };

  const buildFeedback = (payload: any, currentQuestion: Question, studentAnswer: string) => {
    const evaluation = payload?.evaluation || {};
    const mastery = payload?.mastery || {};
    const metrics = evaluation?.metrics || {};
    const isCorrect = Boolean(metrics.is_correct);
    const confidence = metrics.confidence != null ? Math.round(metrics.confidence * 100) : null;
    const timeRatio = metrics.time_ratio != null ? Number(metrics.time_ratio) : null;
    const similarity = metrics.text_similarity != null ? Number(metrics.text_similarity) : null;
    const correctAnswer = evaluation.correct_answer || currentQuestion.correct_answer || "";
    const masteryScore = mastery.mastery_score != null ? Number(mastery.mastery_score) : null;

    let summary = isCorrect ? "Correct answer." : "Incorrect answer.";
    if (!isCorrect && similarity != null && similarity < 0.4) {
      summary = "Your answer did not match the expected concept.";
    }
    if (timeRatio != null && timeRatio < 0.7) {
      summary += " You answered very quickly.";
    } else if (timeRatio != null && timeRatio > 1.4) {
      summary += " You took longer than expected.";
    }

    let impact = "Steady";
    if (masteryScore != null) {
      if (masteryScore >= 80) impact = "Boosted";
      else if (masteryScore < 60) impact = "Needs Review";
    }

    return {
      isCorrect,
      summary,
      studentAnswer,
      correctAnswer,
      masteryScore,
      confidence,
      impact,
      evidence: String(payload?.evidence || payload?.course_excerpt || payload?.courseExcerpt || "").trim(),
    };
  };

  const advanceToNextQuestion = () => {
    if (!pendingQuestion) return;
    setCurrent(pendingQuestion);
    setQuestionStartedAt(Date.now());
    setAnswers({});
    setReviewMode(false);
    setPendingQuestion(null);
    if (pendingMeta) {
      if (mode === "practice") {
        if (pendingMeta.remaining != null) setRemaining(pendingMeta.remaining);
        if (pendingMeta.limit != null) setTotal(pendingMeta.limit);
        if (typeof pendingMeta.answered === "number") {
          setQuestionNumber(pendingMeta.answered + 1);
        }
      } else {
        if (pendingMeta.limit != null) setAssignedLimit(pendingMeta.limit);
        if (typeof pendingMeta.answered === "number") {
          setAssignedQuestionNumber(pendingMeta.answered + 1);
        } else {
          setAssignedQuestionNumber((prev) => prev + 1);
        }
      }
    }
    setPendingMeta(null);
  };

  const renderFeedbackPanel = (showNext: boolean) => {
    if (!feedback) return null;
    return (
      <Card>
        <div className="flex items-start justify-between mb-3">
          <div>
            <p className="text-xs text-[#9CA3AF] mb-1">Answer Feedback</p>
            <h3 className={`text-xl ${feedback.isCorrect ? "text-[#22C55E]" : "text-[#EF4444]"}`}>
              {feedback.isCorrect ? "Correct" : "Needs Review"}
            </h3>
          </div>
          <Chip variant={feedback.isCorrect ? "success" : "warning"} size="sm">
            {feedback.impact}
          </Chip>
        </div>
        <p className="text-sm text-[#475569] mb-3">{feedback.summary}</p>
        <div className="grid md:grid-cols-2 gap-4 mb-4">
          <div className="glass rounded-xl p-3">
            <p className="text-xs text-[#9CA3AF] mb-1">Your answer</p>
            <p className="text-sm">{feedback.studentAnswer || "--"}</p>
          </div>
          <div className="glass rounded-xl p-3">
            <p className="text-xs text-[#9CA3AF] mb-1">Correct answer</p>
            <p className="text-sm">{feedback.correctAnswer || "--"}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 mb-4">
          {feedback.masteryScore != null && (
            <Chip variant="info" size="sm">
              Mastery {feedback.masteryScore}
            </Chip>
          )}
          {feedback.confidence != null && (
            <Chip variant="secondary" size="sm">
              Confidence {feedback.confidence}%
            </Chip>
          )}
        </div>
        {feedback.evidence ? (
          <div className="glass rounded-xl p-3 mb-4">
            <p className="text-xs text-[#9CA3AF] mb-1">Course excerpt</p>
            <p className="text-sm whitespace-pre-wrap">{feedback.evidence}</p>
          </div>
        ) : null}
        {pendingQuestion && (
          <div className="glass rounded-xl p-3 mb-4">
            <p className="text-xs text-[#9CA3AF] mb-1">Next recommended question</p>
            <p className="text-sm">{pendingQuestion.question}</p>
          </div>
        )}
        {showNext && (
          <Button variant="primary" onClick={advanceToNextQuestion}>
            Next Question
          </Button>
        )}
      </Card>
    );
  };

  const handleSubmitPractice = async () => {
    if (!current || !testId) return;
    if (submitting) return;
    if (expired) return;

    const selected = (answers[current.id] || "").trim();
    if (Array.isArray(current.options) && current.options.length > 0 && !selected) {
      showToast("Select an answer first", "error");
      return;
    }
    try {
      setSubmitting(true);
      const timeTakenSeconds = questionStartedAt ? (Date.now() - questionStartedAt) / 1000 : undefined;
      const res = await api<any>("/api/practice/answer", {
        method: "POST",
        body: JSON.stringify({
          test_id: testId,
          student_answer: answers[current.id] || "",
          time_taken_seconds: timeTakenSeconds,
        }),
      });
      if (allowDebug) {
        setDebugPayload({ mode: "practice-answer", data: res });
      }
      if (res?.expired) {
        setFeedback(null);
        setReviewMode(false);
        setPhase("completion");
        showToast("Time is up. Quiz submitted.", "info");
        return;
      }
      setSessionXp({
        xp_awarded: res?.xp_awarded || 0,
        xp_total: res?.xp_total,
        level: res?.level,
        bonus_xp: res?.bonus_xp || 0,
      });
      if (Array.isArray(res?.achievements_unlocked) && res.achievements_unlocked.length > 0) {
        setAchievementsUnlocked(res.achievements_unlocked);
      }
      setScore(res.score ?? score ?? 0);
      setFeedback(buildFeedback(res, current, selected));
      if (res.done || !res.next_question) {
        setRemaining(0);
        setTotal(res.limit || total);
        setReviewMode(false);
        setPhase("completion");
        return;
      }
      if (res.next_question) {
        const q = res.next_question;
        setPendingQuestion({
          id: q.id || q.question,
          question: q.question,
          options: q.options || [],
          correct_answer: q.correct_answer,
          section: q.section,
          difficulty: q.difficulty,
        });
        setPendingMeta({ answered: res.answered, remaining: res.remaining, limit: res.limit });
        setReviewMode(true);
      }
    } catch (err: any) {
      showToast(err?.message || "Failed to submit answer", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitAssigned = async () => {
    if (!assignmentId || !current) return;
    if (submitting) return;
    if (expired) return;

    const selected = (answers[current.id] || "").trim();
    if (Array.isArray(current.options) && current.options.length > 0 && !selected) {
      showToast("Select an answer first", "error");
      return;
    }
    try {
      setSubmitting(true);
      const timeTakenSeconds = questionStartedAt ? (Date.now() - questionStartedAt) / 1000 : undefined;
      const res = await api<any>("/api/sessions/submit-answer", {
        method: "POST",
        body: JSON.stringify({
          assignment_id: assignmentId,
          student_answer: answers[current.id] || "",
          time_taken_seconds: timeTakenSeconds,
        }),
      });

      if (res?.expired) {
        setScore(res.score || 0);
        if (res.limit != null) setTotal(res.limit);
        const tid = res?.test_id || res?.testId;
        if (tid) setResolvedTestId(String(tid));
        setFeedback(null);
        setReviewMode(false);
        setPhase("completion");
        showToast("Time is up. Quiz submitted.", "info");
        return;
      }

      if (res.done) {
        setScore(res.score || 0);
        if (res.limit != null) setTotal(res.limit);
        const tid = res?.test_id || res?.testId;
        if (tid) setResolvedTestId(String(tid));
        setReviewMode(false);
        setFeedback(buildFeedback(res, current, selected));
        setPhase("completion");
        setSessionXp({
          xp_awarded: res?.xp_awarded || 0,
          xp_total: res?.xp_total,
          level: res?.level,
          bonus_xp: res?.bonus_xp || 0,
        });
        if (Array.isArray(res?.achievements_unlocked) && res.achievements_unlocked.length > 0) {
          setAchievementsUnlocked(res.achievements_unlocked);
        }
        return;
      }
      if (res.next_question) {
        setFeedback(buildFeedback(res, current, selected));
        setSessionXp({
          xp_awarded: res?.xp_awarded || 0,
          xp_total: res?.xp_total,
          level: res?.level,
          bonus_xp: res?.bonus_xp || 0,
        });
        if (Array.isArray(res?.achievements_unlocked) && res.achievements_unlocked.length > 0) {
          setAchievementsUnlocked(res.achievements_unlocked);
        }
        const q = res.next_question;
        const nq = {
          id: q.id || q.question,
          question: q.question,
          options: q.options || [],
          correct_answer: q.correct_answer,
          section: q.section,
          difficulty: q.difficulty,
        };
        setPendingQuestion(nq);
        setPendingMeta({ answered: res.answered, limit: res.limit });
        setReviewMode(true);
      }
    } catch (err: any) {
      showToast(err?.message || "Failed to submit", "error");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-sm text-[#9CA3AF]">Loading quiz...</div>
      </div>
    );
  }

  if (phase === "completion") {
    const effectiveTestId = resolvedTestId || testId || null;
    return (
      <div className="min-h-screen flex items-center justify-center p-8 relative overflow-hidden">
      <div className="glass rounded-2xl p-6 w-full max-w-3xl">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm text-[#9CA3AF] mb-1">Quiz complete</p>
              <h3 className="text-3xl font-semibold">Great job!</h3>
            </div>
            <Button variant="tertiary" icon={X} onClick={onExit}>Close</Button>
          </div>
          <div className="mt-6 grid grid-cols-2 gap-4">
            <Card>
              <p className="text-sm text-[#9CA3AF] mb-1">Score</p>
              <p className="text-2xl">{score ?? 0} / {total || "?"}</p>
            </Card>
            <Card>
              <p className="text-sm text-[#9CA3AF] mb-1">Time</p>
              <p className="text-2xl">{formatTime(elapsedSeconds)}</p>
            </Card>
          </div>
          {sessionXp && (
            <div className="mt-6 glass rounded-xl p-4 bg-[#F9FAFB]">
              <p className="text-sm text-[#9CA3AF]">XP Earned</p>
              <p className="text-2xl font-semibold">{sessionXp.xp_awarded + (sessionXp.bonus_xp || 0)} XP</p>
              {sessionXp.bonus_xp ? (
                <p className="text-xs text-[#22C55E]">
                  Bonus for mastery improvement: +{sessionXp.bonus_xp} XP
                </p>
              ) : null}
              <p className="text-xs text-[#9CA3AF] mt-2">
                Total XP: {sessionXp.xp_total ?? "--"} (Level {sessionXp.level ?? "--"})
              </p>
            </div>
          )}
          {achievementsUnlocked.length > 0 && (
            <div className="mt-4 glass rounded-xl p-3 bg-[#FFF8F1]">
              <p className="text-xs text-[#EA580C] mb-2">New badges unlocked</p>
              <div className="flex flex-wrap gap-2">
                {achievementsUnlocked.map((ach) => (
                  <span key={ach} className="px-3 py-1 rounded-full bg-[#FEF3C7] text-[#92400E] text-xs">
                    {ach}
                  </span>
                ))}
              </div>
            </div>
          )}
          {feedback && (
            <div className="mt-6">
              {renderFeedbackPanel(false)}
            </div>
          )}
          <div className="mt-6 flex gap-3">
            <Button
              variant="primary"
              icon={Trophy}
              onClick={() => {
                if (!effectiveTestId) {
                  showToast("Missing test id", "error");
                  return;
                }
                const sid = userId;
                if (!sid) {
                  showToast("Missing user id", "error");
                  return;
                }
                void downloadFileFromApi(
                  `/api/tests/${effectiveTestId}/mastery-report?student_id=${sid}&format=pdf`,
                  `${effectiveTestId}_report.pdf`,
                ).catch((err: any) => showToast(err?.message || "Download failed", "error"));
              }}
            >
              Download Report
            </Button>
            <Button
              variant="secondary"
              icon={Download}
              onClick={() => {
                if (!effectiveTestId) {
                  showToast("Missing test id", "error");
                  return;
                }
                void downloadFileFromApi(`/api/tests/${effectiveTestId}/quiz?format=pdf`, `${effectiveTestId}.pdf`).catch(
                  (err: any) => showToast(err?.message || "Download failed", "error"),
                );
              }}
            >
              Download Quiz
            </Button>
            <Button variant="tertiary" onClick={onExit}>Back to Dashboard</Button>
          </div>
        </div>
      </div>
    );
  }

  if (!current) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-sm text-[#9CA3AF]">No question available.</div>
      </div>
    );
  }

  if (mode === "assigned") {
    const progress = assignedLimit ? Math.round((assignedQuestionNumber / assignedLimit) * 100) : 0;
    const showCountdown = timeLimitSeconds != null;
    const questionsLeft = assignedLimit ? Math.max(0, assignedLimit - assignedQuestionNumber) : 0;
    return (
      <div className="min-h-screen flex flex-col gap-4 p-6 bg-[#F5F7FB]">
        <div className="relative" style={{ minHeight: 76, paddingTop: 8 }}>
          <div className="absolute right-0 top-0 flex items-center gap-2" style={{ zIndex: 10 }}>
            {allowDebug && debugPayload && (
              <Button
                variant="tertiary"
                size="sm"
                icon={Bug}
                style={{
                  background: "rgba(255,255,255,0.72)",
                  border: "1px solid rgba(65,105,225,0.22)",
                  boxShadow: "0 10px 24px rgba(65,105,225,0.10)",
                  whiteSpace: "nowrap",
                }}
                onClick={() => setShowDebug((v) => !v)}
              >
                {showDebug ? "Hide Debug" : "Show Debug"}
              </Button>
            )}
            <Button
              variant="tertiary"
              size="sm"
              icon={X}
              style={{
                background: "rgba(255,255,255,0.72)",
                border: "1px solid rgba(24, 101, 193, 0.22)",
                boxShadow: "0 10px 24px rgba(24, 101, 193, 0.10)",
                whiteSpace: "nowrap",
              }}
              onClick={onExit}
            >
              Exit
            </Button>
          </div>

          <div className="flex justify-center">
            <div style={{ maxWidth: "min(780px, calc(100% - 260px))" }}>
            {(() => {
              const hasLimit = showCountdown && timeLeftSeconds != null && timeLimitSeconds != null;
              const fractionLeft = hasLimit
                ? Math.max(0, Math.min(1, (timeLeftSeconds ?? 0) / Math.max(1, timeLimitSeconds ?? 1)))
                : null;
              const isLowTime = hasLimit ? fractionLeft !== null && fractionLeft <= 0.2 : false;
              const timeText = hasLimit ? formatTime(timeLeftSeconds ?? 0) : formatTime(elapsedSeconds);
              const ringProgress = hasLimit ? fractionLeft ?? 0 : null;

              const isLowRemaining = assignedLimit ? questionsLeft <= Math.max(1, Math.ceil(assignedLimit * 0.15)) : questionsLeft <= 2;
              const remainingFraction = assignedLimit ? Math.max(0, Math.min(1, questionsLeft / Math.max(1, assignedLimit))) : null;

              const ringSize = 30;
              const ringStroke = 3;
              const r = (ringSize - ringStroke) / 2;
              const c = 2 * Math.PI * r;
              const dash = ringProgress != null ? c * ringProgress : c;

              const pillHeight = 64;
              const pillRadius = 20;

              const timePillBg = isLowTime
                ? "rgba(24, 101, 193, 0.25)"
                : "rgba(24, 101, 193, 0.17)";

              const remainingBg = isLowRemaining
                ? "rgba(24, 101, 193, 0.22)"
                : "rgba(24, 101, 193, 0.13)";

              return (
                <div className="flex items-stretch gap-3">
                  <motion.div
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.99 }}
                    className="px-4"
                    style={{
                      height: pillHeight,
                      minWidth: 150,
                      borderRadius: pillRadius,
                      background: timePillBg,
                      border: "1px solid rgba(65,105,225,0.18)",
                      boxShadow: "0 10px 24px rgba(65,105,225,0.12)",
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      paddingLeft: 14,
                      paddingRight: 16,
                    }}
                  >
                    <motion.div
                      className="relative flex items-center justify-center"
                      style={{ width: ringSize, height: ringSize }}
                      animate={isLowTime ? { scale: [1, 1.06, 1] } : { scale: 1 }}
                      transition={isLowTime ? { duration: 1.1, repeat: Infinity, ease: "easeInOut" } : { duration: 0.2 }}
                      title={hasLimit ? "Time left" : "Elapsed time"}
                    >
                      {ringProgress != null ? (
                        <svg width={ringSize} height={ringSize} viewBox={`0 0 ${ringSize} ${ringSize}`}>
                          <circle
                            cx={ringSize / 2}
                            cy={ringSize / 2}
                            r={r}
                            stroke="rgba(24, 101, 193, 0.18)"
                            strokeWidth={ringStroke}
                            fill="none"
                          />
                          <circle
                            cx={ringSize / 2}
                            cy={ringSize / 2}
                            r={r}
                            stroke="rgba(24, 101, 193, 0.95)"
                            strokeWidth={ringStroke}
                            fill="none"
                            strokeLinecap="round"
                            strokeDasharray={`${dash} ${c}`}
                            transform={`rotate(-90 ${ringSize / 2} ${ringSize / 2})`}
                            style={{ transition: "stroke-dasharray 250ms ease" }}
                          />
                        </svg>
                      ) : null}
                      <Clock size={18} className="absolute text-[#1865c1]" />
                    </motion.div>

                    <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", gap: 2 }}>
                      <div
                        className="uppercase tracking-wide text-[#6B7280]"
                        style={{ fontSize: 10, lineHeight: "12px", whiteSpace: "nowrap" }}
                      >
                        {hasLimit ? "Time left" : "Time"}
                      </div>
                      <motion.div
                        key={timeText}
                        initial={{ scale: 1.05, opacity: 0.85 }}
                        animate={{ scale: 1, opacity: 1 }}
                        transition={{ duration: 0.18, ease: "easeOut" }}
                        className="leading-none"
                        style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 30, color: "#0F172A" }}
                      >
                        {timeText}
                      </motion.div>
                    </div>
                  </motion.div>

                  <motion.div
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.99 }}
                    className="px-4"
                    style={{
                      height: pillHeight,
                      minWidth: 210,
                      borderRadius: pillRadius,
                      background: remainingBg,
                      border: "1px solid rgba(24, 101, 193, 0.14)",
                      boxShadow: "0 10px 24px rgba(24, 101, 193, 0.08)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 14,
                    }}
                    title="Questions left"
                  >
                    <div className="flex items-center gap-3">
                      <ListChecks size={18} className="text-[#1865c1]" />
                      <div className="leading-none">
                        <div
                          className="uppercase tracking-wide text-[#6B7280]"
                          style={{ fontSize: 10, lineHeight: "12px", whiteSpace: "nowrap" }}
                        >
                          Questions left
                        </div>
                        <motion.div
                          key={`qleft-${questionsLeft}`}
                          initial={{ y: 2, opacity: 0.85 }}
                          animate={{ y: 0, opacity: 1 }}
                          transition={{ duration: 0.18, ease: "easeOut" }}
                          style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 30, color: "#0F172A" }}
                        >
                          {questionsLeft}
                        </motion.div>
                      </div>
                    </div>
                    {remainingFraction != null ? (
                      <div className="h-2 w-16 rounded-full bg-white/50 overflow-hidden">
                        <motion.div
                          className="h-full rounded-full"
                          style={{ background: "#1865c1" }}
                          initial={false}
                          animate={{ width: `${Math.round(remainingFraction * 100)}%` }}
                          transition={{ duration: 0.25, ease: "easeOut" }}
                        />
                      </div>
                    ) : null}
                  </motion.div>
                </div>
              );
            })()}
          </div>
        </div>
      </div>

        {reviewMode && renderFeedbackPanel(true)}

        {!reviewMode && (
          <Card>
            <div className="flex items-start justify-between mb-4">
              <div>
                <p className="text-xs uppercase text-[#9CA3AF] mb-1">Question</p>
                {current.difficulty ? (
                  <p className="text-xs text-[#1865c1] mb-1">Difficulty: {current.difficulty}</p>
                ) : null}
                <h3 className="text-xl">{current.question}</h3>
              </div>
            </div>
            <div className="space-y-3">
              {current.options?.map((opt, idx) => {
                const selected = answers[current.id] === opt;
                return (
                  <label
                    key={idx}
                    className={`flex items-center gap-2 rounded-lg border px-3 py-2 cursor-pointer ${selected ? "border-[#1865c1] bg-[#1865c1]/10" : "border-[#E5E7EB]"}`}
                  >
                    <input
                      type="radio"
                      name={current.id}
                      checked={selected}
                      onChange={() => handleAnswer(current.id, opt)}
                      disabled={reviewMode || expired}
                    />
                    <span>{opt}</span>
                  </label>
                );
              })}
            </div>
            <div className="mt-4 flex justify-between">
              <Button variant="primary" onClick={handleSubmitAssigned} disabled={submitting || reviewMode || expired}>
                Submit
              </Button>
              <ProgressBar progress={progress} />
            </div>
          </Card>
        )}
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col gap-4 p-6 bg-[#F5F7FB]">
      <div className="relative" style={{ minHeight: 76, paddingTop: 8 }}>
        <div className="absolute right-0 top-0 flex items-center gap-2" style={{ zIndex: 10 }}>
          {allowDebug && debugPayload && (
            <Button
              variant="tertiary"
              size="sm"
              icon={Bug}
              style={{
                background: "rgba(255,255,255,0.72)",
                border: "1px solid rgba(24, 101, 193, 0.22)",
                boxShadow: "0 10px 24px rgba(24, 101, 193, 0.10)",
                whiteSpace: "nowrap",
              }}
              onClick={() => setShowDebug((v) => !v)}
            >
              {showDebug ? "Hide Debug" : "Show Debug"}
            </Button>
          )}
          <Button
            variant="tertiary"
            size="sm"
            icon={X}
            style={{
              background: "rgba(255,255,255,0.72)",
              border: "1px solid rgba(65,105,225,0.22)",
              boxShadow: "0 10px 24px rgba(65,105,225,0.10)",
              whiteSpace: "nowrap",
            }}
            onClick={onExit}
          >
            Exit
          </Button>
        </div>

        <div className="flex justify-center">
          <div style={{ maxWidth: "min(780px, calc(100% - 260px))" }}>
          {(() => {
            const hasLimit = timeLimitSeconds != null && timeLeftSeconds != null;
            const fractionLeft = hasLimit
              ? Math.max(0, Math.min(1, timeLeftSeconds / Math.max(1, timeLimitSeconds)))
              : null;
            const isLowTime = hasLimit ? fractionLeft !== null && fractionLeft <= 0.2 : false;
            const timeText = hasLimit ? formatTime(timeLeftSeconds ?? 0) : formatTime(elapsedSeconds);
            const ringProgress = hasLimit ? fractionLeft ?? 0 : null;

            const totalSafe = typeof total === "number" && total > 0 ? total : null;
            const remainingSafe = typeof remaining === "number" ? remaining : 0;
            const remainingFraction = totalSafe ? Math.max(0, Math.min(1, remainingSafe / totalSafe)) : null;
            const isLowRemaining = totalSafe ? remainingSafe <= Math.max(1, Math.ceil(totalSafe * 0.15)) : remainingSafe <= 2;

            const ringSize = 30;
            const ringStroke = 3;
            const r = (ringSize - ringStroke) / 2;
            const c = 2 * Math.PI * r;
            const dash = ringProgress != null ? c * ringProgress : c;

            const timePillBg = isLowTime
              ? "rgba(24, 101, 193, 0.25)"
              : "rgba(24, 101, 193, 0.17)";

            const remainingBg = isLowRemaining
              ? "rgba(24, 101, 193, 0.22)"
              : "rgba(24, 101, 193, 0.13)";

            const pillHeight = 64;
            const pillRadius = 20;

            return (
              <div className="flex items-stretch gap-3">
                <motion.div
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.99 }}
                  className="px-4"
                  style={{
                    height: pillHeight,
                    minWidth: 150,
                    borderRadius: pillRadius,
                    background: timePillBg,
                    border: "1px solid rgba(65,105,225,0.18)",
                    boxShadow: "0 10px 24px rgba(65,105,225,0.12)",
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    paddingLeft: 14,
                    paddingRight: 16,
                  }}
                >
                  <motion.div
                    className="relative flex items-center justify-center"
                    style={{ width: ringSize, height: ringSize }}
                    animate={isLowTime ? { scale: [1, 1.06, 1] } : { scale: 1 }}
                    transition={isLowTime ? { duration: 1.1, repeat: Infinity, ease: "easeInOut" } : { duration: 0.2 }}
                    title={hasLimit ? "Time left" : "Elapsed time"}
                  >
                    {ringProgress != null ? (
                      <svg width={ringSize} height={ringSize} viewBox={`0 0 ${ringSize} ${ringSize}`}>
                        <circle
                          cx={ringSize / 2}
                          cy={ringSize / 2}
                          r={r}
                          stroke="rgba(65,105,225,0.18)"
                          strokeWidth={ringStroke}
                          fill="none"
                        />
                        <circle
                          cx={ringSize / 2}
                          cy={ringSize / 2}
                          r={r}
                          stroke="rgba(65,105,225,0.95)"
                          strokeWidth={ringStroke}
                          fill="none"
                          strokeLinecap="round"
                          strokeDasharray={`${dash} ${c}`}
                          transform={`rotate(-90 ${ringSize / 2} ${ringSize / 2})`}
                          style={{ transition: "stroke-dasharray 250ms ease" }}
                        />
                      </svg>
                    ) : null}
                    <Clock size={18} className="absolute text-[#1865c1]" />
                  </motion.div>

                  <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", gap: 2 }}>
                    <div
                      className="uppercase tracking-wide text-[#6B7280]"
                      style={{ fontSize: 10, lineHeight: "12px", whiteSpace: "nowrap" }}
                    >
                      {hasLimit ? "Time left" : "Time"}
                    </div>
                    <motion.div
                      key={timeText}
                      initial={{ scale: 1.05, opacity: 0.85 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ duration: 0.18, ease: "easeOut" }}
                      className="leading-none"
                      style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 30, color: "#0F172A" }}
                    >
                      {timeText}
                    </motion.div>
                  </div>
                </motion.div>

                <motion.div
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.99 }}
                  className="px-4"
                  style={{
                    height: pillHeight,
                    minWidth: 210,
                    borderRadius: pillRadius,
                    background: remainingBg,
                    border: "1px solid rgba(65,105,225,0.14)",
                    boxShadow: "0 10px 24px rgba(65,105,225,0.08)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 14,
                  }}
                  title="Questions left"
                >
                  <div className="flex items-center gap-3">
                    <ListChecks size={18} className="text-[#1865c1]" />
                    <div className="leading-none">
                      <div
                        className="uppercase tracking-wide text-[#6B7280]"
                        style={{ fontSize: 10, lineHeight: "12px", whiteSpace: "nowrap" }}
                      >
                        Questions left
                      </div>
                      <motion.div
                        key={`qleft-${remainingSafe}`}
                        initial={{ y: 2, opacity: 0.85 }}
                        animate={{ y: 0, opacity: 1 }}
                        transition={{ duration: 0.18, ease: "easeOut" }}
                        style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 30, color: "#0F172A" }}
                      >
                        {remainingSafe}
                      </motion.div>
                    </div>
                    {remainingFraction != null ? (
                      <div className="h-2 w-16 rounded-full bg-white/50 overflow-hidden">
                        <motion.div
                          className="h-full rounded-full"
                          style={{
                            background: "#1865c1",
                          }}
                          initial={false}
                          animate={{ width: `${Math.round(remainingFraction * 100)}%` }}
                          transition={{ duration: 0.25, ease: "easeOut" }}
                        />
                      </div>
                    ) : null}
                  </div>
                </motion.div>
              </div>
            );
          })()}
          </div>
        </div>
      </div>

      {showDebug && allowDebug && debugPayload && (
        <div className="rounded-xl bg-[#0f172a] text-white/80 p-3 text-xs">
          <div className="mb-2 font-semibold">Debug payload</div>
          <pre className="whitespace-pre-wrap break-words">{JSON.stringify(debugPayload, null, 2)}</pre>
        </div>
      )}

      {reviewMode && renderFeedbackPanel(true)}

      {!reviewMode && (
        <Card>
          <div className="flex items-center justify-between mb-4">
            <div>
              <p className="text-xs uppercase text-[#9CA3AF] mb-1">Practice Quiz</p>
              <h3 className="text-xl">Question {questionNumber} / {total || "?"}</h3>
            </div>
            <div className="w-40">
              <ProgressBar progress={total ? Math.round((questionNumber / total) * 100) : 0} />
            </div>
          </div>

          <div className="rounded-xl border border-[#E5E7EB] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs uppercase text-[#9CA3AF]">{current.section || "Quiz"}</div>
              {current.difficulty ? <div className="text-xs text-[#1865c1]">{current.difficulty}</div> : null}
            </div>
            <div className="font-medium">{current.question}</div>
            {Array.isArray(current.options) && current.options.length > 0 ? (
              current.options.map((opt, idx) => {
                const selected = answers[current.id] === opt;
                return (
                  <label
                    key={idx}
                    className={`flex items-center gap-2 rounded-lg border px-3 py-2 cursor-pointer ${selected ? "border-[#1865c1] bg-[#1865c1]/10" : "border-[#E5E7EB]"}`}
                  >
                    <input
                      type="radio"
                      name={current.id}
                      checked={selected}
                      onChange={() => handleAnswer(current.id, opt)}
                      disabled={reviewMode || expired}
                    />
                    <span>{opt}</span>
                  </label>
                );
              })
            ) : (
              <input
                className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm"
                value={answers[current.id] || ""}
                onChange={(e) => handleAnswer(current.id, e.target.value)}
                placeholder="Your answer"
                disabled={reviewMode || expired}
              />
            )}
          </div>
          <div className="mt-4 flex justify-end">
            <Button variant="primary" onClick={handleSubmitPractice} disabled={submitting || reviewMode || expired}>
              {remaining <= 0 ? "Submit" : "Next"}
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}
