import { Link } from "react-router-dom";
import { ArrowUpRight, GraduationCap, BookOpen, Building2, ShieldCheck } from "lucide-react";
import { roles } from "../demo/data";
const icons = [GraduationCap, BookOpen, Building2, ShieldCheck];
export function LandingPage() {
  return <main className="demo-home">
    <div className="demo-intro">
      <img src="/logo.svg" alt="Eval" width="160" />
      <span className="demo-eyebrow">ASSESSMENT & LEARNING PLATFORM</span>
      <h1>One platform.<br /><span>Four perspectives.</span></h1>
      <p>Explore Eval, an assessment platform designed to connect practice, teaching, and learning insights. Choose a role to step inside the product.</p>
      <div className="demo-note">No account needed. Every person, school, and result in this demo is fictional.</div>
    </div>
    <section className="demo-role-grid" aria-label="Choose a demo role">
      {roles.map((role, index) => {
        const Icon = icons[index];
        return <Link className="demo-role-card" key={role.id} to={`/${role.id}/dashboard`}>
          <Icon size={28} /><ArrowUpRight className="demo-card-arrow" size={22} />
          <h2>{role.label}</h2><p>{role.description}</p><span>Explore experience →</span>
        </Link>;
      })}
    </section>
    <footer>Built with React, TypeScript, Vite, and a focus on the complete learning experience.</footer>
  </main>;
}
