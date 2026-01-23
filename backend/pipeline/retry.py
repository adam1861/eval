"""Retry utilities with exponential backoff for improved reliability."""
from __future__ import annotations

import logging
import random
import time
from typing import Callable, Optional, TypeVar

logger = logging.getLogger(__name__)

T = TypeVar('T')


def retry_with_backoff(
    func: Callable[[], T],
    *,
    max_attempts: int = 3,
    initial_delay: float = 1.0,
    max_delay: float = 30.0,
    exponential_base: float = 2.0,
    jitter: bool = True,
    operation_name: Optional[str] = None,
) -> T:
    """
    Retry a function with exponential backoff.
    
    Args:
        func: Function to retry
        max_attempts: Maximum number of retry attempts
        initial_delay: Initial delay in seconds
        max_delay: Maximum delay in seconds
        exponential_base: Base for exponential backoff calculation
        jitter: Whether to add random jitter to delays
        operation_name: Name of operation for logging
    
    Returns:
        Result from successful function call
    
    Raises:
        Exception: The last exception if all retries fail
    """
    name = operation_name or func.__name__
    last_exception = None
    
    for attempt in range(max_attempts):
        try:
            result = func()
            if attempt > 0:
                logger.info(f"{name} succeeded on attempt {attempt + 1}/{max_attempts}")
            return result
        except Exception as e:
            last_exception = e
            
            if attempt == max_attempts - 1:
                # Last attempt failed
                logger.error(f"{name} failed after {max_attempts} attempts: {e}")
                raise
            
            # Calculate delay with exponential backoff
            delay = min(initial_delay * (exponential_base ** attempt), max_delay)
            
            # Add jitter to prevent thundering herd
            if jitter:
                delay = delay * (0.5 + random.random())
            
            logger.warning(
                f"{name} failed on attempt {attempt + 1}/{max_attempts}: {e}. "
                f"Retrying in {delay:.1f}s..."
            )
            time.sleep(delay)
    
    # Should never reach here, but satisfy type checker
    raise last_exception  # type: ignore


class RetryableOperation:
    """Context manager for retryable operations."""
    
    def __init__(
        self,
        operation_name: str,
        max_attempts: int = 3,
        initial_delay: float = 1.0,
        max_delay: float = 30.0,
    ):
        self.operation_name = operation_name
        self.max_attempts = max_attempts
        self.initial_delay = initial_delay
        self.max_delay = max_delay
        self.attempt = 0
    
    def __enter__(self):
        self.attempt += 1
        return self
    
    def __exit__(self, exc_type, exc_val, exc_tb):
        if exc_type is None:
            # Success
            if self.attempt > 1:
                logger.info(
                    f"{self.operation_name} succeeded on attempt {self.attempt}/{self.max_attempts}"
                )
            return True
        
        # Failure
        if self.attempt >= self.max_attempts:
            logger.error(
                f"{self.operation_name} failed after {self.max_attempts} attempts: {exc_val}"
            )
            return False  # Re-raise the exception
        
        # Calculate delay and retry
        delay = min(
            self.initial_delay * (2.0 ** (self.attempt - 1)),
            self.max_delay
        )
        delay = delay * (0.5 + random.random())  # Add jitter
        
        logger.warning(
            f"{self.operation_name} failed on attempt {self.attempt}/{self.max_attempts}: {exc_val}. "
            f"Retrying in {delay:.1f}s..."
        )
        time.sleep(delay)
        
        # Suppress exception to retry
        return True


def safe_file_operation(
    operation: Callable[[], T],
    operation_name: str,
    default: Optional[T] = None,
) -> Optional[T]:
    """
    Safely execute a file operation with retry logic.
    
    Args:
        operation: File operation to execute
        operation_name: Name for logging
        default: Default value to return on failure
    
    Returns:
        Result or default value
    """
    try:
        return retry_with_backoff(
            operation,
            max_attempts=3,
            initial_delay=0.1,
            max_delay=1.0,
            operation_name=operation_name,
        )
    except OSError as e:
        logger.warning(f"{operation_name} failed with I/O error: {e}")
        return default
    except Exception as e:
        logger.error(f"{operation_name} failed unexpectedly: {e}")
        return default
