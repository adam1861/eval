import { Hero } from "../../components/Hero";
import { Card } from "../../components/Card";
export function SettingsPage() {
  return <><Hero title="Demo settings" description="Explore freely with fictional data." />
    <Card><h2>Browser-only experience</h2><p>This showcase has no accounts, passwords, database, or live AI services. Edits last until you reload. Use Reset in the demo header to start again.</p></Card></>;
}
