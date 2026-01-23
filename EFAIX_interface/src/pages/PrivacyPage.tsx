import { useNavigate } from "react-router-dom";
import { Button } from "../components/Button";

export function PrivacyPage() {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen" style={{ background: "var(--surface-page-bg)" }}>
      <main className="min-h-screen flex items-center justify-center px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-3xl text-center">
          <p className="text-xs uppercase tracking-[0.2em] text-[#94A3B8] mb-4">Privacy</p>
          <h1 className="text-4xl sm:text-5xl font-bold text-[#0F172A] mb-6">
            EFAIX <span className="text-[#1865c1]">Privacy Policy</span>
          </h1>
          <p className="text-[#475569] leading-relaxed mb-6">
            EFAIX is an AI-powered assessment platform designed for universities
            and learning organizations. This policy explains what data we collect,
            why we collect it, and how we keep it secure.
          </p>
          <p className="text-[#475569] leading-relaxed mb-6">
            We collect information you provide, such as your name, email, role,
            and institution, plus content you choose to upload (course materials,
            quizzes, and responses). We also collect basic usage and device data
            to monitor performance, prevent abuse, and improve the product.
          </p>
          <p className="text-[#475569] leading-relaxed mb-6">
            We use this information to run EFAIX, generate assessments, provide
            analytics, and support educators and learners. We may share data with
            trusted service providers that host or operate parts of the platform
            (such as authentication or storage), but we do not sell personal data.
          </p>
          <p className="text-[#475569] leading-relaxed mb-6">
            We retain data only as long as needed for the services you use or for
            legal obligations. We apply access controls and security best
            practices to protect your information.
          </p>
          <p className="text-[#475569] leading-relaxed">
            You can request access, correction, or deletion of your data at any
            time. Contact us at{" "}
            <span className="text-[#1865c1] font-medium">EFAIX.model@gmail.com</span>.
          </p>
          <p className="text-sm text-[#64748B] mt-8">Last updated: 2026-01-01</p>
          <div className="mt-10 flex justify-center">
            <Button onClick={() => navigate("/")}>Back to home</Button>
          </div>
        </div>
      </main>
    </div>
  );
}
