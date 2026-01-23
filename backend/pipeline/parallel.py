"""Parallel node execution for independent operations."""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor, as_completed
from typing import Callable, Optional

from pipeline.state import PipelineState


def run_parallel_nodes(
    state: PipelineState,
    nodes: list[tuple[str, Callable[[PipelineState, Optional[Callable]], PipelineState]]],
    *,
    log_fn: Optional[Callable[[str], None]] = None,
    max_workers: int = 2
) -> PipelineState:
    """
    Execute multiple independent nodes in parallel.
    
    Args:
        state: Current pipeline state
        nodes: List of (name, node_function) tuples to execute in parallel
        log_fn: Optional logging function
        max_workers: Maximum number of parallel workers
    
    Returns:
        Updated pipeline state (merged from all nodes)
    
    Note: Only use for truly independent nodes that don't have conflicting state updates.
    """
    if len(nodes) == 1:
        # No need for parallelization
        name, node_fn = nodes[0]
        return node_fn(state, log_fn)
    
    results = {}
    
    with ThreadPoolExecutor(max_workers=max_workers) as executor:
        # Submit all nodes
        future_to_name = {
            executor.submit(node_fn, state, log_fn): name
            for name, node_fn in nodes
        }
        
        # Collect results as they complete
        for future in as_completed(future_to_name):
            name = future_to_name[future]
            try:
                result = future.result()
                results[name] = result
            except Exception as exc:
                if log_fn:
                    log_fn(f"Parallel node {name} failed: {exc}")
                raise
    
    # Merge results (last one wins for conflicting updates)
    # In practice, parallel nodes should update different state fields
    merged_state = state
    for name in sorted(results.keys()):  # Deterministic merge order
        result = results[name]
        # Copy metrics from all nodes
        merged_state.metrics.steps.extend(result.metrics.steps)
        # Update paths if any were added
        merged_state.paths.update(result.paths)
    
    return merged_state


# Example usage for specific parallel scenarios
def parallel_optional_steps(
    state: PipelineState,
    *,
    annotate_fn: Optional[Callable] = None,
    prep_fn: Optional[Callable] = None,
    log_fn: Optional[Callable[[str], None]] = None,
) -> PipelineState:
    """
    Run optional steps in parallel when they don't depend on each other.
    
    Example: Difficulty annotation and translation preparation.
    """
    nodes = []
    
    if annotate_fn and state.include_difficulty:
        nodes.append(("annotate_difficulty", annotate_fn))
    
    if prep_fn:
        nodes.append(("prep_translation", prep_fn))
    
    if not nodes:
        return state
    
    return run_parallel_nodes(state, nodes, log_fn=log_fn, max_workers=2)
