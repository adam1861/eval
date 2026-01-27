import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "motion/react";
import { ArrowRight } from "lucide-react";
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

export default function Landing({ initialSalesOpen = false }: LandingProps) {
  const navigate = useNavigate();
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

      <header className="academy-header">
        <div className="academy-header-inner">
          <button type="button" onClick={() => scrollToSection("top")} className="academy-logo">
            <img src="/full_logo.svg" alt="Eval" className="h-[50px] w-auto" />
          </button>
          <nav className="academy-nav" aria-label="Primary">
            {[
              { label: "Features", id: "platform" },
              { label: "Workflow", id: "workflow" },
              { label: "Integrity", id: "integrity" },
              { label: "Pricing", id: "pricing" },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                className="academy-nav-button"
                onClick={() => scrollToSection(item.id)}
              >
                {item.label}
              </button>
            ))}
          </nav>
          <div className="academy-actions">
            <button type="button" className="academy-action" onClick={() => navigate("/login")}>
              Sign in
            </button>
            <button type="button" className="academy-action academy-primary" onClick={() => setSalesOpen(true)}>
              Request a Demo
              <ArrowRight size={16} />
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="relative pt-8 space-y-16 eval-shell">
        <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <motion.div {...sectionReveal} className="eval-hero-frame eval-hero-pattern">
            <div className="eval-hero-content">
              <h1 className="eval-hero-title">
                <span className="eval-hero-lead">Think, plan, and track</span>
                <span className="eval-hero-main">
                  mastery with <span className="eval-hero-accent">Eval AI</span>
                </span>
              </h1>
              <p className="eval-hero-subtitle">
                Eval turns course material into adaptive assessments, fast feedback, and mastery insights for every learner.
              </p>
              <div className="eval-hero-actions">
                <button
                  className="eval-hero-primary rounded-full bg-[#1f6fe5] px-6 py-3 text-sm font-semibold text-white shadow-[0_18px_40px_-18px_rgba(31,111,229,0.7)]"
                  onClick={() => setSalesOpen(true)}
                >
                  Request a Demo
                </button>
                <button
                  className="eval-hero-secondary rounded-full border border-[var(--eval-border)] bg-white px-6 py-3 text-sm font-semibold text-[var(--eval-ink)]"
                  onClick={() => navigate("/signup")}
                >
                  Start free
                </button>
              </div>
              <div className="eval-hero-indicator">
                <span />
                <span />
                <span className="is-active" />
                <span />
                <span />
              </div>
            </div>

            <div className="eval-hero-floats">
              <div className="eval-float-note">
                <p>Auto-generate aligned quizzes, practice, and rubrics in minutes.</p>
              </div>

              <div className="eval-float-card eval-float-left">
                <p className="eval-float-title">Mastery trend</p>
                <div className="eval-mini-chart">
                  <span style={{ height: "30%" }} />
                  <span style={{ height: "55%" }} />
                  <span style={{ height: "42%" }} />
                  <span style={{ height: "75%" }} />
                  <span style={{ height: "60%" }} />
                </div>
                <p className="eval-float-meta">+18% confidence gain</p>
              </div>

              <div className="eval-float-card eval-float-center">
                <p className="eval-float-title">Connect sources</p>
                <div className="eval-float-nodes">
                  <span>PDF</span>
                  <span>Slides</span>
                  <span>Docs</span>
                  <span>Notes</span>
                </div>
                <button className="eval-float-pill">Launch Eval Studio</button>
              </div>

              <div className="eval-float-card eval-float-right">
                <p className="eval-float-title">EvalBot insights</p>
                <div className="eval-chat">
                  <div className="eval-chat-bubble">Which topics show low confidence?</div>
                  <div className="eval-chat-bubble">Suggest remediation resources.</div>
                  <div className="eval-chat-bubble is-accent">Share mastery report</div>
                </div>
              </div>

              <div className="eval-float-card eval-float-widget">
                <p className="eval-float-title">Integrity signals</p>
                <div className="eval-signal">
                  <span>Plagiarism</span>
                  <strong className="eval-signal-low">Low</strong>
                </div>
                <div className="eval-signal">
                  <span>Consistency</span>
                  <strong className="eval-signal-score">92%</strong>
                </div>
              </div>
            </div>
          </motion.div>
        </section>

        <section id="platform" className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <motion.div {...sectionReveal} className="eval-section-frame eval-section-pattern">
            <div className="eval-section-header">
              <div>
                <span className="eval-kicker">Platform</span>
                <h2 className="eval-section-title">
                  Everything you need to design, deliver, and analyze assessments.
                </h2>
                <p className="eval-section-subtitle">
                  Eval unifies content ingestion, adaptive generation, integrity checks, and mastery reporting
                  so teams can move from raw material to reliable outcomes in one place.
                </p>
              </div>
              <div className="eval-stat-row">
                <div className="eval-stat">
                  <p className="eval-stat-label">Content to quiz</p>
                  <p className="eval-stat-value">3x faster</p>
                </div>
                <div className="eval-stat">
                  <p className="eval-stat-label">Mastery insights</p>
                  <p className="eval-stat-value">Realtime</p>
                </div>
                <div className="eval-stat">
                  <p className="eval-stat-label">Integrity alerts</p>
                  <p className="eval-stat-value">Auto-scored</p>
                </div>
              </div>
            </div>

            <div className="eval-section-grid">
              <div className="eval-feature-card">
                <h3>Adaptive Eval Studio</h3>
                <p>
                  Transform slides, notes, or docs into aligned assessments with adaptive difficulty and
                  fast editing controls.
                </p>
                <ul className="eval-feature-list">
                  <li>
                    <span className="eval-bullet" />
                    Adaptive quizzes and practice
                  </li>
                  <li>
                    <span className="eval-bullet" />
                    Rubrics, feedback, and grading keys
                  </li>
                  <li>
                    <span className="eval-bullet" />
                    Multi-format export and distribution
                  </li>
                  <li>
                    <span className="eval-bullet" />
                    Learner-ready personalization
                  </li>
                </ul>
              </div>

              <div className="eval-surface-card">
                <div className="eval-surface-header">
                  <p className="eval-surface-title">Eval Studio Workspace</p>
                  <span className="eval-chip">Live</span>
                </div>
                <div className="eval-surface-grid">
                  <div className="eval-surface-tile">
                    <p className="eval-tile-label">Sources connected</p>
                    <p className="eval-tile-value">24</p>
                    <p className="eval-tile-meta">PDF • Slides • Notes</p>
                  </div>
                  <div className="eval-surface-tile">
                    <p className="eval-tile-label">Draft quizzes</p>
                    <p className="eval-tile-value">12</p>
                    <p className="eval-tile-meta">Awaiting review</p>
                  </div>
                  <div className="eval-surface-tile">
                    <p className="eval-tile-label">Mastery coverage</p>
                    <p className="eval-tile-value">86%</p>
                    <p className="eval-tile-meta">Across 5 cohorts</p>
                  </div>
                </div>
                <div className="eval-surface-cta">
                  <button className="eval-hero-secondary eval-button">Launch Eval Studio</button>
                  <span className="eval-surface-note">Unified for teachers, admins, and QA leads.</span>
                </div>
              </div>
            </div>
          </motion.div>
        </section>

        <section id="workflow" className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <motion.div {...sectionReveal} className="eval-section-frame">
            <div className="eval-section-header">
              <div>
                <span className="eval-kicker">Workflow</span>
                <h2 className="eval-section-title">From content to mastery in four guided steps.</h2>
                <p className="eval-section-subtitle">
                  Keep every stakeholder aligned with a clean, repeatable workflow that scales from a single
                  class to institution-wide programs.
                </p>
              </div>
            </div>
            <div className="eval-step-grid">
              {[
                {
                  step: "01",
                  title: "Connect sources",
                  description: "Pull in PDFs, slides, notes, or LMS content with consistent tagging.",
                },
                {
                  step: "02",
                  title: "Generate assessments",
                  description: "Create adaptive quizzes, practice, and rubrics aligned to outcomes.",
                },
                {
                  step: "03",
                  title: "Deliver + monitor",
                  description: "Publish to cohorts with pacing controls and integrity signals.",
                },
                {
                  step: "04",
                  title: "Act on insights",
                  description: "Surface mastery gaps, remediation prompts, and cohort reporting.",
                },
              ].map((item) => (
                <div key={item.step} className="eval-step-card">
                  <p className="eval-step-number">{item.step}</p>
                  <h3>{item.title}</h3>
                  <p>{item.description}</p>
                </div>
              ))}
            </div>
          </motion.div>
        </section>

        <section id="integrity" className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <motion.div {...sectionReveal} className="eval-section-frame eval-section-split">
            <div className="eval-split-text">
              <span className="eval-kicker">Integrity</span>
              <h2 className="eval-section-title">Trust the signal, not just the score.</h2>
              <p className="eval-section-subtitle">
                Eval blends behavioral insights, plagiarism checks, and consistency scoring so teams can
                intervene early and keep outcomes fair.
              </p>
              <div className="eval-integrity-list">
                <div className="eval-integrity-item">
                  <span className="eval-bullet" />
                  Live integrity dashboards for admins
                </div>
                <div className="eval-integrity-item">
                  <span className="eval-bullet" />
                  Consistency and anomaly scoring per learner
                </div>
                <div className="eval-integrity-item">
                  <span className="eval-bullet" />
                  AI-assisted remediation recommendations
                </div>
              </div>
              <button className="eval-hero-secondary eval-button" onClick={() => setSalesOpen(true)}>
                Talk to integrity specialists
              </button>
            </div>
            <div className="eval-integrity-card">
              <p className="eval-float-title">Integrity dashboard</p>
              <div className="eval-integrity-grid">
                <div>
                  <p className="eval-tile-label">Plagiarism</p>
                  <p className="eval-integrity-score low">Low</p>
                </div>
                <div>
                  <p className="eval-tile-label">Consistency</p>
                  <p className="eval-integrity-score">92%</p>
                </div>
                <div>
                  <p className="eval-tile-label">Review queue</p>
                  <p className="eval-integrity-score">14</p>
                </div>
              </div>
              <div className="eval-integrity-notes">
                <p>Suggested action</p>
                <strong>Schedule targeted remediation for Cohort B.</strong>
              </div>
            </div>
          </motion.div>
        </section>

        <section id="pricing" className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <motion.div {...sectionReveal} className="eval-section-frame">
            <div className="eval-section-header">
              <div>
                <span className="eval-kicker">Pricing</span>
                <h2 className="eval-section-title">Plans that scale with every learning team.</h2>
                <p className="eval-section-subtitle">
                  Start for free, upgrade for advanced evaluation tooling, or deploy institution-wide with
                  School.
                </p>
              </div>
            </div>
            <div className="eval-pricing-grid">
              <div className="eval-price-card">
                <h3>Free</h3>
                <p className="eval-price">$0</p>
                <p className="eval-price-note">For individual practice and exploration</p>
                <ul>
                  <li>Practice quizzes</li>
                  <li>Basic reports</li>
                  <li>Limited EvalBot access</li>
                </ul>
                <button className="eval-hero-secondary eval-button" onClick={() => navigate("/signup")}>
                  Start free
                </button>
              </div>

              <div className="eval-price-card is-highlight">
                <div className="eval-chip">Popular</div>
                <h3>Pro</h3>
                <p className="eval-price">$5 / month</p>
                <p className="eval-price-note">Advanced learning with full evaluation tools</p>
                <ul>
                  <li>Everything in Free</li>
                  <li>Full quiz studio</li>
                  <li>Advanced analytics</li>
                  <li>Priority support</li>
                </ul>
                <button className="eval-hero-primary eval-button" onClick={() => navigate("/signup")}>
                  Start Pro
                </button>
              </div>

              <div className="eval-price-card">
                <h3>School</h3>
                <p className="eval-price">Custom</p>
                <p className="eval-price-note">Institution dashboards and governance</p>
                <ul>
                  <li>Admin controls</li>
                  <li>Integrity toolkit</li>
                  <li>Dedicated onboarding</li>
                </ul>
                <button className="eval-hero-secondary eval-button" onClick={() => setSalesOpen(true)}>
                  Talk to sales
                </button>
              </div>
            </div>
          </motion.div>
        </section>

        <footer className="academy-footer">
          <div className="academy-footer-inner">
            <div className="academy-footer-brand">
              <p className="academy-footer-title">Eval AI</p>
              <p>Adaptive assessment and mastery insights for modern learning teams.</p>
              <div className="academy-footer-tags">
                <span>Adaptive quizzes</span>
                <span>Integrity checks</span>
                <span>Mastery insights</span>
              </div>
            </div>
            <div className="academy-footer-column">
              <p className="academy-footer-kicker">Explore</p>
              <button type="button" onClick={() => scrollToSection("platform")}>Platform</button>
              <button type="button" onClick={() => scrollToSection("workflow")}>Workflow</button>
              <button type="button" onClick={() => scrollToSection("integrity")}>Integrity</button>
              <button type="button" onClick={() => scrollToSection("pricing")}>Pricing</button>
            </div>
            <div className="academy-footer-column">
              <p className="academy-footer-kicker">Get started</p>
              <button type="button" onClick={() => navigate("/login")}>Sign in</button>
              <button type="button" onClick={() => navigate("/signup")}>Start free</button>
              <button type="button" onClick={() => setSalesOpen(true)}>Request a demo</button>
              <button type="button" onClick={() => scrollToSection("top")}>Back to top</button>
            </div>
          </div>
        </footer>
      </main>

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
