import { Link, useLocation, useNavigate } from "react-router-dom";
import { RotateCcw } from "lucide-react";
import { roles } from "../demo/data";
import { resetDemo } from "../demo/store";

export function DemoHeader() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const role = pathname.split("/")[1];
  return <header className="demo-banner">
    <Link to="/" className="demo-brand">Eval <span>Project demo</span></Link>
    <p>Fictional data · Changes reset on reload · AI is simulated</p>
    <div className="demo-controls">
      <label htmlFor="demo-role">Explore as</label>
      <select id="demo-role" value={roles.some(r => r.id === role) ? role : ""}
        onChange={event => navigate(`/${event.target.value}/dashboard`)}>
        <option value="" disabled>Choose a role</option>
        {roles.map(r => <option key={r.id} value={r.id}>{r.label}</option>)}
      </select>
      <button type="button" onClick={() => { resetDemo(); window.location.reload(); }} aria-label="Reset demo" title="Reset demo">
        <RotateCcw size={17} /><span>Reset</span>
      </button>
    </div>
  </header>;
}
