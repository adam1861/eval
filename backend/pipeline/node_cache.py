"""Node-level caching utilities for expensive operations."""
from __future__ import annotations

import logging
from pathlib import Path
from typing import Callable, Optional

from pipeline.cache import cache_enabled, cache_path, hash_bytes, read_cached, write_cached
from pipeline.nodes.runner import record_step
from pipeline.state import PipelineState

logger = logging.getLogger(__name__)


def with_cache(
    state: PipelineState,
    *,
    step_name: str,
    cache_key_parts: list[bytes],
    output_path: Path,
    output_suffix: str,
    compute_fn: Callable[[], PipelineState],
    log_fn: Optional[Callable[[str], None]] = None,
) -> PipelineState:
    """
    Execute a node with caching support.
    
    Args:
        state: Current pipeline state
        step_name: Name of the step for cache key
        cache_key_parts: List of bytes to hash for cache key (inputs)
        output_path: Path where the output file should be written
        output_suffix: File extension for cache file
        compute_fn: Function to compute the result if cache miss
        log_fn: Optional logging function
    
    Returns:
        Updated pipeline state
    """
    if not cache_enabled(state.env):
        # Caching disabled, run normally
        return compute_fn()
    
    # Generate cache key from inputs
    cache_key = hash_bytes(*cache_key_parts)
    cache_file = cache_path(state.job_dir, step_name, cache_key, output_suffix, env=state.env)
    
    # Try to read from cache
    cached_data = read_cached(cache_file, env=state.env)
    if cached_data is not None:
        # Cache hit! Write to expected output location
        try:
            output_path.parent.mkdir(parents=True, exist_ok=True)
            output_path.write_bytes(cached_data)
            
            # Record as successful cached step
            record_step(
                state,
                step_name=step_name,
                duration_seconds=0.01,
                status="cached",
            )
            state.metrics.cache_hits += 1
            
            if log_fn:
                log_fn(f"{step_name} ✓ (cached)")
            
            logger.debug(f"Cache hit for {step_name}, key: {cache_key[:16]}...")
            return state
        except OSError as e:
            # If writing fails, log and fall through to compute
            logger.warning(f"Cache hit but failed to write output for {step_name}: {e}")
            pass
        except Exception as e:
            logger.error(f"Unexpected error handling cache hit for {step_name}: {e}")
            pass
    
    # Cache miss - compute the result
    state.metrics.cache_misses += 1
    logger.debug(f"Cache miss for {step_name}, key: {cache_key[:16]}...")
    result_state = compute_fn()
    
    # Store the output in cache
    try:
        if output_path.exists():
            output_data = output_path.read_bytes()
            write_cached(cache_file, output_data, env=state.env)
            logger.debug(f"Cached result for {step_name}, size: {len(output_data)} bytes")
    except OSError as e:
        logger.warning(f"Failed to cache result for {step_name}: I/O error - {e}")
    except Exception as e:
        logger.error(f"Unexpected error caching result for {step_name}: {e}")
    
    return result_state


def invalidate_cache_for_step(state: PipelineState, step_name: str) -> None:
    """Clear all cached entries for a specific step."""
    try:
        cache_dir = Path(state.job_dir) / ".cache"
        if not cache_dir.exists():
            return
        
        for cache_file in cache_dir.glob(f"{step_name}_*"):
            cache_file.unlink()
    except Exception:
        pass
