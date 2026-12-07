import { Link } from "react-router-dom";
export function TermsPage() {
  return <main className="demo-home"><h1>About this demo</h1><p style={{ maxWidth: 720, lineHeight: 1.8, margin: "24px 0" }}>Eval is a portfolio demonstration. Assessment generation, AI chat, subscriptions, and platform metrics are simulated. There is no paid service or account to create. PDF export is unavailable in this static version.</p><Link to="/">Back to role selection →</Link></main>;
}
