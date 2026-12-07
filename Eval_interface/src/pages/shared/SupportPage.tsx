import { Hero } from "../../components/Hero";
import { Card } from "../../components/Card";
import { SupportAssistant } from "../../components/support/SupportAssistant";
export function SupportPage() {
  return <><Hero title="Demo support" description="Preview the support experience with scripted responses." />
    <Card><p>This is a local preview. No message or ticket is sent to a real support team.</p></Card>
    <SupportAssistant /></>;
}
