import { Link } from "react-router-dom";
export function DocumentationPage() {
  return <main className="demo-home"><h1>Explore Eval</h1><p style={{ maxWidth: 720, lineHeight: 1.8, margin: "24px 0" }}>Choose Student, Teacher, School admin, or Platform admin from the header. Try a sample quiz, create a course, explore class reports, or preview the assessment studio. Changes are local and reset on reload. Use Reset to restore the sample experience.</p><Link to="/">Back to role selection →</Link></main>;
}
