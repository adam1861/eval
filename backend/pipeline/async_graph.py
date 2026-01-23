"""Async pipeline execution support for better concurrency."""
from __future__ import annotations

import asyncio
from typing import Callable, Optional

from pipeline.errors import PipelineStepError
from pipeline.graph import build_graph, _coerce_state, _finalize_metrics
from pipeline.state import PipelineState


async def run_pipeline_graph_async(
    state: PipelineState, 
    *, 
    log_fn: Optional[Callable[[str], None]] = None
) -> PipelineState:
    """
    Execute the LangGraph pipeline asynchronously.
    
    This allows for better concurrency when multiple pipelines run simultaneously,
    as I/O operations don't block the event loop.
    
    Note: Currently wraps sync execution in asyncio. Full async requires
    converting subprocess calls to async subprocess or httpx for API calls.
    """
    app = build_graph(log_fn=log_fn)
    
    try:
        # Run in executor to avoid blocking the event loop
        loop = asyncio.get_event_loop()
        result = await loop.run_in_executor(None, app.invoke, state)
    except PipelineStepError as exc:
        failed_state = _coerce_state(exc.state)
        _finalize_metrics(failed_state.metrics, status="failed")
        exc.state = failed_state
        raise
    
    final_state = _coerce_state(result)
    _finalize_metrics(final_state.metrics, status="success")
    return final_state


async def run_multiple_pipelines_async(
    states: list[PipelineState],
    *,
    log_fn: Optional[Callable[[str], None]] = None,
    max_concurrent: int = 3
) -> list[PipelineState]:
    """
    Run multiple pipelines concurrently with a concurrency limit.
    
    Args:
        states: List of pipeline states to execute
        log_fn: Optional logging function
        max_concurrent: Maximum number of concurrent pipeline executions
    
    Returns:
        List of completed pipeline states (in same order as input)
    """
    semaphore = asyncio.Semaphore(max_concurrent)
    
    async def run_with_semaphore(state: PipelineState) -> PipelineState:
        async with semaphore:
            return await run_pipeline_graph_async(state, log_fn=log_fn)
    
    tasks = [run_with_semaphore(state) for state in states]
    return await asyncio.gather(*tasks, return_exceptions=False)
