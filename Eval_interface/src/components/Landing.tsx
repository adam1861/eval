import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "motion/react";
import {
  ArrowRight,
  BookOpen,
  Brain,
  Check,
  Gauge,
  GraduationCap,
  Layers,
  Lock,
  Menu,
  Sparkles,
  Wand2,
  X,
} from "lucide-react";
import { Button } from "./Button";
import { Modal } from "./Modal";

function scrollToSection(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  el.scrollIntoView({ behavior: "smooth", block: "start" });
}

interface LandingProps {
  initialSalesOpen?: boolean;
}

declare global {
  interface Window {
    Tally?: {
      loadEmbeds: () => void;
    };
  }
}

const stats = [
  { label: "Auto-generated questions", value: "10x" },
  { label: "Grading time saved", value: "72%" },
  { label: "Mastery signals per learner", value: "24+" },
];

const pipeline = [
  {
    title: "Ingest your content",
    body: "Drop PDFs, slides, docs, or a course outline. Eval maps concepts and learning objectives in minutes.",
    icon: Layers,
  },
  {
    title: "Generate aligned assessments",
    body: "AI builds quizzes, short answers, and rubrics aligned to your syllabus and difficulty targets.",
    icon: Wand2,
  },
  {
    title: "Measure mastery",
    body: "Adaptive practice and analytics reveal strengths, misconceptions, and readiness levels.",
    icon: Gauge,
  },
];

const capabilities = [
  {
    title: "Adaptive evaluation engine",
    body: "Serve the next best question based on confidence, topic gaps, and reliability scores.",
    icon: Brain,
  },
  {
    title: "Integrity-first assessment",
    body: "Plagiarism, AI-detection, and proctoring signals keep results trustworthy.",
    icon: Lock,
  },
  {
    title: "Rubrics + feedback",
    body: "Auto-grade short answers, then provide rubric-aligned feedback for revision.",
    icon: BookOpen,
  },
  {
    title: "Question studio",
    body: "Curate and edit AI-generated questions, with blueprint coverage indicators.",
    icon: Sparkles,
  },
];

const audiences = [
  {
    title: "Teachers",
    body: "Turn lessons into practice tests and remediation plans without extra prep time.",
    icon: GraduationCap,
  },
  {
    title: "Schools",
    body: "Standardize evaluation across departments with consistent rubrics and analytics.",
    icon: Layers,
  },
  {
    title: "Training teams",
    body: "Assess onboarding and professional learning with AI-generated evaluation kits.",
    icon: Gauge,
  },
];

export default function Landing({ initialSalesOpen = false }: LandingProps) {
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [proOpen, setProOpen] = useState(false);
  const [salesOpen, setSalesOpen] = useState(initialSalesOpen);

  useEffect(() => {
    if (initialSalesOpen) setSalesOpen(true);
  }, [initialSalesOpen]);

  useEffect(() => {
    const loadEmbeds = () => {
      if (window.Tally) window.Tally.loadEmbeds();
    };

    if (document.querySelector('script[src="https://tally.so/widgets/embed.js"]')) {
      loadEmbeds();
      return;
    }

    const script = document.createElement("script");
    script.src = "https://tally.so/widgets/embed.js";
    script.async = true;
    script.onload = loadEmbeds;
    document.body.appendChild(script);

    return () => {
      script.remove();
    };
  }, []);

  useEffect(() => {
    if (!salesOpen) return;
    if (window.Tally) {
      window.Tally.loadEmbeds();
      return;
    }
    const script = document.querySelector('script[src="https://tally.so/widgets/embed.js"]');
    if (!script) return;
    script.addEventListener("load", () => window.Tally?.loadEmbeds(), { once: true });
  }, [salesOpen]);

  const navItems = [
    { label: "Platform", id: "platform" },
    { label: "Workflow", id: "workflow" },
    { label: "Integrity", id: "integrity" },
    { label: "Use cases", id: "use-cases" },
    { label: "Pricing", id: "pricing" },
    { label: "Contact", id: "contact" },
  ];

  const sectionReveal = {
    initial: { opacity: 0, y: 30 },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once: true, margin: "-100px" },
    transition: { type: "tween", duration: 0.6, ease: [0.2, 0.8, 0.2, 1] as const },
  };

  return (
    <div className="relative min-h-screen overflow-hidden">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -top-40 right-0 h-56 w-56 rounded-full bg-[var(--eval-accent)] opacity-12 blur-3xl" />
        <div className="absolute -bottom-40 left-0 h-64 w-64 rounded-full bg-[var(--eval-accent-2)] opacity-15 blur-3xl" />
      </div>

      <header className="fixed top-0 left-0 right-0 z-50">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex items-center justify-between rounded-3xl border border-[var(--eval-border)] bg-white/85 px-4 py-3 shadow-lg backdrop-blur">
            <button type="button" onClick={() => scrollToSection("top")} className="flex items-center gap-3">
              <img src="/logo.svg" alt="Eval" className="h-8 w-auto" />
              <span className="hidden sm:inline text-sm font-semibold text-[var(--eval-ink)]">Eval AI</span>
            </button>

            <nav className="hidden lg:flex items-center gap-2">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="rounded-full px-3 py-2 text-sm font-semibold text-[var(--eval-muted)] hover:bg-[var(--eval-accent-soft)] hover:text-[var(--eval-accent)]"
                  onClick={() => scrollToSection(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </nav>

            <div className="flex items-center gap-2">
              <Button variant="tertiary" className="hidden sm:inline-flex" onClick={() => navigate("/login")}
              >
                Log in
              </Button>
              <Button icon={ArrowRight} iconPosition="right" onClick={() => navigate("/signup")}
              >
                Start free
              </Button>
              <button
                type="button"
                className="lg:hidden inline-flex items-center justify-center h-11 w-11 rounded-full border border-[var(--eval-border)] bg-white"
                onClick={() => setMobileMenuOpen((open) => !open)}
              >
                {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
              </button>
            </div>
          </div>

          {mobileMenuOpen && (
            <div className="mt-3 rounded-3xl border border-[var(--eval-border)] bg-white/90 p-4 shadow-lg backdrop-blur">
              <div className="flex flex-col gap-2">
                {navItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="rounded-2xl px-3 py-2 text-left text-sm font-semibold text-[var(--eval-ink)] hover:bg-[var(--eval-accent-soft)]"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      scrollToSection(item.id);
                    }}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </header>

      <main id="top" className="relative pt-32 space-y-16">
        <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <motion.div
            {...sectionReveal}
            className="relative overflow-hidden rounded-[32px] border border-[var(--eval-border)] bg-white/80 p-10 shadow-xl"
          >
            <div className="absolute -right-20 -top-10 h-52 w-52 rounded-full bg-[var(--eval-accent)]/20 blur-3xl" />
            <div className="absolute -left-10 bottom-0 h-56 w-56 rounded-full bg-[var(--eval-accent-2)]/20 blur-3xl" />
            <div className="relative grid gap-10 lg:grid-cols-[minmax(0,1fr)_360px]">
              <div className="space-y-6">
                <p className="text-xs font-semibold uppercase tracking-[0.3em] text-[var(--eval-accent)]">EFAIX Eval</p>
                <h1 className="text-4xl font-bold text-[var(--eval-ink)] md:text-5xl">
                  Build rigorous assessments with <span className="eval-gradient-text">confidence</span>.
                </h1>
                <p className="text-lg text-[var(--eval-muted)]">
                  Eval turns course material into aligned questions, adaptive practice, and defensible mastery analytics.
                  Launch assessment programs with confidence.
                </p>
                <div className="flex flex-wrap gap-3">
                  <button
                    className="rounded-full bg-gradient-to-r from-[var(--eval-accent)] to-[var(--eval-accent-2)] px-5 py-2 text-sm font-semibold text-white shadow-lg shadow-[var(--eval-glow)]"
                    onClick={() => navigate("/signup")}
                  >
                    Start free
                  </button>
                  <button
                    className="rounded-full border border-[var(--eval-border)] bg-white px-5 py-2 text-sm font-semibold text-[var(--eval-accent)]"
                    onClick={() => scrollToSection("workflow")}
                  >
                    See workflow
                  </button>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 text-sm text-[var(--eval-muted)]">
                  {[
                    "Adaptive next-question engine",
                    "Rubric-aligned feedback",
                    "Integrity signals + audit trails",
                    "Blueprint coverage analytics",
                  ].map((item) => (
                    <div key={item} className="flex items-start gap-2">
                      <Check size={16} className="text-[var(--eval-accent)] mt-1" />
                      <span>{item}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="space-y-4">
                <div className="rounded-3xl border border-[var(--eval-border)] bg-gradient-to-br from-[var(--eval-accent-soft)] via-white to-[var(--eval-panel-strong)] p-5">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-semibold text-[var(--eval-ink)]">Evaluation command center</p>
                    <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-[var(--eval-accent)]">Live</span>
                  </div>
                  <div className="mt-4 grid gap-3">
                    <div className="rounded-2xl border border-[var(--eval-border)] bg-white/80 p-4">
                      <p className="text-xs uppercase tracking-[0.2em] text-[var(--eval-muted)]">Mastery snapshot</p>
                      <div className="mt-3 flex items-end gap-3">
                        {[76, 58, 82, 66, 91].map((value, idx) => (
                          <div key={value} className="flex flex-col items-center gap-2">
                            <div
                              className="w-6 rounded-full bg-gradient-to-t from-[var(--eval-accent)] to-[var(--eval-accent-2)]"
                              style={{ height: `${value}px` }}
                            />
                            <span className="text-xs text-[var(--eval-muted)]">Q{idx + 1}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="rounded-2xl border border-[var(--eval-border)] bg-white p-4">
                        <p className="text-xs uppercase tracking-[0.2em] text-[var(--eval-muted)]">Integrity</p>
                        <p className="mt-2 text-lg font-semibold text-[var(--eval-ink)]">98.4%</p>
                        <p className="text-xs text-[var(--eval-muted)]">Low anomaly risk</p>
                      </div>
                      <div className="rounded-2xl border border-[var(--eval-border)] bg-white p-4">
                        <p className="text-xs uppercase tracking-[0.2em] text-[var(--eval-muted)]">Next action</p>
                        <p className="mt-2 text-sm font-semibold text-[var(--eval-ink)]">Adaptive quiz ready</p>
                        <p className="text-xs text-[var(--eval-muted)]">5 minutes to deploy</p>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="eval-stat-card p-5">
                  <p className="text-xs font-semibold uppercase tracking-[0.25em] text-[var(--eval-accent)]">Live stats</p>
                  <div className="mt-4 grid gap-3">
                    {stats.map((stat) => (
                      <div key={stat.label} className="flex items-center justify-between text-sm">
                        <span className="text-[var(--eval-muted)]">{stat.label}</span>
                        <span className="font-semibold text-[var(--eval-ink)]">{stat.value}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        </section>

        <section id="platform" className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <motion.div {...sectionReveal} className="space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.25em] text-[var(--eval-accent)]">Platform</p>
                <h2 className="mt-3 text-3xl font-semibold text-[var(--eval-ink)]">Assessment infrastructure, end to end.</h2>
                <p className="mt-2 text-sm text-[var(--eval-muted)]">Adaptive delivery, rubric grading, and integrity checks in one flow.</p>
              </div>
              <button
                className="rounded-full border border-[var(--eval-border)] bg-white px-5 py-2 text-sm font-semibold text-[var(--eval-accent)]"
                onClick={() => navigate("/signup")}
              >
                Launch Eval
              </button>
            </div>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
              {capabilities.map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.title} className="eval-stat-card p-5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--eval-accent-soft)] text-[var(--eval-accent)]">
                      <Icon size={18} />
                    </div>
                    <p className="mt-3 text-lg font-semibold text-[var(--eval-ink)]">{item.title}</p>
                    <p className="mt-2 text-sm text-[var(--eval-muted)]">{item.body}</p>
                  </div>
                );
              })}
            </div>
          </motion.div>
        </section>

        <section id="workflow" className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <motion.div {...sectionReveal} className="rounded-3xl border border-[var(--eval-border)] bg-white/80 p-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.25em] text-[var(--eval-accent)]">Workflow</p>
                <h2 className="mt-3 text-2xl font-semibold text-[var(--eval-ink)]">From content to mastery in 3 steps</h2>
              </div>
              <button
                className="rounded-full border border-[var(--eval-border)] bg-white px-5 py-2 text-sm font-semibold text-[var(--eval-accent)]"
                onClick={() => navigate("/signup")}
              >
                Launch the studio
              </button>
            </div>
            <div className="mt-6 grid gap-4 md:grid-cols-3">
              {pipeline.map((step, idx) => {
                const Icon = step.icon;
                return (
                  <div key={step.title} className="rounded-3xl border border-[var(--eval-border)] bg-white/95 p-6">
                    <div className="flex items-center justify-between">
                      <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--eval-accent-soft)] text-[var(--eval-accent)]">
                        <Icon size={18} />
                      </div>
                      <span className="text-xs font-semibold text-[var(--eval-muted)]">0{idx + 1}</span>
                    </div>
                    <h3 className="mt-4 text-lg font-semibold text-[var(--eval-ink)]">{step.title}</h3>
                    <p className="mt-2 text-sm text-[var(--eval-muted)]">{step.body}</p>
                  </div>
                );
              })}
            </div>
          </motion.div>
        </section>

        <section id="integrity" className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <motion.div {...sectionReveal} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
            <div className="rounded-3xl border border-[var(--eval-border)] bg-white/80 p-6">
              <p className="text-xs font-semibold uppercase tracking-[0.25em] text-[var(--eval-accent)]">Integrity layer</p>
              <h2 className="mt-3 text-2xl font-semibold text-[var(--eval-ink)]">Built for trustworthy evaluation</h2>
              <p className="mt-3 text-sm text-[var(--eval-muted)]">
                Eval combines AI detection, plagiarism checks, and behavioral signals to safeguard assessments.
                Every report includes confidence, anomaly flags, and audit-ready evidence.
              </p>
              <div className="mt-6 space-y-3 text-sm text-[var(--eval-muted)]">
                {["AI plagiarism screening", "Response pattern anomaly alerts", "Rubric-based grading evidence"].map((item) => (
                  <div key={item} className="flex items-start gap-2">
                    <Check size={16} className="text-[var(--eval-accent)] mt-1" />
                    <span>{item}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="rounded-3xl border border-[var(--eval-border)] bg-gradient-to-br from-[var(--eval-accent-soft)] via-white to-[var(--eval-panel-strong)] p-6">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-[var(--eval-ink)]">Integrity scoreboard</p>
                <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-[var(--eval-accent)]">Q3 Audit</span>
              </div>
              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                {[
                  { label: "Content originality", value: "97%" },
                  { label: "Response coherence", value: "93%" },
                  { label: "Cheating risk", value: "Low" },
                  { label: "Proctor coverage", value: "Enabled" },
                ].map((item) => (
                  <div key={item.label} className="rounded-2xl border border-[var(--eval-border)] bg-white/80 p-4">
                    <p className="text-xs uppercase tracking-[0.2em] text-[var(--eval-muted)]">{item.label}</p>
                    <p className="mt-2 text-lg font-semibold text-[var(--eval-ink)]">{item.value}</p>
                  </div>
                ))}
              </div>
            </div>
          </motion.div>
        </section>

        <section id="use-cases" className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <motion.div {...sectionReveal} className="rounded-[32px] border border-[var(--eval-border)] bg-white/80 p-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.25em] text-[var(--eval-accent)]">Use cases</p>
                <h2 className="mt-3 text-3xl font-semibold text-[var(--eval-ink)]">Assessment workflows for every learning team</h2>
              </div>
              <button
                className="rounded-full border border-[var(--eval-border)] bg-white px-5 py-2 text-sm font-semibold text-[var(--eval-accent)]"
                onClick={() => setSalesOpen(true)}
              >
                Talk to sales
              </button>
            </div>
            <div className="mt-8 grid gap-4 md:grid-cols-3">
              {audiences.map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.title} className="eval-stat-card p-5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--eval-accent-soft)] text-[var(--eval-accent)]">
                      <Icon size={18} />
                    </div>
                    <p className="mt-3 text-lg font-semibold text-[var(--eval-ink)]">{item.title}</p>
                    <p className="mt-2 text-sm text-[var(--eval-muted)]">{item.body}</p>
                  </div>
                );
              })}
            </div>
          </motion.div>
        </section>

        <section id="pricing" className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <motion.div {...sectionReveal}>
            <div className="relative overflow-hidden rounded-[32px] border border-[var(--eval-border)] bg-white/80 px-6 py-12 shadow-xl sm:px-10">
              <div className="absolute -top-20 left-12 h-48 w-48 rounded-full bg-[var(--eval-accent-2)]/20 blur-3xl" />
              <div className="absolute -bottom-28 right-4 h-64 w-64 rounded-full bg-[var(--eval-accent)]/20 blur-3xl" />
              <div className="relative z-10 text-center">
                <p className="text-xs font-semibold uppercase tracking-[0.25em] text-[var(--eval-accent)]">Pricing</p>
                <h2 className="mt-3 text-3xl font-semibold text-[var(--eval-ink)]">Plans that scale with your assessment needs</h2>
              </div>
              <div className="relative z-10 mt-12 grid gap-6 md:grid-cols-3">
                {[
                  {
                    name: "Free",
                    price: "$0",
                    description: "Practice quizzes, light analytics",
                    features: ["AI quiz generation", "Basic reports", "Student practice"],
                    action: () => navigate("/signup"),
                  },
                  {
                    name: "Pro",
                    price: "$5 / month",
                    description: "Full studio + adaptive engine",
                    features: ["Adaptive evaluation", "Rubrics and feedback", "Advanced insights"],
                    action: () => setProOpen(true),
                  },
                  {
                    name: "School",
                    price: "Custom",
                    description: "Institution dashboards and governance",
                    features: ["Admin controls", "Integrity toolkit", "Dedicated onboarding"],
                    action: () => setSalesOpen(true),
                  },
                ].map((plan, idx) => {
                  const isFeatured = idx === 1;
                  return (
                    <div
                      key={plan.name}
                      className={`relative rounded-3xl border bg-white/95 p-6 shadow-sm transition duration-300 ${
                        isFeatured
                          ? "border-[var(--eval-accent)] shadow-lg md:-translate-y-2"
                          : "border-[var(--eval-border)] hover:-translate-y-1 hover:shadow-lg"
                      }`}
                    >
                      {isFeatured ? (
                        <span className="absolute -top-3 left-6 rounded-full bg-[var(--eval-accent-soft)] px-3 py-1 text-xs font-semibold uppercase tracking-[0.2em] text-[var(--eval-accent)]">
                          Most popular
                        </span>
                      ) : null}
                      <p className="text-xs uppercase tracking-[0.2em] text-[var(--eval-muted)]">{plan.name}</p>
                      <p className="mt-3 text-3xl font-semibold text-[var(--eval-ink)]">{plan.price}</p>
                      <p className="mt-2 text-sm text-[var(--eval-muted)]">{plan.description}</p>
                      <ul className="mt-5 space-y-2 text-sm text-[var(--eval-muted)]">
                        {plan.features.map((feature) => (
                          <li key={feature} className="flex items-start gap-2">
                            <Check size={16} className="text-[var(--eval-accent)] mt-1" />
                            <span>{feature}</span>
                          </li>
                        ))}
                      </ul>
                      <button
                        className={`mt-6 w-full rounded-full px-4 py-2 text-sm font-semibold text-white ${
                          isFeatured
                            ? "bg-gradient-to-r from-[var(--eval-accent)] to-[var(--eval-accent-2)] shadow-lg"
                            : "bg-[var(--eval-accent)]"
                        }`}
                        onClick={plan.action}
                      >
                        Choose {plan.name}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </motion.div>
        </section>

        <section id="contact" className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <motion.div {...sectionReveal}>
            <div className="rounded-3xl border border-[var(--eval-border)] bg-white/80 p-6">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-2xl font-semibold text-[var(--eval-ink)]">Ready to run smarter evaluations?</h2>
                  <p className="mt-2 text-sm text-[var(--eval-muted)]">Let us tailor Eval to your program goals.</p>
                </div>
                <div className="flex gap-3">
                  <button
                    className="rounded-full border border-[var(--eval-border)] bg-white px-5 py-2 text-sm font-semibold text-[var(--eval-accent)]"
                    onClick={() => setSalesOpen(true)}
                  >
                    Contact sales
                  </button>
                  <button
                    className="rounded-full bg-[var(--eval-accent)] px-5 py-2 text-sm font-semibold text-white"
                    onClick={() => navigate("/signup")}
                  >
                    Start free
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        </section>

        <footer className="mt-10 border-t border-[var(--eval-border)] bg-white/70">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16">
            <div className="grid gap-10 md:grid-cols-4">
              <div className="space-y-4">
                <img src="/logo.svg" alt="Eval" className="h-8 w-auto" />
                <p className="text-sm text-[var(--eval-muted)]">
                  Eval AI turns learning material into rigorous assessments, adaptive practice, and audit-ready mastery insights.
                </p>
              </div>
              <div className="space-y-3 text-sm">
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--eval-muted)]">Platform</p>
                <button className="block text-left text-[var(--eval-ink)] hover:text-[var(--eval-accent)]" onClick={() => scrollToSection("platform")}
                >
                  Capabilities
                </button>
                <button className="block text-left text-[var(--eval-ink)] hover:text-[var(--eval-accent)]" onClick={() => scrollToSection("workflow")}
                >
                  Workflow
                </button>
                <button className="block text-left text-[var(--eval-ink)] hover:text-[var(--eval-accent)]" onClick={() => scrollToSection("integrity")}
                >
                  Integrity
                </button>
              </div>
              <div className="space-y-3 text-sm">
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--eval-muted)]">Solutions</p>
                <button className="block text-left text-[var(--eval-ink)] hover:text-[var(--eval-accent)]" onClick={() => scrollToSection("use-cases")}
                >
                  Schools & universities
                </button>
                <button className="block text-left text-[var(--eval-ink)] hover:text-[var(--eval-accent)]" onClick={() => scrollToSection("pricing")}
                >
                  Pricing
                </button>
                <button className="block text-left text-[var(--eval-ink)] hover:text-[var(--eval-accent)]" onClick={() => navigate("/docs")}
                >
                  Documentation
                </button>
              </div>
              <div className="space-y-3 text-sm">
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--eval-muted)]">Company</p>
                <button className="block text-left text-[var(--eval-ink)] hover:text-[var(--eval-accent)]" onClick={() => scrollToSection("contact")}
                >
                  Contact
                </button>
                <button className="block text-left text-[var(--eval-ink)] hover:text-[var(--eval-accent)]" onClick={() => navigate("/privacy")}
                >
                  Privacy
                </button>
                <button className="block text-left text-[var(--eval-ink)] hover:text-[var(--eval-accent)]" onClick={() => navigate("/terms")}
                >
                  Terms
                </button>
              </div>
            </div>
            <div className="mt-12 flex flex-col gap-4 border-t border-[var(--eval-border)] pt-6 text-xs text-[var(--eval-muted)] sm:flex-row sm:items-center sm:justify-between">
              <span>© {new Date().getFullYear()} EFAIX Eval. All rights reserved.</span>
              <div className="flex gap-3">
                <button
                  className="rounded-full border border-[var(--eval-border)] bg-white px-4 py-2 text-xs font-semibold text-[var(--eval-ink)]"
                  onClick={() => navigate("/signup")}
                >
                  Start free
                </button>
                <button
                  className="rounded-full bg-[var(--eval-accent)] px-4 py-2 text-xs font-semibold text-white"
                  onClick={() => setSalesOpen(true)}
                >
                  Talk to sales
                </button>
              </div>
            </div>
          </div>
        </footer>
      </main>

      <Modal
        isOpen={proOpen}
        onClose={() => setProOpen(false)}
        title="Start Pro"
        description="Payment integration is coming soon. Create your Pro account now."
        size="sm"
      >
        <div className="min-h-[220px] flex items-center justify-center">
          <Button
            variant="primary"
            onClick={() => {
              setProOpen(false);
              navigate("/signup-pro");
            }}
          >
            Start Pro
          </Button>
        </div>
      </Modal>

      <Modal
        isOpen={salesOpen}
        onClose={() => setSalesOpen(false)}
        title="Contact us about School plan"
        description="Tell us about your institution and we will follow up quickly."
        size="lg"
      >
        <div className="w-full">
          <iframe
            data-tally-src="https://tally.so/embed/LZKN8G?alignLeft=1&hideTitle=1&transparentBackground=1&dynamicHeight=1"
            src="https://tally.so/embed/LZKN8G?alignLeft=1&hideTitle=1&transparentBackground=1&dynamicHeight=1"
            loading="lazy"
            width="100%"
            height="972"
            title="Contact sales"
            className="w-full"
            style={{ border: 0 }}
          />
        </div>
      </Modal>
    </div>
  );
}
