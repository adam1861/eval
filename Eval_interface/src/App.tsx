import { useState } from "react";

type Step = { title: string; subtitle: string; detail: string; x: number; y: number; kind?: string };
type Flow = { id: string; number: string; label: string; title: string; description: string; note: string; steps: Step[]; paths: { d: string; label?: string; x?: number; y?: number; loop?: boolean }[] };
const flows: Flow[] = [
  {
    id: "generation", number: "01", label: "QUESTION GENERATION", title: "From course material to questions.",
    description: "A document becomes structured knowledge, then an assessment. Each stage prepares the next, with checks before the final output.",
    note: "Simplified from backend/pipeline/graph.py. Difficulty annotation is optional; validation and repair are expanded in the LangGraph diagram below.",
    steps: [
      { title: "Course material", subtitle: "PDF · Word · slides", x: 30, y: 55, detail: "The extraction scripts read course documents, including OCR support for images and scanned pages." },
      { title: "Prepare text", subtitle: "Extract → rewrite → detect language", x: 340, y: 55, detail: "Extract text, rewrite it, and detect its language before splitting the content into manageable chunks." },
      { title: "Structure knowledge", subtitle: "Chunk → validate → structure", x: 650, y: 55, detail: "Split the text into chunks, validate them, and organize the content into a structure. Invalid chunks and structures have repair paths." },
      { title: "Generate questions", subtitle: "Model-generated assessment", x: 650, y: 235, detail: "Generate questions from the structured course material, then validate the quiz and review the questions. Review failures route to regeneration." },
      { title: "Refine the quiz", subtitle: "Review · difficulty · translation", x: 340, y: 235, detail: "Review the questions, optionally annotate difficulty, and translate the quiz into the requested language." },
      { title: "Assessment output", subtitle: "Quiz data → PDF", x: 30, y: 235, kind: "output", detail: "The pipeline renders the processed quiz as a PDF. This homepage explains the Python implementation; it does not run generation." },
    ],
    paths: [{ d: "M250 99H340" }, { d: "M560 99H650" }, { d: "M760 143V235" }, { d: "M650 279H560" }, { d: "M340 279H250" }],
  },
  {
    id: "analysis", number: "02", label: "ANSWER ANALYSIS", title: "An answer reveals what to practice next.",
    description: "Compare the response, calculate performance signals, and use the mastery score to guide the next question.",
    note: "Implemented in answer_evaluator.py, mastery_scorer.py, and question_recommender.py. These scores use programmed rules, including text sequence similarity, rather than an LLM grading the answer.",
    steps: [
      { title: "Student response", subtitle: "Answer + response time", x: 30, y: 55, detail: "Evaluation takes the student answer, reference answer, elapsed time, expected time, difficulty, and course position." },
      { title: "Evaluate the answer", subtitle: "Correctness + text similarity", x: 340, y: 55, detail: "Exact correctness and sequence similarity produce normalized accuracy. Similarity is a text comparison, not a semantic understanding score." },
      { title: "Measure performance", subtitle: "Accuracy · speed · confidence", x: 650, y: 55, detail: "The evaluator combines accuracy, speed, and timing alignment into calculated signals. Confidence here is a composite metric, not a student’s self-reported certainty." },
      { title: "Calculate mastery", subtitle: "Difficulty-adjusted score / 100", x: 650, y: 235, detail: "Mastery combines accuracy (60%), speed (25%), and calculated confidence (15%), then applies difficulty, correctness bonuses, pacing penalties, and partial-credit protection." },
      { title: "Choose next practice", subtitle: "Score + course position", x: 340, y: 235, detail: "The recommender uses evaluation, mastery, and the quiz’s course structure to choose the next question and explain the selection." },
      { title: "Targeted question", subtitle: "A next step for the learner", x: 30, y: 235, kind: "output", detail: "The recommendation returns a chosen question, its course position, the reason for selecting it, and the score used." },
    ],
    paths: [{ d: "M250 99H340" }, { d: "M560 99H650" }, { d: "M760 143V235" }, { d: "M650 279H560" }, { d: "M340 279H250" }],
  },
  {
    id: "langgraph", number: "03", label: "LANGGRAPH ORCHESTRATION", title: "A workflow that can take another path.",
    description: "LangGraph connects processing steps through shared state. Conditional edges decide whether the work continues or returns for repair.",
    note: "A focused view of the quiz-validation branch. The full graph also validates chunks and structure, reviews questions, and supports optional early exits.",
    steps: [
      { title: "Generate quiz", subtitle: "Node: generate_questions", x: 30, y: 55, detail: "Each graph node wraps a processing function. It receives PipelineState and returns updated state, with paths, validation results, attempts, and metrics." },
      { title: "Validate quiz", subtitle: "Conditional routing", x: 340, y: 55, detail: "The router reads validation state. Depending on the result and attempt count, it can repair the quiz, regenerate questions, or continue to review." },
      { title: "Review questions", subtitle: "Continue when valid", x: 650, y: 55, kind: "output", detail: "Valid output normally continues to question review. Review failure leads to regeneration; successful review continues toward difficulty annotation, translation, and rendering." },
      { title: "Repair quiz", subtitle: "Fix → validate again", x: 340, y: 235, detail: "Repair writes a corrected quiz, then the graph returns to validation. The route is explicit in graph.py, rather than a hidden sequence of calls." },
      { title: "Regenerate", subtitle: "Retry generation", x: 30, y: 235, detail: "When validation routing calls for regeneration, control returns to generate_questions. Configured limits prevent unlimited repair attempts." },
      { title: "Shared state", subtitle: "Artifacts · attempts · metrics", x: 650, y: 235, kind: "state", detail: "PipelineState carries information between nodes. The wrapper records metrics and can save a checkpoint after a successful node." },
    ],
    paths: [{ d: "M250 99H340" }, { d: "M560 99H650", label: "valid", x: 605, y: 86 }, { d: "M410 143V235", label: "repair", x: 381, y: 192 }, { d: "M490 235V143", label: "recheck", x: 526, y: 192, loop: true }, { d: "M340 120H290V279H250", loop: true }, { d: "M140 235V143", label: "retry", x: 169, y: 192, loop: true }],
  },
  {
    id: "agent", number: "04", label: "THE AI AGENT CONCEPT", title: "Reason. Use a tool. Observe. Repeat.",
    description: "An agent works toward a goal by deciding what to do next. A model can call a tool, inspect its result, and continue until it can respond.",
    note: "Conceptual explanation. The former interface included EvalBot; the retained backend implements a fixed LangGraph assessment workflow, and the repository it does not include a live tool-calling chatbot backend. A graph alone does not make a workflow an autonomous agent.",
    steps: [
      { title: "Learning goal", subtitle: "“Help me practice this topic”", x: 30, y: 55, detail: "A learner provides a goal and relevant context, such as course material or a topic they find difficult. This is an illustrative agent workflow." },
      { title: "Model decides", subtitle: "Answer or use a tool?", x: 340, y: 55, detail: "An agent’s model chooses its next action from available tools, subject to the instructions and limits of the application." },
      { title: "Respond", subtitle: "Explain the result", x: 650, y: 55, kind: "output", detail: "When the agent has sufficient information, it returns a useful answer grounded in the available context and tool results." },
      { title: "Call a tool", subtitle: "Retrieve · generate · evaluate", x: 340, y: 235, detail: "Potential tools could retrieve course content, call the question-generation pipeline, or evaluate an answer. Wiring these tools into an agent would require a backend implementation." },
      { title: "Observe result", subtitle: "Update context → decide again", x: 650, y: 235, detail: "The result goes back into the agent’s context. It can then choose another action or finish. Production agents need explicit limits on tool use and iterations." },
    ],
    paths: [{ d: "M250 99H340" }, { d: "M560 99H650", label: "ready", x: 605, y: 86 }, { d: "M450 143V235", label: "needs a tool", x: 508, y: 192 }, { d: "M560 279H650" }, { d: "M760 323V358H605V120H560", label: "result → context", x: 713, y: 348, loop: true }],
  },
];

function Diagram({ flow }: { flow: Flow }) {
  const [selected, setSelected] = useState(0);
  return <section id={flow.id} className="flow-section" aria-labelledby={`${flow.id}-heading`}>
    <div className="section-heading"><div className="section-number">{flow.number}</div><div><p className="eyebrow">{flow.label}</p><h2 id={`${flow.id}-heading`}>{flow.title}</h2><p className="description">{flow.description}</p></div></div>
    <div className="diagram-card">
      <div className="diagram-toolbar"><span><i />{flow.id === "agent" ? "Conceptual workflow" : "Implementation overview"}</span><span>Select a step to explore <span aria-hidden="true">↙</span></span></div>
      <div className="graph" aria-label={`${flow.label.toLowerCase()} diagram`}>
        <svg viewBox="0 0 900 380" className="edges" aria-hidden="true"><defs><marker id={`arrow-${flow.id}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="context-stroke" /></marker></defs>
          {flow.paths.map((edge, i) => <g key={i}><path d={edge.d} className={edge.loop ? "loop-edge" : "edge"} markerEnd={`url(#arrow-${flow.id})`} />{edge.label && <text x={edge.x} y={edge.y} textAnchor="middle">{edge.label}</text>}</g>)}
        </svg>
        <ol className="nodes">{flow.steps.map((step, index) => <li key={step.title} style={{ left: `${step.x / 9}%`, top: `${step.y / 3.8}%` }}><button className={`node ${step.kind || ""} ${selected === index ? "selected" : ""}`} onClick={() => setSelected(index)} aria-pressed={selected === index} aria-controls={`${flow.id}-detail`}><span className="node-index">{String(index + 1).padStart(2, "0")}</span><span><strong>{step.title}</strong><small>{step.subtitle}</small></span></button></li>)}</ol>
      </div>
      <div id={`${flow.id}-detail`} className="step-detail" aria-live="polite"><span className="detail-icon" aria-hidden="true">↳</span><div><strong>{flow.steps[selected].title}</strong><p>{flow.steps[selected].detail}</p></div></div>
    </div>
    <p className="source-note">{flow.note}</p>
  </section>;
}

export default function App() {
  return <>
    <a className="skip-link" href="#main">Skip to content</a>
    <header className="site-header"><a href="#" className="wordmark" aria-label="Eval home"><span className="brand-symbol" aria-hidden="true">e</span>eval<span className="wordmark-dot">.</span></a><nav aria-label="Main navigation"><a href="#generation">Generation</a><a href="#analysis">Analysis</a><a href="#langgraph">LangGraph</a><a href="#agent">AI agent</a></nav><span className="header-tag">THE AI BEHIND EVAL</span></header>
    <main id="main">
      <section className="hero"><p className="eyebrow"><span className="status-dot" /> AN AI LEARNING PROJECT, EXPLAINED</p><h1>Better questions.<br />Deeper <span>understanding.</span></h1><p className="hero-description">The intelligence behind Eval, in four diagrams.<br className="desktop-break" /> Explore how course material becomes questions, answers become insights, and workflows connect it all.</p><a className="primary-link" href="#generation">Explore the pipeline <span aria-hidden="true">↓</span></a><div className="hero-meta"><span>Python</span><span>LangGraph</span><span>Question generation</span><span>Adaptive practice</span></div></section>
      <div className="section-divider"><span>A LOOK UNDER THE HOOD</span><span>04 CONNECTED IDEAS</span></div>
      {flows.map(flow => <Diagram key={flow.id} flow={flow} />)}
      <aside className="closing-note"><span aria-hidden="true">✳</span><p><strong>The goal is a better learning loop.</strong><br />Create meaningful questions, understand each answer, and guide what comes next. These diagrams explain the source code; no AI requests run on this page.</p></aside>
    </main>
    <footer><a className="footer-brand" href="#">eval.</a><p>A project by Adam Lachkar & Ayoub En-nadif</p><a href="#main">Back to top ↑</a></footer>
  </>;
}
