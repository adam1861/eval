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

      <main id="top" className="relative pt-12 space-y-16 eval-shell">
        <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <motion.div {...sectionReveal} className="eval-hero-frame eval-hero-pattern">
            <div className="eval-hero-top">
              <button type="button" onClick={() => scrollToSection("top")} className="flex items-center">
                <img src="/full_logo.svg" alt="EFAIX" className="h-10 w-auto" />
              </button>

              <nav className="hidden md:flex eval-hero-nav">
                {[
                  { label: "Features", id: "platform" },
                  { label: "Workflow", id: "workflow" },
                  { label: "Integrity", id: "integrity" },
                  { label: "Pricing", id: "pricing" },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="eval-nav-button"
                    onClick={() => scrollToSection(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </nav>

              <div className="eval-hero-actions-right flex items-center gap-3">
                <button
                  className="eval-hero-cta eval-hero-cta-ghost"
                  onClick={() => navigate("/login")}
                >
                  Sign in
                </button>
                <button
                  className="eval-hero-cta eval-hero-cta-primary"
                  onClick={() => setSalesOpen(true)}
                >
                  Request a Demo
                  <ArrowRight size={16} />
                </button>
              </div>
            </div>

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
