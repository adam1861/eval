"""Configuration validation utilities for pipeline environment variables."""
from __future__ import annotations

import logging
import os
from typing import Dict, List, Optional, Tuple

from pipeline.config import validate_script_paths

logger = logging.getLogger(__name__)


class ConfigValidationError(Exception):
    """Raised when configuration validation fails."""
    pass


def validate_env_int(
    name: str,
    *,
    required: bool = False,
    default: Optional[int] = None,
    min_value: Optional[int] = None,
    max_value: Optional[int] = None,
) -> Optional[int]:
    """
    Validate and parse an integer environment variable.
    
    Args:
        name: Environment variable name
        required: Whether the variable is required
        default: Default value if not set
        min_value: Minimum allowed value
        max_value: Maximum allowed value
    
    Returns:
        Parsed integer value or None
    
    Raises:
        ConfigValidationError: If validation fails
    """
    raw = os.environ.get(name, "").strip()
    
    if not raw:
        if required:
            raise ConfigValidationError(f"Required environment variable '{name}' is not set")
        return default
    
    try:
        value = int(raw)
    except ValueError:
        raise ConfigValidationError(f"Environment variable '{name}' must be an integer, got: {raw}")
    
    if min_value is not None and value < min_value:
        raise ConfigValidationError(
            f"Environment variable '{name}' must be >= {min_value}, got: {value}"
        )
    
    if max_value is not None and value > max_value:
        raise ConfigValidationError(
            f"Environment variable '{name}' must be <= {max_value}, got: {value}"
        )
    
    return value


def validate_env_bool(name: str, *, default: bool = False) -> bool:
    """
    Validate and parse a boolean environment variable.
    
    Args:
        name: Environment variable name
        default: Default value if not set
    
    Returns:
        Boolean value
    """
    raw = os.environ.get(name, "").strip().lower()
    if not raw:
        return default
    return raw in {"1", "true", "yes", "y", "on"}


def validate_env_string(
    name: str,
    *,
    required: bool = False,
    default: Optional[str] = None,
    allowed_values: Optional[List[str]] = None,
) -> Optional[str]:
    """
    Validate and parse a string environment variable.
    
    Args:
        name: Environment variable name
        required: Whether the variable is required
        default: Default value if not set
        allowed_values: List of allowed values
    
    Returns:
        String value or None
    
    Raises:
        ConfigValidationError: If validation fails
    """
    value = os.environ.get(name, "").strip()
    
    if not value:
        if required:
            raise ConfigValidationError(f"Required environment variable '{name}' is not set")
        return default
    
    if allowed_values and value not in allowed_values:
        raise ConfigValidationError(
            f"Environment variable '{name}' must be one of {allowed_values}, got: {value}"
        )
    
    return value


def validate_pipeline_config() -> Dict[str, any]:
    """
    Validate all pipeline configuration environment variables.
    
    Returns:
        Dictionary of validated configuration values
    
    Raises:
        ConfigValidationError: If any validation fails
    """
    errors: List[str] = []
    config = {}
    
    # Validate worker configuration
    try:
        config['max_workers'] = validate_env_int(
            'EFAIX_GENERATION_MAX_WORKERS',
            default=1,
            min_value=1,
            max_value=8
        )
    except ConfigValidationError as e:
        errors.append(str(e))
    
    try:
        config['queue_limit'] = validate_env_int(
            'EFAIX_GENERATION_QUEUE_LIMIT',
            default=3,
            min_value=1,
            max_value=20
        )
    except ConfigValidationError as e:
        errors.append(str(e))
    
    # Validate feature flags
    config['enable_checkpoints'] = validate_env_bool('EFAIX_ENABLE_CHECKPOINTS', default=True)
    config['enable_cache'] = validate_env_bool('EFAIX_PIPELINE_CACHE', default=True)
    config['enable_early_exit'] = validate_env_bool('EFAIX_ENABLE_EARLY_EXIT', default=True)
    config['store_logs'] = validate_env_bool('EFAIX_PIPELINE_STORE_LOGS', default=False)
    config['use_worker'] = validate_env_bool('EFAIX_USE_WORKER', default=True)
    
    # Validate optional configuration
    try:
        if os.environ.get('EFAIX_QUESTIONS_BATCH_SIZE'):
            config['questions_batch_size'] = validate_env_int(
                'EFAIX_QUESTIONS_BATCH_SIZE',
                min_value=1,
                max_value=100
            )
    except ConfigValidationError as e:
        errors.append(str(e))
    
    try:
        if os.environ.get('EFAIX_TRANSLATE_BATCH_SIZE'):
            config['translate_batch_size'] = validate_env_int(
                'EFAIX_TRANSLATE_BATCH_SIZE',
                min_value=1,
                max_value=60
            )
    except ConfigValidationError as e:
        errors.append(str(e))
    
    # Validate local script paths
    missing_scripts = validate_script_paths()
    config['missing_scripts'] = [str(path) for path in missing_scripts]
    if missing_scripts:
        logger.warning("Missing pipeline scripts: %s", ", ".join(str(p) for p in missing_scripts))

    # Validate Supabase configuration (optional)
    supabase_url = validate_env_string('SUPABASE_URL')
    supabase_key = validate_env_string('SUPABASE_SERVICE_ROLE_KEY')
    
    if supabase_url and supabase_key:
        config['supabase_enabled'] = True
        logger.info("Supabase configuration detected")
    else:
        config['supabase_enabled'] = False
        if supabase_url or supabase_key:
            logger.warning("Partial Supabase configuration detected (missing URL or key)")
    
    # Validate API key configuration
    cerebras_key = validate_env_string('CEREBRAS_API_KEY')
    if cerebras_key:
        config['has_cerebras_key'] = True
    else:
        logger.warning("CEREBRAS_API_KEY not set - pipeline will require API key in requests")
    
    if errors:
        error_msg = "Configuration validation failed:\n" + "\n".join(f"  - {e}" for e in errors)
        raise ConfigValidationError(error_msg)
    
    return config


def log_config_summary(config: Optional[Dict] = None) -> None:
    """Log a summary of the current configuration."""
    if config is None:
        try:
            config = validate_pipeline_config()
        except ConfigValidationError as e:
            logger.error(f"Configuration validation failed: {e}")
            return
    
    logger.info("Pipeline Configuration:")
    logger.info(f"  Max Workers: {config.get('max_workers', 'N/A')}")
    logger.info(f"  Queue Limit: {config.get('queue_limit', 'N/A')}")
    logger.info(f"  Checkpoints: {'Enabled' if config.get('enable_checkpoints') else 'Disabled'}")
    logger.info(f"  Caching: {'Enabled' if config.get('enable_cache') else 'Disabled'}")
    logger.info(f"  Early Exit: {'Enabled' if config.get('enable_early_exit') else 'Disabled'}")
    logger.info(f"  Supabase: {'Enabled' if config.get('supabase_enabled') else 'Disabled'}")
    logger.info(f"  Cerebras API: {'Configured' if config.get('has_cerebras_key') else 'Not configured'}")
    missing_scripts = config.get('missing_scripts') or []
    if missing_scripts:
        logger.warning("  Missing Scripts: %s", ", ".join(missing_scripts))
