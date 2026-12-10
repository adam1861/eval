# Contributing to Intelligent Assessment

Contributions should improve the assessment workflow: document processing, question generation, LangGraph orchestration, validation and repair, answer analysis, mastery scoring, or adaptive practice.

## Getting started

Clone the repository and create a branch for your change:

```bash
git clone https://github.com/adam1861/intelligent-assessment.git
cd intelligent-assessment
git switch -c your-change
python -m venv .venv
source .venv/bin/activate
python -m pip install -r backend/requirements.txt
```

On Windows, activate the environment with `.venv\Scripts\activate`.

Provider-backed generation needs separately configured model access and credentials. OCR may also require system tools. Check the scripts you are changing for their configuration requirements; installing Python dependencies alone does not configure providers or OCR.

## Find the relevant code

| Area | Starting point |
| --- | --- |
| Workflow orchestration | `backend/pipeline/graph.py` |
| Shared state and metrics | `backend/pipeline/state.py` |
| Processing stages | `backend/pipeline/nodes/` |
| Document processing and generation | `backend/questions generator/` |
| Answer evaluation and mastery | `backend/answers evaluation/` |
| Next-question recommendation | `backend/questions recommander/` |

Keep processing stages focused and pass workflow information through shared state. When changing graph routes, explain the conditions for continuing, repairing, regenerating, and stopping. Preserve configurable attempt limits.

Keep generated assessment formats consistent with downstream validation, scoring, recommendation, and rendering. Document any deliberate changes to those formats.

## Validate your change

Use small, fictional examples to check the behavior you changed. Record the command, relevant configuration, and expected result so another contributor can reproduce it.

- For generation changes, inspect question quality and output structure. Exercise both successful validation and repair or regeneration paths.
- For routing changes, check failure handling and attempt limits, as well as the successful path.
- For scoring changes, compare correct, incorrect, and partially matching answers across difficulty levels and response times. Explain any changed weights or thresholds.
- For recommendation changes, confirm that the selected question exists in the question bank and that its course position and selection reason are consistent.

Distinguish deterministic checks from model-backed runs. State which provider and model were used for a generation check, and disclose when a provider-dependent path was not exercised. Do not present a local example as a measured quality or performance improvement.

Run `git diff --check` before submitting. Follow the secret-scanning guidance in [SECURITY.md](SECURITY.md). Existing CI checks must continue to pass; they do not establish the correctness or quality of Python model outputs.

## Open a pull request

Describe the problem, the resulting behavior, and how you checked it. Include a small before-and-after example when changing generated output, scoring, or recommendations. Update the relevant documentation when changing configuration, inputs, outputs, or workflow behavior.

For a bug report, include reproduction steps, the affected processing stage, and a redacted error message. Use [SECURITY.md](SECURITY.md) for private vulnerability reporting.

## Data and licensing

Use synthetic or openly licensed course material and fictional student answers. Keep credentials, private documents, student records, and generated artifacts containing private data out of commits and logs.

Preserve contributor credit and applicable third-party notices. Contributions are made under the project's [MIT License](LICENSE).
