import { useState, type ChangeEvent } from "react";
interface Props { currentPhotoUrl?: string; userName: string; onPhotoChange?: (url: string) => void }
export function ProfilePhotoManager({ currentPhotoUrl, userName, onPhotoChange }: Props) {
  const [photo, setPhoto] = useState(currentPhotoUrl || "");
  const [error, setError] = useState("");
  function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setError("Choose a JPEG, PNG, or WebP image under 5 MB."); return;
    }
    setError("");
    const reader = new FileReader();
    reader.onload = () => { const value = String(reader.result); setPhoto(value); onPhotoChange?.(value); };
    reader.readAsDataURL(file);
  }
  return <section className="space-y-4"><h3>Profile photo preview</h3>
    <p>Preview an image locally. It stays on your device and disappears on reload.</p>
    {photo ? <img src={photo} alt={userName} width={100} height={100} className="rounded-full" /> : <p>{userName}</p>}
    <label>Choose photo <input type="file" accept="image/jpeg,image/png,image/webp" onChange={choose} /></label>
    {error && <p role="alert">{error}</p>}
    <button type="button" onClick={() => { setPhoto(""); onPhotoChange?.(""); }}>Remove preview</button>
  </section>;
}
