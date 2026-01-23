import { useState, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "motion/react";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Check,
  Menu,
  Wand2,
  X,
  Users,
  Briefcase,
  Code,
  FlaskConical,
  Microscope,
  Languages,
  Linkedin,
  Github,
  ChevronDown,
} from "lucide-react";
import { Button } from "./Button";
import { Modal } from "./Modal";

function scrollToSection(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  el.scrollIntoView({ behavior: "smooth", block: "start" });
}

interface KnowledgeNode {
  x: number;
  y: number;
  baseX: number;
  baseY: number;
  radius: number;
  baseRadius: number;
  orbitRadius: number;
  orbitSpeed: number;
  orbitPhase: number;
  pulsePhase: number;
  pulseSpeed: number;
  layer: number; // 0 = core, 1 = middle, 2 = outer
  colorBlend: number; // 0 = primary, 1 = secondary
}

// Animation configuration constants
const ANIMATION_CONFIG = {
  nodeCount: 30,
  connectionDistance: 100,
  breathingSpeed: 0.0008,
  driftSpeed: 0.0003,
  orbitRadiusRange: { min: 5, max: 10 },
  orbitSpeedRange: { min: 0.0003, max: 0.0007 },
  pulseSpeedRange: { min: 0.001, max: 0.002 },
  // Layer configuration: [spread, radiusMin, radiusRange, colorBlendMin, colorBlendRange]
  layers: {
    core: { spread: 0.3, radiusMin: 4, radiusRange: 2, colorBlendMin: 0, colorBlendRange: 0.3 },
    middle: { spread: 0.6, radiusMin: 2.5, radiusRange: 1.5, colorBlendMin: 0.3, colorBlendRange: 0.4 },
    outer: { spread: 1.0, radiusMin: 1.5, radiusRange: 1, colorBlendMin: 0.5, colorBlendRange: 0.5 },
  },
  layerThresholds: { core: 8, middle: 20 }, // Nodes 0-7 are core, 8-19 are middle, 20+ are outer
  colors: {
    primaryBlue: { r: 65, g: 105, b: 225 }, // #4169E1
    secondaryPurple: { r: 24, g: 101, b: 193 }, // #1865c1
  },
};

function AnimatedNetwork({ className }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dotCount = 60;
    const connectionDistance = 160;
    const maxSpeed = 100;
    const targetFps = 45;
    let lastFrameTime = 0;
    let animationFrameId: number | null = null;
    let dots: Array<{ x: number; y: number; vx: number; vy: number; r: number }> = [];

    const updateSize = () => {
      if (!canvas.parentElement) return false;
      const parent = canvas.parentElement;
      const rect = parent.getBoundingClientRect();
      const w = Math.floor(rect.width);
      const h = Math.floor(rect.height);
      
      if (w > 0 && h > 0) {
        canvas.width = w;
        canvas.height = h;
        return true;
      }
      return false;
    };

    const initDots = () => {
      dots = [];
      for (let i = 0; i < dotCount; i++) {
        dots.push({
          x: Math.random() * canvas.width,
          y: Math.random() * canvas.height,
          vx: (Math.random() - 0.5) * maxSpeed * 2,
          vy: (Math.random() - 0.5) * maxSpeed * 2,
          r: 1.8 + Math.random() * 1.6,
        });
      }
    };

    const animate = (time: number) => {
      if (time - lastFrameTime < 1000 / targetFps) {
        animationFrameId = requestAnimationFrame(animate);
        return;
      }
      lastFrameTime = time;

      for (let i = 0; i < dots.length; i++) {
        const dot = dots[i];
        dot.x += dot.vx;
        dot.y += dot.vy;

        dot.x = Math.max(0, Math.min(canvas.width, dot.x));
        dot.y = Math.max(0, Math.min(canvas.height, dot.y));
      }

      ctx.lineWidth = 1;
      for (let i = 0; i < dots.length; i++) {
        const dot = dots[i];
        for (let j = i + 1; j < dots.length; j++) {
          const otherDot = dots[j];
          const dx = dot.x - otherDot.x;
          const dy = dot.y - otherDot.y;
          const distance = Math.sqrt(dx * dx + dy * dy);

          if (distance < connectionDistance) {
            const alpha = 0.28 * (1 - distance / connectionDistance);
            ctx.beginPath();
            ctx.moveTo(dot.x, dot.y);
            ctx.lineTo(otherDot.x, otherDot.y);
            ctx.strokeStyle = `rgba(24, 101, 193, ${alpha})`;
            ctx.stroke();
          }
        }
      }

      ctx.fillStyle = '#1865c1';
      for (let i = 0; i < dots.length; i++) {
        const dot = dots[i];
        ctx.beginPath();
        ctx.arc(dot.x, dot.y, dot.r, 0, Math.PI * 2);
        ctx.fill();
      }

      animationFrameId = requestAnimationFrame(animate);
    };

    const start = () => {
      if (updateSize() && canvas.width > 0 && canvas.height > 0) {
        initDots();
        animationFrameId = requestAnimationFrame(animate);
      } else {
        window.setTimeout(start, 50);
      }
    };

    const handleResize = () => {
      if (updateSize() && canvas.width > 0 && canvas.height > 0) {
        initDots();
      }
    };

    const timeoutId = window.setTimeout(start, 100);

    window.addEventListener('resize', handleResize);

    return () => {
      clearTimeout(timeoutId);
      window.removeEventListener('resize', handleResize);
      if (animationFrameId !== null) {
        cancelAnimationFrame(animationFrameId);
      }
    };
  }, []);

  return <canvas ref={canvasRef} className={className} style={{ width: '100%', height: '100%', display: 'block' }} />;
}

function SectionEdgeOrbs() {
  return (
    <>
      <div
        className="pointer-events-none absolute top-12 -left-12 h-24 w-24 rounded-full bg-[#1865c1] opacity-20 blur-2xl"
        style={{ animation: 'float 16s ease-in-out infinite, pulse 10s ease-in-out infinite', animationDelay: '1s' }}
      />
      <div
        className="pointer-events-none absolute bottom-12 -right-12 h-28 w-28 rounded-full bg-[#1865c1] opacity-20 blur-2xl"
        style={{ animation: 'float 18s ease-in-out infinite, pulse 12s ease-in-out infinite', animationDelay: '2.2s' }}
      />
    </>
  );
}

function LeaderCard({ leader, delay }: { leader: { name: string; role: string; description: string; image: string }; delay: number }) {
  const [imageError, setImageError] = useState(false);

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      whileHover={{ y: -6, scale: 1.01 }}
      viewport={{ once: true }}
      transition={{ delay, duration: 0.5 }}
      className="rounded-2xl p-8 relative overflow-hidden"
      style={{
        background: 'linear-gradient(180deg, rgba(24, 101, 193, 0.08) 0%, rgba(255, 255, 255, 0.92) 55%)',
        backdropFilter: 'blur(20px)',
        WebkitBackdropFilter: 'blur(20px)',
        border: '1px solid rgba(24, 101, 193, 0.16)',
        boxShadow: '0 12px 40px rgba(24, 101, 193, 0.12)',
      }}
    >
      <div className="flex flex-col sm:flex-row items-start gap-6">
        <div 
          className="w-24 h-24 sm:w-28 sm:h-28 rounded-2xl overflow-hidden flex-shrink-0 flex items-center justify-center border-2"
          style={{ 
            background: 'rgba(24, 101, 193, 0.08)',
            borderColor: 'rgba(24, 101, 193, 0.2)',
          }}
        >
          {!imageError ? (
            <img 
              src={leader.image} 
              alt={leader.name}
              className="w-full h-full object-cover"
              onError={() => setImageError(true)}
              style={{ display: 'block' }}
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center" style={{ background: 'rgba(24, 101, 193, 0.12)' }}>
              <Users size={40} className="text-[#1865c1]" />
            </div>
          )}
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="mb-2 text-xl font-bold">{leader.name}</h3>
          <p className="text-sm text-[#1865c1] font-semibold mb-4">{leader.role}</p>
          <p className="text-[#64748B] leading-relaxed">{leader.description}</p>
        </div>
      </div>
    </motion.div>
  );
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

  const openSalesModal = () => {
    setSalesOpen(true);
  };

  const closeSalesModal = () => {
    setSalesOpen(false);
  };

  const openProModal = () => {
    setProOpen(true);
  };

  const closeProModal = () => {
    setProOpen(false);
  };

  const navItems = [
    { label: "What is EFAIX", id: "what-is-EFAIX" },
    { label: "Modules", id: "modules" },
    { label: "Use Cases", id: "use-cases" },
    { label: "Pricing", id: "pricing" },
    { label: "Contact", id: "contact" },
  ];

  const onNavClick = (id: string) => {
    setMobileMenuOpen(false);
    scrollToSection(id);
  };

  const sectionReveal = {
    initial: { opacity: 0, y: 30 },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once: true, margin: "-100px" },
    transition: { type: "tween", duration: 0.6, ease: [0.2, 0.8, 0.2, 1] as const },
  };

  return (
    <div className="relative overflow-x-hidden min-h-screen" style={{ background: 'var(--surface-page-bg)' }}>
      {/* Background gradients */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute top-0 -left-40 h-[600px] w-[600px] rounded-full bg-[#1865c1] opacity-5 blur-3xl" />
        <div className="absolute bottom-0 -right-40 h-[600px] w-[600px] rounded-full bg-[#1865c1] opacity-5 blur-3xl" />
      </div>

      {/* Fixed Header */}
      <header className="fixed top-0 left-0 right-0 z-50">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-4">
          <div
            className="rounded-2xl px-4 sm:px-6 py-3.5 flex items-center justify-between"
            style={{
              background: 'linear-gradient(135deg, rgba(24, 101, 193, 0.18) 0%, rgba(255, 255, 255, 0.92) 65%)',
              backdropFilter: 'blur(20px)',
              WebkitBackdropFilter: 'blur(20px)',
              border: '1px solid rgba(24, 101, 193, 0.24)',
              boxShadow: '0 10px 32px rgba(24, 101, 193, 0.16)',
            }}
          >
            <button
              type="button"
              className="flex items-center"
              onClick={() => scrollToSection("top")}
              aria-label="Go to top"
            >
              <img src="/logo.svg" alt="EFAIX logo" className="h-8 w-auto" />
            </button>

            <nav className="hidden md:flex items-center gap-1">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="px-3 py-2 rounded-xl text-sm text-[#1452a0] hover:bg-[#E7F0FF] hover:text-[#0f3f8f] transition-colors"
                  onClick={() => onNavClick(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </nav>

            <div className="flex items-center gap-2 sm:gap-3">
              <Button variant="tertiary" className="hidden sm:inline-flex" onClick={() => navigate("/login")}>
                Log In
              </Button>
              <Button icon={ArrowRight} iconPosition="right" onClick={() => navigate("/signup")}>
                Start free
              </Button>
              <button
                type="button"
                className="md:hidden inline-flex items-center justify-center h-11 w-11 rounded-xl hover:bg-[#E7F0FF] transition-colors"
                aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
                onClick={() => setMobileMenuOpen((open) => !open)}
              >
                {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
              </button>
            </div>
          </div>

          {mobileMenuOpen && (
            <div
              className="md:hidden mt-3 rounded-2xl p-3"
              style={{
                background: 'rgba(255, 255, 255, 0.92)',
                backdropFilter: 'blur(20px)',
                WebkitBackdropFilter: 'blur(20px)',
                border: '1px solid rgba(24, 101, 193, 0.22)',
                boxShadow: '0 8px 28px rgba(24, 101, 193, 0.12)',
              }}
            >
              <div className="flex flex-col gap-1">
                {navItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="w-full text-left px-3 py-2 rounded-xl text-sm text-[#0F172A] hover:bg-[#E7F0FF] transition-colors"
                    onClick={() => onNavClick(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
                <div className="pt-2 grid grid-cols-2 gap-2">
                  <Button variant="secondary" onClick={() => navigate("/login")}>
                    Log In
                  </Button>
                  <Button onClick={() => navigate("/signup")}>Start free</Button>
                </div>
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main id="top" className="relative" style={{ paddingTop: 'calc(var(--header-height) + 32px)' }}>
        {/* 1. Hero Section */}
        <section className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-20 sm:py-32 lg:py-40">
          <div className="grid lg:grid-cols-2 gap-12 lg:gap-20 items-center" style={{ minHeight: '600px' }}>
            {/* Left Content */}
            <motion.div
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, ease: [0.2, 0.8, 0.2, 1] }}
            >
              <h1 className="text-4xl sm:text-5xl lg:text-6xl font-semibold tracking-tight mb-6 leading-[1.05] text-[#0F172A]">
                <span className="block">From course materials</span>
                <span className="block">
                  to <span className="text-[#2f7ad8]">meaningful quizzes</span>
                </span>
                <span className="block text-2xl sm:text-3xl lg:text-4xl font-normal text-[#64748B] mt-3">
                  in minutes.
                </span>
              </h1>

              <p className="text-lg sm:text-xl text-[#64748B] leading-relaxed mb-14 max-w-2xl">
                EFAIX is an AI-powered educational platform, built for universities, that helps educators transform PDFs, slides, and documents into intelligent assessments, personalized practice, and deep learning insights.
              </p>

              <button
                onClick={() => onNavClick("modules")}
                className="mt-8 px-8 py-4 rounded-xl font-semibold text-lg text-white bg-[#1865c1] transition-all hover:opacity-90 flex items-center gap-2"
              >
                Our Services
                <ArrowRight size={20} />
              </button>
            </motion.div>

            {/* Right: Animated Network Graphic */}
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.2, duration: 0.6, ease: [0.2, 0.8, 0.2, 1] }}
              className="relative hidden lg:block w-full"
              style={{ height: '500px' }}
            >
              <div className="absolute inset-0 rounded-2xl overflow-hidden" style={{ background: 'transparent' }}>
                <div
                  className="absolute inset-0"
                  style={{ animation: 'float 30s ease-in-out infinite', willChange: 'transform' }}
                >
                  <AnimatedNetwork className="w-full h-full" />
                </div>
              </div>
            </motion.div>
          </div>
        </section>

        {/* 2. What is EFAIX? */}
        <section id="what-is-EFAIX" className="relative py-20 sm:py-24 lg:py-32" style={{ background: 'var(--surface-section-alt)' }}>
          <div className="absolute top-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-[#1E293B]/8 to-transparent" />
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            <SectionEdgeOrbs />
            <div
              className="absolute -top-24 right-8 h-64 w-64 rounded-full bg-gradient-to-br from-[#1865c1]/15 to-transparent blur-3xl"
              style={{ animation: 'float 20s ease-in-out infinite, pulse 9s ease-in-out infinite' }}
            />
            <div
              className="absolute -bottom-28 left-6 h-72 w-72 rounded-full bg-[#1865c1] opacity-8 blur-3xl"
              style={{ animation: 'float 26s ease-in-out infinite, pulse 11s ease-in-out infinite' }}
            />
            <div
              className="absolute -left-1/3 top-1/3 h-28 w-[140%] rotate-[-6deg] bg-[#1865c1] opacity-15"
              style={{ backgroundSize: '200% 100%', animation: 'shimmer 18s linear infinite' }}
            />
          </div>
          
          <motion.div {...sectionReveal} className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
            <div className="text-center mb-12">
              <h2 className="mb-6">
                What is <span className="text-[#1865c1]">EFAIX</span>?
              </h2>
              <div className="max-w-3xl mx-auto space-y-6 text-lg text-[#64748B] leading-relaxed">
                <p>
                  EFAIX is an AI-powered educational platform designed to transform how educators create assessments and how students learn. We bridge the gap between course materials and meaningful learning outcomes.
                </p>
                <p>
                  Traditional assessment creation is time-consuming and often fails to measure deep understanding. EFAIX uses advanced AI to analyze course content, generate pedagogically-aligned quizzes, and provide real-time insights into student mastery at the concept level.
                </p>
                <p>
                  Built specifically for universities and modern classrooms, EFAIX ensures educators remain in control while leveraging AI to scale assessment creation, personalize student practice, and unlock insights that traditional methods cannot provide.
                </p>
              </div>
            </div>
          </motion.div>
        </section>

        {/* 3. Platform Modules */}
        <section id="modules" className="relative py-20 sm:py-24 lg:py-32">
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            <SectionEdgeOrbs />
            <div
              className="absolute -top-24 left-10 h-64 w-64 rounded-full bg-[#1865c1] opacity-8 blur-3xl"
              style={{ animation: 'float 18s ease-in-out infinite, pulse 8s ease-in-out infinite' }}
            />
            <div
              className="absolute -bottom-28 right-12 h-72 w-72 rounded-full bg-[#1865c1] opacity-7 blur-3xl"
              style={{ animation: 'float 24s ease-in-out infinite, pulse 10s ease-in-out infinite' }}
            />
            <div
              className="absolute -left-1/3 top-1/2 h-28 w-[140%] rotate-[6deg] bg-[#1865c1] opacity-14"
              style={{ backgroundSize: '200% 100%', animation: 'shimmer 20s linear infinite' }}
            />
          </div>
          <motion.div {...sectionReveal} className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="text-center mb-16">
              <h2 className="mb-4">
                Platform <span className="text-[#1865c1]">Modules</span>
              </h2>
              <p className="text-lg text-[#64748B] leading-relaxed max-w-2xl mx-auto">
                EFAIX is built on three core pillars that work together to transform assessment and learning.
              </p>
            </div>

            <div className="grid md:grid-cols-3 gap-8">
              {[
                {
                  icon: Wand2,
                  title: "Quiz Studio",
                  description: "AI-powered quiz generation from course materials. Upload PDFs, slides, or documents, and EFAIX creates pedagogically-aligned questions aligned with Bloom's taxonomy.",
                },
                {
                  icon: BookOpen,
                  title: "Student Practice",
                  description: "Personalized practice sessions that adapt to each student's learning needs. Practice from real course content with instant explanations and weakness-driven recommendations.",
                },
                {
                  icon: BarChart3,
                  title: "Mastery Analytics",
                  description: "Concept-level tracking and analytics that go beyond grades. Identify gaps, misconceptions, and progress over time with exportable reports for institutions.",
                },
              ].map((module, idx) => (
                <motion.div
                  key={idx}
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  whileHover={{ y: -8, scale: 1.02 }}
                  viewport={{ once: true }}
                  transition={{ delay: idx * 0.1, duration: 0.5 }}
                  className="rounded-2xl p-8 relative overflow-hidden"
                  style={{
                    background: 'linear-gradient(180deg, rgba(24, 101, 193, 0.08) 0%, rgba(255, 255, 255, 0.92) 55%)',
                    backdropFilter: 'blur(20px)',
                    WebkitBackdropFilter: 'blur(20px)',
                    border: '1px solid rgba(24, 101, 193, 0.18)',
                    boxShadow: '0 12px 36px rgba(24, 101, 193, 0.08)',
                  }}
                >
                  <div
                    className="w-12 h-12 rounded-xl flex items-center justify-center mb-6"
                    style={{
                      background: 'rgba(24, 101, 193, 0.12)',
                      animation: 'float 8s ease-in-out infinite',
                      animationDelay: `${idx * 0.6}s`,
                    }}
                  >
                    <module.icon size={24} className="text-[#1865c1]" />
                  </div>
                  <h3 className="mb-4">{module.title}</h3>
                  <p className="text-[#64748B] leading-relaxed">{module.description}</p>
                </motion.div>
              ))}
            </div>
          </motion.div>
        </section>

        {/* 4. Vision / Team Section */}
        <section className="relative py-20 sm:py-24 lg:py-32">
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            <SectionEdgeOrbs />
            <div
              className="absolute -top-28 left-6 h-72 w-72 rounded-full bg-[#1865c1] opacity-8 blur-3xl"
              style={{ animation: 'float 19s ease-in-out infinite, pulse 9s ease-in-out infinite' }}
            />
            <div
              className="absolute -bottom-28 right-10 h-72 w-72 rounded-full bg-[#1865c1] opacity-7 blur-3xl"
              style={{ animation: 'float 25s ease-in-out infinite, pulse 11s ease-in-out infinite' }}
            />
            <div
              className="absolute -left-1/3 top-1/2 h-24 w-[140%] rotate-[-8deg] bg-[#1865c1] opacity-13"
              style={{ backgroundSize: '200% 100%', animation: 'shimmer 19s linear infinite' }}
            />
          </div>
          <motion.div {...sectionReveal} className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-4xl mx-auto">
              <div className="text-center mb-16">
                <h2 className="mb-6">
                  <span className="text-[#1865c1]">Vision</span>
                </h2>
                <div className="space-y-6 text-lg text-[#64748B] leading-relaxed">
                  <p>
                    Traditional assessment creation is a bottleneck. Writing quality questions takes hours. Repetitive quizzes don't measure understanding. Educators have no visibility into student weaknesses at the concept level.
                  </p>
                  <p>
                    EFAIX exists to change this. We believe that assessment should be insightful, not just evaluative. Learning should be personalized, not one-size-fits-all. And educators should have tools that amplify their expertise, not replace it.
                  </p>
                  <p>
                    Our vision is to align AI innovation with pedagogical seriousness — creating a platform where educators stay in control while leveraging AI to scale assessment creation and unlock deep learning insights.
                  </p>
                </div>
              </div>

              <div className="grid md:grid-cols-2 gap-8 mt-16">
                {[
                  {
                    name: "Adam Lachkar",
                    role: "CEO & Co-Founder",
                    description: "Leading EFAIX's vision to transform assessment and learning through AI-powered education technology.",
                    image: "/adam.png",
                  },
                  {
                    name: "Ayoub En-nadif",
                    role: "Vice-CEO & Co-Founder",
                    description: "Driving EFAIX's product development and institutional partnerships in higher education.",
                    image: "/ayoub.jpg",
                  },
                ].map((leader, idx) => (
                  <LeaderCard key={idx} leader={leader} delay={idx * 0.1} />
                ))}
              </div>
            </div>
          </motion.div>
        </section>

        {/* 5. Use Cases */}
        <section id="use-cases" className="relative py-20 sm:py-24 lg:py-32" style={{ background: 'var(--surface-section-alt)' }}>
          <div className="absolute top-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-[#1E293B]/8 to-transparent" />
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            <SectionEdgeOrbs />
            <div
              className="absolute -top-24 right-8 h-64 w-64 rounded-full bg-gradient-to-br from-[#1865c1]/15 to-transparent blur-3xl"
              style={{ animation: 'float 20s ease-in-out infinite, pulse 8s ease-in-out infinite' }}
            />
            <div
              className="absolute -bottom-28 left-8 h-72 w-72 rounded-full bg-[#1865c1] opacity-8 blur-3xl"
              style={{ animation: 'float 26s ease-in-out infinite, pulse 10s ease-in-out infinite' }}
            />
            <div
              className="absolute -left-1/3 top-1/3 h-28 w-[140%] rotate-[5deg] bg-[#1865c1] opacity-15"
              style={{ backgroundSize: '200% 100%', animation: 'shimmer 18s linear infinite' }}
            />
          </div>
          
          <motion.div {...sectionReveal} className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="text-center mb-16">
              <h2 className="mb-4">
                Use <span className="text-[#1865c1]">Cases</span>
              </h2>
              <p className="text-lg text-[#64748B] leading-relaxed max-w-2xl mx-auto">
                EFAIX adapts to different academic disciplines and learning contexts.
              </p>
            </div>

            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
              {[
                { icon: Code, title: "Engineering & STEM", description: "Generate technical quizzes from course materials, track concept mastery, and identify knowledge gaps in programming and engineering courses." },
                { icon: Briefcase, title: "Business & Economics", description: "Create case-study based assessments, track analytical thinking, and provide personalized practice for business students." },
                { icon: Microscope, title: "Medicine", description: "Transform medical course materials into clinical scenario quizzes, track diagnostic reasoning, and support medical education." },
                { icon: BookOpen, title: "Humanities", description: "Generate analytical questions from texts, track critical thinking development, and support writing-intensive courses." },
                { icon: Languages, title: "Languages", description: "Create language learning assessments from course materials, track proficiency levels, and provide adaptive practice." },
                { icon: FlaskConical, title: "Natural Sciences", description: "Generate lab-based assessments, track scientific reasoning, and support hands-on learning with concept-level analytics." },
              ].map((useCase, idx) => (
                <motion.div
                  key={idx}
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  whileHover={{ y: -6, scale: 1.02 }}
                  viewport={{ once: true }}
                  transition={{ delay: Math.floor(idx / 3) * 0.1 + (idx % 3) * 0.05, duration: 0.5 }}
                  className="rounded-2xl p-6 relative overflow-hidden"
                  style={{
                    background: 'linear-gradient(180deg, rgba(24, 101, 193, 0.08) 0%, rgba(255, 255, 255, 0.92) 60%)',
                    backdropFilter: 'blur(20px)',
                    WebkitBackdropFilter: 'blur(20px)',
                    border: '1px solid rgba(24, 101, 193, 0.18)',
                    boxShadow: '0 12px 32px rgba(24, 101, 193, 0.08)',
                  }}
                >
                  <div
                    className="w-10 h-10 rounded-lg flex items-center justify-center mb-4"
                    style={{
                      background: 'rgba(24, 101, 193, 0.12)',
                      animation: 'float 9s ease-in-out infinite',
                      animationDelay: `${idx * 0.45}s`,
                    }}
                  >
                    <useCase.icon size={20} className="text-[#1865c1]" />
                  </div>
                  <h4 className="mb-3">{useCase.title}</h4>
                  <p className="text-sm text-[#64748B] leading-relaxed">{useCase.description}</p>
                </motion.div>
              ))}
            </div>
          </motion.div>
        </section>

        {/* 6. Case Studies / Example Workflows */}
        <section className="relative py-20 sm:py-24 lg:py-32">
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            <SectionEdgeOrbs />
            <div
              className="absolute -top-24 left-10 h-64 w-64 rounded-full bg-[#1865c1] opacity-8 blur-3xl"
              style={{ animation: 'float 19s ease-in-out infinite, pulse 9s ease-in-out infinite' }}
            />
            <div
              className="absolute -bottom-28 right-8 h-72 w-72 rounded-full bg-gradient-to-tr from-[#2f7ad8]/10 to-transparent blur-3xl"
              style={{ animation: 'float 25s ease-in-out infinite, pulse 11s ease-in-out infinite' }}
            />
            <div
              className="absolute -left-1/3 top-1/2 h-28 w-[140%] rotate-[-5deg] bg-[#1865c1] opacity-14"
              style={{ backgroundSize: '200% 100%', animation: 'shimmer 19s linear infinite' }}
            />
          </div>
          <motion.div {...sectionReveal} className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="text-center mb-16">
              <h2 className="mb-4">
                Example <span className="text-[#1865c1]">Workflows</span>
              </h2>
              <p className="text-lg text-[#64748B] leading-relaxed max-w-2xl mx-auto">
                See how EFAIX transforms assessment creation and learning analytics.
              </p>
            </div>

            <div className="grid md:grid-cols-3 gap-8">
              {[
                {
                  title: "From PDF to Quiz in Minutes",
                  steps: ["Upload course materials", "AI analyzes content", "Generate quiz questions", "Review and publish"],
                },
                {
                  title: "Identify Misconceptions by Concept",
                  steps: ["Students complete assessments", "EFAIX tracks concept mastery", "Identify knowledge gaps", "Generate personalized recommendations"],
                },
                {
                  title: "Personalized Remediation Paths",
                  steps: ["Analytics identify weaknesses", "Generate targeted practice", "Track improvement over time", "Export reports for educators"],
                },
              ].map((workflow, idx) => (
                <motion.div
                  key={idx}
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  whileHover={{ y: -8, scale: 1.02 }}
                  viewport={{ once: true }}
                  transition={{ delay: idx * 0.1, duration: 0.5 }}
                  className="rounded-2xl p-8 relative overflow-hidden"
                  style={{
                    background: 'linear-gradient(180deg, rgba(24, 101, 193, 0.08) 0%, rgba(255, 255, 255, 0.92) 60%)',
                    backdropFilter: 'blur(20px)',
                    WebkitBackdropFilter: 'blur(20px)',
                    border: '1px solid rgba(24, 101, 193, 0.18)',
                    boxShadow: '0 12px 36px rgba(24, 101, 193, 0.08)',
                  }}
                >
                  <h3 className="mb-6">{workflow.title}</h3>
                  <ol className="space-y-4">
                    {workflow.steps.map((step, stepIdx) => (
                      <li key={stepIdx} className="flex items-start gap-3">
                        <div
                          className="w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 text-sm font-semibold"
                          style={{
                            background: 'rgba(24, 101, 193, 0.14)',
                            color: '#1865c1',
                            animation: 'pulse 6s ease-in-out infinite',
                            animationDelay: `${stepIdx * 0.5}s`,
                          }}
                        >
                          {stepIdx + 1}
                        </div>
                        <span className="text-[#64748B] leading-relaxed pt-0.5">{step}</span>
                      </li>
                    ))}
                  </ol>
                </motion.div>
              ))}
            </div>
          </motion.div>
        </section>

        {/* 7. Pricing */}
        <section id="pricing" className="relative py-20 sm:py-24 lg:py-32" style={{ background: 'var(--surface-section-alt)' }}>
          <div className="absolute top-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-[#1E293B]/8 to-transparent" />
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            <SectionEdgeOrbs />
            <div
              className="absolute -top-24 left-8 h-64 w-64 rounded-full bg-gradient-to-br from-[#1865c1]/15 to-transparent blur-3xl"
              style={{ animation: 'float 20s ease-in-out infinite, pulse 8s ease-in-out infinite' }}
            />
            <div
              className="absolute -bottom-28 right-10 h-72 w-72 rounded-full bg-[#1865c1] opacity-8 blur-3xl"
              style={{ animation: 'float 26s ease-in-out infinite, pulse 10s ease-in-out infinite' }}
            />
            <div
              className="absolute -left-1/3 top-1/3 h-28 w-[140%] rotate-[7deg] bg-[#1865c1] opacity-15"
              style={{ backgroundSize: '200% 100%', animation: 'shimmer 18s linear infinite' }}
            />
          </div>
          
          <motion.div {...sectionReveal} className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="text-center mb-16">
              <h2 className="mb-4">
                <span className="text-[#1865c1]">Pricing</span>
              </h2>
              <p className="text-lg text-[#64748B] leading-relaxed max-w-2xl mx-auto">
                Four plans for learners and schools, from individual practice to full LMS + evaluation workflows.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6 lg:gap-8 items-stretch">
              {[
                {
                  name: "Free",
                  price: "$0",
                  description: "For individual practice and exploration",
                  features: [
                    "Practice quizzes",
                    "Basic reports",
                    "Limited quiz generation",
                    "Limited support access",
                    "Limited EFAIXBot access",
                  ],
                  cta: "Start free",
                  variant: "primary" as const,
                  onClick: () => navigate("/signup"),
                },
                {
                  name: "Pro",
                  price: "$5 / month",
                  description: "Advanced learning with full evaluation tools",
                  features: [
                    "Everything in Free",
                    "Full quiz studio",
                    "Advanced analytics",
                    "Full EFAIXBot access",
                    "Priority support",
                  ],
                  cta: "Start Pro",
                  variant: "primary" as const,
                  onClick: openProModal,
                },
                {
                  name: "School Basic",
                  price: "Custom",
                  description: "Evaluation system for schools and universities",
                  features: [
                    "Everything in Pro",
                    "School admin console",
                    "Assigned tests & reports",
                    "Teacher & student dashboards",
                    "Dedicated onboarding",
                  ],
                  cta: "Talk to sales",
                  variant: "secondary" as const,
                  onClick: openSalesModal,
                },
                {
                  name: "School Advanced",
                  price: "Custom",
                  description: "Evaluation + full LMS experience",
                  features: [
                    "Everything in School Basic",
                    "Courses, assignments & gradebook",
                    "Academic calendar for classes",
                    "Messaging & notifications",
                    "LMS analytics & reports",
                  ],
                  cta: "Book a demo",
                  variant: "primary" as const,
                  popular: true,
                  onClick: openSalesModal,
                },
              ].map((plan, idx) => (
                <motion.div
                  key={idx}
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  whileHover={{ y: -8, scale: 1.02 }}
                  viewport={{ once: true }}
                  transition={{ delay: idx * 0.1, duration: 0.5 }}
                  className={`rounded-2xl p-8 flex flex-col relative ${plan.popular ? 'lg:-mt-2 lg:mb-2' : ''}`}
                  style={{
                    background: plan.popular ? 'linear-gradient(180deg, rgba(24, 101, 193, 0.12) 0%, rgba(255, 255, 255, 0.95) 55%)' : 'linear-gradient(180deg, rgba(24, 101, 193, 0.08) 0%, rgba(255, 255, 255, 0.92) 55%)',
                    backdropFilter: 'blur(20px)',
                    WebkitBackdropFilter: 'blur(20px)',
                    border: plan.popular ? '2px solid rgba(24, 101, 193, 0.28)' : '1px solid rgba(24, 101, 193, 0.18)',
                    boxShadow: plan.popular ? '0 16px 48px rgba(24, 101, 193, 0.18)' : '0 12px 32px rgba(24, 101, 193, 0.08)',
                  }}
                >
                  <div className="mb-6">
                    <p className="text-sm text-[#94A3B8] uppercase tracking-wide font-medium mb-4">{plan.name}</p>
                    <p className="text-4xl font-bold mb-3" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>
                      {plan.price}
                    </p>
                    <p className="text-sm text-[#64748B] leading-relaxed">{plan.description}</p>
                  </div>
                  <ul className="space-y-3.5 text-sm text-[#475569] mb-8 flex-grow">
                    {plan.features.map((feature, featureIdx) => (
                      <li key={featureIdx} className="flex items-start gap-2.5">
                        <Check size={16} className="text-[#1865c1] mt-0.5 flex-shrink-0" />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                  <Button variant={plan.variant} className="w-full" onClick={plan.onClick}>
                    {plan.cta}
                  </Button>
                </motion.div>
              ))}
            </div>
          </motion.div>
        </section>

        {/* 8. Contact Section */}
        <section id="contact" className="relative py-0">
          {/* Contact form */}
          <div className="relative overflow-hidden" style={{ background: 'var(--surface-page-bg)', paddingTop: '60px', paddingBottom: '80px' }}>
            <SectionEdgeOrbs />
            <div
              className="pointer-events-none absolute -top-24 left-0 h-72 w-72 rounded-full bg-[#1865c1] opacity-8 blur-3xl"
              style={{ animation: 'float 22s ease-in-out infinite, pulse 10s ease-in-out infinite' }}
            />
            <div
              className="pointer-events-none absolute -left-1/3 top-16 h-24 w-[140%] rotate-[-6deg] bg-[#1865c1] opacity-13"
              style={{ backgroundSize: '200% 100%', animation: 'shimmer 18s linear infinite' }}
            />
            <motion.div {...sectionReveal} className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
              <div className="relative border-2 border-black/80 px-6 sm:px-10 lg:px-14 py-12">
                <div
                  className="pointer-events-none absolute -top-32 right-12 h-64 w-64 rounded-full bg-[#1865c1]/10 blur-3xl"
                  style={{ animation: 'float 20s ease-in-out infinite, pulse 9s ease-in-out infinite' }}
                />
                {/* Header */}
                <div className="text-center mb-10">
                  <h2 className="text-3xl font-bold mb-4">
                    <span className="text-[#1865c1]">Contact us!</span>
                  </h2>
                  <div className="flex justify-center">
                    <ChevronDown size={24} className="text-[#1865c1]" />
                  </div>
                </div>

                {/* Contact Form */}
                <div className="w-full">
                  <iframe
                    data-tally-src="https://tally.so/embed/kdG1qJ?alignLeft=1&hideTitle=1&transparentBackground=1&dynamicHeight=1"
                    src="https://tally.so/embed/kdG1qJ?alignLeft=1&hideTitle=1&transparentBackground=1&dynamicHeight=1"
                    loading="lazy"
                    width="100%"
                    height="552"
                    title="Contact us"
                    className="w-full"
                    style={{ border: 0 }}
                  />
                </div>
              </div>
            </motion.div>
          </div>
        </section>

        {/* 9. Footer */}
        <footer className="relative" style={{ background: '#000000', color: '#FFFFFF' }}>
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-20 sm:py-24 lg:py-32">
            <div className="grid md:grid-cols-4 gap-16 lg:gap-20 mb-16">
              {/* Logo */}
              <div className="md:col-span-1">
                <div className="flex items-center mb-10">
                  <img src="/logo.svg" alt="EFAIX logo" className="h-8 w-auto" />
                </div>
                <p className="text-sm text-white/70 leading-relaxed">
                  AI-powered assessment workflows with governance, integrity, and analytics for modern education.
                </p>
              </div>

              {/* Product */}
              <div>
                <p className="text-sm text-white uppercase tracking-wide font-semibold mb-6">Product</p>
                <div className="space-y-4 text-base">
                  <button onClick={() => onNavClick("modules")} className="block text-left text-white hover:text-white/80 transition-colors">
                    Modules
                  </button>
                  <button onClick={() => onNavClick("use-cases")} className="block text-left text-white hover:text-white/80 transition-colors">
                    Use Cases
                  </button>
                  <button onClick={() => onNavClick("pricing")} className="block text-left text-white hover:text-white/80 transition-colors">
                    Pricing
                  </button>
                </div>
              </div>

              {/* Company */}
              <div>
                <p className="text-sm text-white uppercase tracking-wide font-semibold mb-6">Company</p>
                <div className="space-y-4 text-base">
                  <button onClick={() => scrollToSection("top")} className="block text-left text-white hover:text-white/80 transition-colors">
                    Home
                  </button>
                  <button onClick={() => onNavClick("what-is-EFAIX")} className="block text-left text-white hover:text-white/80 transition-colors">
                    About
                  </button>
                  <button onClick={() => onNavClick("contact")} className="block text-left text-white hover:text-white/80 transition-colors">
                    Contact
                  </button>
                  <button
                    onClick={() => navigate("/privacy")}
                    className="block text-left text-white hover:text-white/80 transition-colors"
                  >
                    Privacy
                  </button>
                  <button
                    onClick={() => navigate("/terms")}
                    className="block text-left text-white hover:text-white/80 transition-colors"
                  >
                    Terms & Conditions
                  </button>
                </div>
              </div>

              {/* Resources */}
              <div>
                <p className="text-sm text-white uppercase tracking-wide font-semibold mb-6">Resources</p>
                <div className="space-y-4 text-base mb-8">
                  <button
                    onClick={() => navigate("/docs")}
                    className="block text-left text-white hover:text-white/80 transition-colors"
                  >
                    Documentation
                  </button>
                </div>
                <div className="flex items-center gap-4">
                  <a
                    href="https://www.linkedin.com/company/EFAIX-model/"
                    className="w-12 h-12 rounded-full flex items-center justify-center transition-all hover:scale-110"
                    style={{ background: '#1865c1' }}
                    aria-label="LinkedIn"
                  >
                    <Linkedin size={20} className="text-white" />
                  </a>
                  <a
                    href="#"
                    className="w-12 h-12 rounded-full flex items-center justify-center transition-all hover:scale-110"
                    style={{ background: '#1865c1' }}
                    aria-label="GitHub"
                  >
                    <Github size={20} className="text-white" />
                  </a>
                </div>
              </div>
            </div>

            {/* Bottom */}
            <div className="pt-8 flex flex-col sm:flex-row items-center justify-end gap-4">
              <p className="text-sm text-white/60">© {new Date().getFullYear()}. All rights reserved.</p>
            </div>
          </div>
        </footer>
      </main>

      <Modal
        isOpen={proOpen}
        onClose={closeProModal}
        title="Start Pro"
        description="Payment integration is coming soon. Create your Pro account now."
        size="sm"
      >
        <div className="min-h-[220px] flex items-center justify-center">
          <Button
            variant="primary"
            onClick={() => {
              closeProModal();
              navigate("/signup-pro");
            }}
          >
            Start Pro
          </Button>
        </div>
      </Modal>

      <Modal
        isOpen={salesOpen}
        onClose={closeSalesModal}
        title="Contact us about school plans"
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
