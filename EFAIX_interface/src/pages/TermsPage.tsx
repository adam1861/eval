import { useNavigate } from "react-router-dom";
import { Button } from "../components/Button";

export function TermsPage() {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen" style={{ background: "var(--surface-page-bg)" }}>
      <main className="min-h-screen flex items-center justify-center px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-3xl text-center">
          <p className="text-xs uppercase tracking-[0.2em] text-[#94A3B8] mb-4">Terms</p>
          <h1 className="text-4xl sm:text-5xl font-bold text-[#0F172A] mb-6">
            EFAIX <span className="text-[#1865c1]">Terms & Conditions</span>
          </h1>
          <p className="text-[#475569] leading-relaxed mb-6">
            These terms govern your access to and use of EFAIX. By using the
            platform, you agree to comply with these terms and applicable laws.
          </p>
          <p className="text-[#475569] leading-relaxed mb-6">
            You are responsible for your account and all activity under it. Keep
            credentials secure and ensure users in your organization follow the
            approved roles and permissions.
          </p>
          <p className="text-[#475569] leading-relaxed mb-6">
            Do not misuse the service, attempt unauthorized access, or upload
            content you do not have the rights to use. You retain ownership of
            your content while granting EFAIX permission to process it to deliver
            the service.
          </p>
          <p className="text-[#475569] leading-relaxed mb-6">
            EFAIX may evolve over time. We may update features, interfaces, or
            requirements to improve performance and security. The service is
            provided "as is" without warranties, and liability is limited as
            permitted by law.
          </p>
          <p className="text-[#475569] leading-relaxed">
            If you have questions about these terms, contact{" "}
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
