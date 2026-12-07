import { Link } from "react-router-dom";
export function PrivacyPage() {
  return <main className="demo-home"><h1>Demo privacy</h1><p style={{ maxWidth: 720, lineHeight: 1.8, margin: "24px 0" }}>This demo uses fictional data. It has no authentication, database, analytics, or contact forms. Selected files remain in your browser; their contents are not uploaded. Your changes disappear on reload. Do not enter real personal information into sample forms.</p><Link to="/">Back to role selection →</Link></main>;
}
