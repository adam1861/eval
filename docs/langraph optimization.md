# LangGraph Optimization Guide for EFAIX

## Table of Contents
1. [What is LangGraph?](#what-is-langgraph)
2. [Current Implementation](#current-implementation)
3. [Added Value](#added-value)
4. [Optimization Strategies](#optimization-strategies)
5. [Implementation Recommendations](#implementation-recommendations)

---

## What is LangGraph?

LangGraph is a library for building **stateful, multi-step applications** with conditional logic and loops. Built on top of LangChain, it provides a graph-based orchestration framework similar to workflow engines like Apache Airflow or Prefect, but optimized for AI/LLM workflows.

### Key Features
- **State Management**: Automatic state threading between nodes
- **Conditional Routing**: Dynamic workflow branching based on runtime conditions
- **Error Handling**: Built-in exception handling with state preservation
- **Cycle Support**: Allows loops for retry logic and iterative refinement
- **Async Support**: Can execute nodes concurrently

---

## Current Implementation

### Architecture Overview

The EFAIX pipeline uses LangGraph to orchestrate a **17-step document-to-quiz generation workflow**:

```
extract_text → rewrite_text → detect_language → chunk_text → validate_chunks ⟷ repair_chunks
                                                                          ↓
                                                                  structure_text → validate_structure ⟷ repair_structure
                                                                          ↓
                                                              generate_questions → validate_quiz ⟷ repair_quiz
                                                                          ↓
                                                              review_questions → regenerate_questions (if failed)
                                                                          ↓
                                                              annotate_difficulty (optional) → translate_quiz → render_pdf
```

### Graph Definition

Located in `backend/pipeline/graph.py`:

```python
def build_graph(log_fn=None):
    graph = StateGraph(PipelineState)
    
    # Add 17 nodes
    graph.add_node("extract_text", _wrap(extract_text, log_fn))
    graph.add_node("rewrite_text", _wrap(rewrite_text, log_fn))
    # ... 15 more nodes
    
    # Define edges (sequential and conditional)
    graph.set_entry_point("extract_text")
    graph.add_edge("extract_text", "rewrite_text")
    
    # Conditional routing for error recovery
    graph.add_conditional_edges(
        "validate_chunks",
        _route_after_chunks,
        {
            "repair_chunks": "repair_chunks",
            "structure_text": "structure_text",
        },
    )
    
    return graph.compile()
```

### State Management

The `PipelineState` (in `backend/pipeline/state.py`) contains:

**Configuration:**
- `job_id`, `job_dir`, `source_files`
- `api_key`, `model`, `quiz_language`
- `include_difficulty`, `question_limit`

**Retry Tracking:**
- `chunk_validation_attempts` (max: 2)
- `structure_validation_attempts` (max: 2)
- `quiz_validation_attempts` (max: 2)
- `question_review_attempts` (max: 4)

**Failure Flags:**
- `chunk_validation_failed`
- `structure_regen_required`
- `quiz_regen_required`
- `question_review_failed`

**Metrics:**
- Step timing, status, errors
- Total duration
- Completion timestamp

### Node Implementation

Each node wraps a legacy Python script via subprocess:

```python
def extract_text(state: PipelineState, log_fn=None):
    return run_subprocess_step(
        state,
        step_name="extract_text",
        cmd=[PYTHON_EXE, SCRIPT_PATHS["files_to_text"], ...],
        log_fn=log_fn
    )
```

This maintains backward compatibility while providing orchestration benefits.

---

## Added Value

| Feature | Benefit |
|---------|---------|
| **Conditional Logic** | Implements retry loops and branching without manual state management |
| **Automatic State Threading** | Passes state through all nodes automatically—no manual parameter passing |
| **Error Handling** | `PipelineStepError` catches failures and preserves state for inspection |
| **Metrics Tracking** | Each step records duration and status automatically |
| **Readable Graphs** | Declarative workflow definition vs. imperative control flow |
| **Async Support** | Can be extended to parallel processing (currently sequential) |
| **Debugging** | State snapshots at each step for troubleshooting |
| **Visualization** | Can generate Mermaid diagrams of the workflow |

### Comparison to Previous Architecture

**Before LangGraph** (subprocess-based):
- Manual state management across 17 scripts
- Complex error handling logic scattered across files
- Difficult to visualize workflow
- No automatic retry logic
- Hard to test individual steps

**After LangGraph**:
- Centralized state management
- Declarative error recovery
- Visual graph representation
- Built-in retry loops
- Easy to test nodes in isolation

---

## Optimization Strategies

### 1. Streaming/Checkpointing ⭐ **HIGHEST PRIORITY**

**Problem**: If the pipeline fails at step 15/17, all progress is lost.

**Solution**: Save state after each successful validation.

**Implementation**:
```python
def checkpoint_state(state: PipelineState, node_name: str):
    """Save pipeline state to disk for recovery."""
    checkpoint_path = Path(state.job_dir) / f".checkpoint_{node_name}.json"
    checkpoint_path.write_text(state.model_dump_json())

def resume_from_checkpoint(job_dir: str) -> Optional[PipelineState]:
    """Resume from the last successful checkpoint."""
    checkpoints = sorted(Path(job_dir).glob(".checkpoint_*.json"))
    if checkpoints:
        data = json.loads(checkpoints[-1].read_text())
        return PipelineState(**data)
    return None
```

**Impact**:
- ✅ Prevents data loss
- ✅ Faster recovery from failures
- ✅ Enables debugging at specific steps
- ⚠️ Requires disk I/O (minimal overhead)

**Estimated ROI**: **HIGH** - Critical for production reliability

---

### 2. Caching Layer ⭐ **HIGH PRIORITY**

**Problem**: Expensive LLM calls are re-executed even for identical inputs.

**Solution**: Leverage existing `backend/pipeline/cache.py` infrastructure.

**Implementation**:
```python
from pipeline.cache import cache_enabled, read_cached, write_cached, hash_bytes

def generate_questions(state: PipelineState, log_fn=None):
    if cache_enabled(state):
        # Hash inputs (structure file + config)
        structure_content = Path(state.paths["structure"]).read_bytes()
        cache_key = hash_bytes(structure_content + state.model.encode())
        
        cached = read_cached(cache_key, state.job_dir)
        if cached:
            # Write cached output to expected location
            Path(state.paths["quiz"]).write_bytes(cached)
            record_step(state, step_name="generate_questions", 
                       duration_seconds=0.1, status="cached")
            return state
    
    # Normal execution
    result = run_subprocess_step(...)
    
    if cache_enabled(state):
        quiz_content = Path(state.paths["quiz"]).read_bytes()
        write_cached(cache_key, quiz_content, state.job_dir)
    
    return result
```

**Cache Candidates**:
- `generate_questions` (most expensive)
- `translate_quiz`
- `structure_text`
- `review_questions`

**Impact**:
- ✅ 50-90% speedup for repeated inputs
- ✅ Reduces API costs
- ⚠️ Requires cache invalidation strategy

**Estimated ROI**: **HIGH** - Especially for testing/development

---

### 3. Parallel Node Execution ⭐ **MEDIUM PRIORITY**

**Problem**: All nodes run sequentially, even when independent.

**Solution**: Identify independent steps and execute in parallel.

**Candidates for Parallelization**:

1. **Language detection + Text rewriting** (independent operations)
2. **Difficulty annotation + Translation prep** (if difficulty is optional)

**Implementation** (Simple Approach):
```python
# For truly independent nodes, use ThreadPoolExecutor
from concurrent.futures import ThreadPoolExecutor

def parallel_annotate_and_prep(state: PipelineState, log_fn=None):
    with ThreadPoolExecutor(max_workers=2) as executor:
        futures = []
        
        if state.include_difficulty:
            futures.append(executor.submit(annotate_difficulty, state, log_fn))
        
        # Prepare translation resources in parallel
        futures.append(executor.submit(prep_translation, state, log_fn))
        
        # Wait for all to complete
        for future in futures:
            state = future.result()
    
    return state
```

**Implementation** (LangGraph Approach):
```python
# Use LangGraph's branch/merge pattern
from langgraph.graph import Branch

graph.add_node("parallel_start", lambda s: s)
graph.add_node("annotate_difficulty", annotate_difficulty)
graph.add_node("prep_translation", prep_translation)
graph.add_node("parallel_merge", lambda s: s)

graph.add_conditional_edges(
    "parallel_start",
    lambda s: ["annotate_difficulty", "prep_translation"],
)
```

**Impact**:
- ✅ 20-30% speedup for I/O-bound operations
- ⚠️ Increased complexity
- ⚠️ Requires careful state merging

**Estimated ROI**: **MEDIUM** - Significant speedup but higher implementation cost

---

### 4. Async LLM Calls ⭐ **MEDIUM PRIORITY**

**Problem**: Synchronous API calls block the worker thread.

**Solution**: Use async/await for LLM API calls.

**Implementation**:
```python
# In graph.py
async def run_pipeline_graph_async(
    state: PipelineState, 
    log_fn: Optional[Callable[[str], None]] = None
) -> PipelineState:
    """Async version of pipeline execution."""
    app = build_graph(log_fn=log_fn)
    try:
        result = await app.ainvoke(state)  # Use ainvoke instead of invoke
    except PipelineStepError as exc:
        # ... error handling
        raise
    
    final_state = _coerce_state(result)
    _finalize_metrics(final_state.metrics, status="success")
    return final_state

# Update nodes to support async
async def generate_questions_async(state: PipelineState, log_fn=None):
    # Use async HTTP client for LLM calls
    async with httpx.AsyncClient() as client:
        response = await client.post(...)
    return state
```

**Requirements**:
- Update `requirements.txt`: `httpx`, `aiofiles`
- Modify FastAPI endpoint to use async handlers
- Convert subprocess calls to async where possible

**Impact**:
- ✅ Better concurrency with multiple workers
- ✅ Non-blocking I/O
- ⚠️ Requires substantial refactoring
- ⚠️ Legacy subprocess calls may still block

**Estimated ROI**: **MEDIUM** - Better with higher worker count (>1)

---

### 5. Early Exit Conditions ⭐ **QUICK WIN**

**Problem**: Pipeline always runs all steps, even when quality is perfect.

**Solution**: Add quality thresholds to skip unnecessary steps.

**Implementation**:
```python
def _route_after_review(state: PipelineState) -> str:
    # Early exit if no issues found
    if state.questions_missing == 0 and not state.review_notes:
        if log_fn:
            log_fn("✓ Review passed with no issues, skipping regeneration")
        # Skip directly to next step
        return "annotate_difficulty" if state.include_difficulty else "translate_quiz"
    
    # Normal retry logic
    if state.question_review_failed:
        return "regenerate_questions"
    
    # ... rest of logic
```

**Additional Optimizations**:
```python
def _route_after_chunks(state: PipelineState) -> str:
    # If validation passed immediately, boost confidence
    if state.chunk_validation_attempts == 1:
        state.high_quality_input = True  # Signal for later steps
    
    return "repair_chunks" if state.chunk_validation_failed else "structure_text"

def _route_after_quiz(state: PipelineState) -> str:
    # Skip review if validation passed and input was high quality
    if not state.quiz_validation_failed and state.high_quality_input:
        return "annotate_difficulty" if state.include_difficulty else "translate_quiz"
    
    return "review_questions"
```

**Impact**:
- ✅ 10-20% speedup for high-quality inputs
- ✅ Minimal code changes
- ✅ No risk
- ⚠️ May reduce quality checks (test thoroughly)

**Estimated ROI**: **HIGH** - Easy to implement, immediate gains

---

## Implementation Recommendations

### Priority Order

1. **Streaming/Checkpointing** ⭐⭐⭐
   - **Effort**: Medium (1-2 days)
   - **Impact**: High (prevents data loss)
   - **Risk**: Low
   - **Action**: Implement checkpoint saving after each validation node

2. **Caching** ⭐⭐⭐
   - **Effort**: Low (4-8 hours)
   - **Impact**: High (50-90% speedup for repeated inputs)
   - **Risk**: Low (cache invalidation is straightforward)
   - **Action**: Wire up existing `cache.py` to expensive LLM nodes

3. **Early Exit** ⭐⭐⭐
   - **Effort**: Very Low (2-4 hours)
   - **Impact**: Medium (10-20% speedup)
   - **Risk**: Low (easy to revert)
   - **Action**: Add quality threshold checks in routing functions

4. **Parallel Nodes** ⭐⭐
   - **Effort**: High (3-5 days)
   - **Impact**: Medium (20-30% speedup)
   - **Risk**: Medium (state merging complexity)
   - **Action**: Start with simple ThreadPoolExecutor approach

5. **Async LLM Calls** ⭐
   - **Effort**: Very High (1-2 weeks)
   - **Impact**: Medium (better with >1 worker)
   - **Risk**: High (major refactoring)
   - **Action**: Defer until other optimizations are complete

### Quick Wins (Implement First)
1. ✅ Early exit conditions (2-4 hours)
2. ✅ Caching for `generate_questions` (4-6 hours)
3. ✅ Checkpointing for recovery (1 day)

### Long-Term Goals
1. ⏳ Full caching integration (1 week)
2. ⏳ Parallel execution framework (2 weeks)
3. ⏳ Async pipeline support (3-4 weeks)

---

## Configuration Tuning

### Current Settings (render.yaml)
```yaml
EFAIX_GENERATION_MAX_WORKERS: "1"
EFAIX_GENERATION_QUEUE_LIMIT: "3"
EFAIX_PIPELINE_STORE_LOGS: "0"
```

### Optimization Recommendations

**For Render Free Tier:**
```yaml
EFAIX_GENERATION_MAX_WORKERS: "2"  # Increase concurrency
EFAIX_GENERATION_QUEUE_LIMIT: "5"  # Allow more queued jobs
EFAIX_PIPELINE_STORE_LOGS: "1"     # Enable for debugging
EFAIX_ENABLE_CHECKPOINTS: "1"      # New: Enable checkpointing
EFAIX_ENABLE_CACHE: "1"            # New: Enable caching
```

**For Production (Paid Tier):**
```yaml
EFAIX_GENERATION_MAX_WORKERS: "4"  # Higher concurrency
EFAIX_GENERATION_QUEUE_LIMIT: "10"
EFAIX_PIPELINE_STORE_LOGS: "1"
EFAIX_ENABLE_CHECKPOINTS: "1"
EFAIX_ENABLE_CACHE: "1"
EFAIX_CACHE_TTL_HOURS: "24"        # Cache expiration
```

### Validation Retry Limits

**Current (in pipeline/state.py):**
```python
chunk_validation_max: int = 2
structure_validation_max: int = 2
quiz_validation_max: int = 2
question_review_max: int = 4
```

**Aggressive (faster, less robust):**
```python
chunk_validation_max: int = 1
structure_validation_max: int = 1
quiz_validation_max: int = 1
question_review_max: int = 2
```

**Conservative (slower, more robust):**
```python
chunk_validation_max: int = 3
structure_validation_max: int = 3
quiz_validation_max: int = 3
question_review_max: int = 6
```

**Recommendation**: Start aggressive, increase if failure rates are high.

---

## Monitoring & Metrics

### Key Metrics to Track

1. **Pipeline Duration**: Total time from upload to PDF
2. **Node Timings**: Identify bottlenecks
3. **Cache Hit Rate**: % of requests served from cache
4. **Retry Rates**: How often validation fails
5. **Failure Points**: Which nodes fail most often

### Implementation

Add to `PipelineMetrics`:
```python
class PipelineMetrics(BaseModel):
    # Existing fields...
    cache_hits: int = 0
    cache_misses: int = 0
    checkpoints_created: int = 0
    checkpoint_resumes: int = 0
    early_exits: int = 0
    
    def cache_hit_rate(self) -> float:
        total = self.cache_hits + self.cache_misses
        return self.cache_hits / total if total > 0 else 0.0
```

### Dashboard Queries

If using Supabase, track metrics:
```sql
-- Average pipeline duration by model
SELECT model, AVG(duration_seconds) as avg_duration
FROM pipeline_metrics
WHERE created_at > NOW() - INTERVAL '7 days'
GROUP BY model;

-- Cache effectiveness
SELECT 
  SUM(cache_hits) as total_hits,
  SUM(cache_misses) as total_misses,
  ROUND(100.0 * SUM(cache_hits) / NULLIF(SUM(cache_hits + cache_misses), 0), 2) as hit_rate_pct
FROM pipeline_metrics
WHERE created_at > NOW() - INTERVAL '7 days';

-- Most common failure points
SELECT step_name, COUNT(*) as failure_count
FROM pipeline_steps
WHERE status = 'failed'
  AND created_at > NOW() - INTERVAL '7 days'
GROUP BY step_name
ORDER BY failure_count DESC;
```

---

## Testing Strategy

### Unit Tests
```python
# Test individual nodes
def test_extract_text_with_cache():
    state = create_test_state()
    result = extract_text(state)
    assert result.paths["extracted_text"] exists
    
    # Second call should use cache
    result2 = extract_text(state)
    assert result2.metrics.steps[-1].status == "cached"

# Test routing logic
def test_route_after_chunks_repair():
    state = PipelineState(chunk_validation_failed=True, ...)
    assert _route_after_chunks(state) == "repair_chunks"

def test_route_after_chunks_continue():
    state = PipelineState(chunk_validation_failed=False, ...)
    assert _route_after_chunks(state) == "structure_text"
```

### Integration Tests
```python
# Test full pipeline with checkpointing
def test_pipeline_resume_from_checkpoint():
    state = create_test_state()
    
    # Run until failure
    try:
        run_pipeline_graph(state)
    except PipelineStepError:
        pass
    
    # Resume from checkpoint
    resumed_state = resume_from_checkpoint(state.job_dir)
    assert resumed_state is not None
    assert len(resumed_state.metrics.steps) > 0

# Test cache integration
def test_pipeline_with_cache():
    state1 = create_test_state()
    result1 = run_pipeline_graph(state1)
    
    state2 = create_test_state()  # Same inputs
    result2 = run_pipeline_graph(state2)
    
    assert result2.metrics.cache_hits > 0
    assert result2.metrics.duration_seconds < result1.metrics.duration_seconds
```

---

## Future Enhancements

### 1. Dynamic Node Selection
Skip optional steps based on user preferences:
```python
def build_dynamic_graph(state: PipelineState, log_fn=None):
    graph = StateGraph(PipelineState)
    
    # Always include core nodes
    graph.add_node("extract_text", ...)
    
    # Conditionally add nodes
    if state.include_rewrite:
        graph.add_node("rewrite_text", ...)
    
    if state.include_review:
        graph.add_node("review_questions", ...)
    
    return graph.compile()
```

### 2. Human-in-the-Loop
Pause for human review at critical steps:
```python
graph.add_node("human_review", pause_for_review)

def pause_for_review(state: PipelineState):
    # Save state and wait for approval
    save_pending_review(state)
    raise HumanReviewRequired("Waiting for approval...")
```

### 3. A/B Testing
Compare different models or prompts:
```python
def build_ab_test_graph():
    graph = StateGraph(PipelineState)
    
    # Run two variants in parallel
    graph.add_node("generate_v1", lambda s: generate_questions(s, model="gpt-4"))
    graph.add_node("generate_v2", lambda s: generate_questions(s, model="claude"))
    graph.add_node("compare_outputs", select_best_output)
    
    return graph.compile()
```

### 4. Incremental Updates
Only regenerate changed sections:
```python
def detect_changes(old_state: PipelineState, new_files: List[str]):
    # Hash-based change detection
    changed_sections = []
    for file in new_files:
        if file_hash(file) != old_state.file_hashes.get(file):
            changed_sections.append(file)
    return changed_sections

def incremental_pipeline(state: PipelineState):
    changes = detect_changes(state.previous_state, state.source_files)
    if not changes:
        return state.previous_output  # No regeneration needed
    
    # Only process changed sections
    return run_pipeline_graph(state, sections=changes)
```

---

## Conclusion

LangGraph provides a **solid foundation** for the EFAIX pipeline, offering automatic state management, error recovery, and clear workflow visualization. The recommended optimizations focus on:

1. **Reliability** (checkpointing)
2. **Performance** (caching, early exits)
3. **Scalability** (parallel execution, async support)

By implementing these strategies in priority order, you can achieve:
- ✅ **50-70% faster execution** for repeated inputs (caching)
- ✅ **Zero data loss** on failures (checkpointing)
- ✅ **10-20% faster completion** for high-quality inputs (early exits)
- ✅ **Better resource utilization** (parallel nodes, async)

**Next Steps**:
1. Implement checkpointing (1-2 days)
2. Wire up caching for expensive nodes (4-8 hours)
3. Add early exit conditions (2-4 hours)
4. Monitor metrics and iterate
5. Consider parallel execution once core optimizations are stable

---

**Last Updated**: January 4, 2026  
**Author**: GitHub Copilot  
**Version**: 1.0
