/**
 * Diagnostics capture utilities for support tickets.
 * 
 * Captures safe diagnostic information to help troubleshoot issues.
 * All sensitive data is sanitized before capture.
 */

interface NetworkRequest {
  endpoint: string;
  method: string;
  status?: number;
  duration?: number;
  error?: string;
  timestamp: number;
}

interface ErrorInfo {
  name: string;
  message: string;
  stack?: string;
}

interface Diagnostics {
  timestamp: string;
  role: string;
  route: string;
  url: string;
  appVersion: string;
  environment: string;
  browser: string;
  device: string;
  screenSize: string;
  error?: ErrorInfo;
  lastActions?: string[];
  network?: NetworkRequest[];
}

// Store last network requests for diagnostics
const networkRequests: NetworkRequest[] = [];
const MAX_NETWORK_REQUESTS = 20;

// Store last user actions for diagnostics
const lastActions: string[] = [];
const MAX_ACTIONS = 10;

// Store last error for diagnostics
let lastError: ErrorInfo | null = null;

/**
 * Record a network request for diagnostics.
 * Called automatically by the api utility.
 */
export function recordNetworkRequest(request: Omit<NetworkRequest, 'timestamp'>): void {
  networkRequests.push({
    ...request,
    timestamp: Date.now(),
  });
  
  // Keep only the most recent requests
  while (networkRequests.length > MAX_NETWORK_REQUESTS) {
    networkRequests.shift();
  }
}

/**
 * Record a user action for diagnostics.
 * Call this when user performs significant actions.
 */
export function recordAction(action: string): void {
  const timestamp = new Date().toISOString();
  lastActions.push(`[${timestamp}] ${action}`);
  
  // Keep only the most recent actions
  while (lastActions.length > MAX_ACTIONS) {
    lastActions.shift();
  }
}

/**
 * Record an error for diagnostics.
 * Called when an error is caught.
 */
export function recordError(error: Error | unknown): void {
  if (error instanceof Error) {
    lastError = {
      name: error.name,
      message: sanitizeErrorMessage(error.message),
      stack: sanitizeStack(error.stack),
    };
  } else if (typeof error === 'string') {
    lastError = {
      name: 'Error',
      message: sanitizeErrorMessage(error),
    };
  } else {
    lastError = {
      name: 'Unknown',
      message: 'An unknown error occurred',
    };
  }
}

/**
 * Get the last recorded error.
 */
export function getLastError(): ErrorInfo | null {
  return lastError;
}

/**
 * Clear the last recorded error.
 */
export function clearLastError(): void {
  lastError = null;
}

/**
 * Sanitize an error message to remove sensitive data.
 */
function sanitizeErrorMessage(message: string): string {
  // Remove tokens and keys
  let sanitized = message;
  sanitized = sanitized.replace(/Bearer [A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]');
  sanitized = sanitized.replace(/token[=:]\s*["']?[A-Za-z0-9._-]+["']?/gi, 'token=[REDACTED]');
  sanitized = sanitized.replace(/key[=:]\s*["']?[A-Za-z0-9._-]+["']?/gi, 'key=[REDACTED]');
  sanitized = sanitized.replace(/password[=:]\s*["']?[^"'\s]+["']?/gi, 'password=[REDACTED]');
  return sanitized.slice(0, 500);
}

/**
 * Sanitize a stack trace to remove sensitive data and limit length.
 */
function sanitizeStack(stack?: string): string | undefined {
  if (!stack) return undefined;
  
  // Remove tokens and limit length
  let sanitized = stack;
  sanitized = sanitized.replace(/Bearer [A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]');
  
  // Limit to reasonable length
  if (sanitized.length > 3000) {
    sanitized = sanitized.slice(0, 3000) + '\n... (truncated)';
  }
  
  return sanitized;
}

/**
 * Sanitize URL to remove sensitive query parameters.
 */
function sanitizeUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const sensitiveParams = ['token', 'key', 'secret', 'password', 'auth', 'session', 'access_token'];
    
    sensitiveParams.forEach(param => {
      if (parsed.searchParams.has(param)) {
        parsed.searchParams.set(param, '[REDACTED]');
      }
    });
    
    return parsed.toString();
  } catch {
    // If URL parsing fails, return a sanitized version
    return url.replace(/([?&])(token|key|secret|password|auth|session|access_token)=[^&]*/gi, '$1$2=[REDACTED]');
  }
}

/**
 * Get browser information.
 */
function getBrowserInfo(): string {
  const ua = navigator.userAgent;
  
  // Simple browser detection
  if (ua.includes('Chrome')) return 'Chrome';
  if (ua.includes('Firefox')) return 'Firefox';
  if (ua.includes('Safari')) return 'Safari';
  if (ua.includes('Edge')) return 'Edge';
  if (ua.includes('Opera')) return 'Opera';
  
  return 'Unknown';
}

/**
 * Get device information.
 */
function getDeviceInfo(): string {
  const ua = navigator.userAgent;
  
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS';
  if (/Android/i.test(ua)) return 'Android';
  if (/Windows/i.test(ua)) return 'Windows';
  if (/Mac/i.test(ua)) return 'macOS';
  if (/Linux/i.test(ua)) return 'Linux';
  
  return 'Unknown';
}

/**
 * Capture current diagnostics for support ticket.
 * 
 * @param role - User's role (admin/teacher/student)
 * @param includeError - Whether to include last error info
 */
export function captureDiagnostics(role: string = 'unknown', includeError: boolean = false): Diagnostics {
  const now = new Date();
  
  const diagnostics: Diagnostics = {
    timestamp: now.toISOString(),
    role,
    route: window.location.pathname,
    url: sanitizeUrl(window.location.href),
    appVersion: import.meta.env.VITE_APP_VERSION || 'dev',
    environment: import.meta.env.MODE || 'development',
    browser: getBrowserInfo(),
    device: getDeviceInfo(),
    screenSize: `${window.innerWidth}x${window.innerHeight}`,
    lastActions: [...lastActions],
    network: networkRequests.map(req => ({
      endpoint: req.endpoint,
      method: req.method,
      status: req.status,
      duration: req.duration,
      error: req.error,
      timestamp: req.timestamp,
    })),
  };
  
  if (includeError && lastError) {
    diagnostics.error = lastError;
  }
  
  return diagnostics;
}

/**
 * Format diagnostics as a readable string.
 */
export function formatDiagnostics(diagnostics: Diagnostics): string {
  const lines: string[] = [
    `Timestamp: ${diagnostics.timestamp}`,
    `Role: ${diagnostics.role}`,
    `Route: ${diagnostics.route}`,
    `URL: ${diagnostics.url}`,
    `App Version: ${diagnostics.appVersion}`,
    `Environment: ${diagnostics.environment}`,
    `Browser: ${diagnostics.browser}`,
    `Device: ${diagnostics.device}`,
    `Screen Size: ${diagnostics.screenSize}`,
  ];
  
  if (diagnostics.error) {
    lines.push('');
    lines.push('--- Error ---');
    lines.push(`Name: ${diagnostics.error.name}`);
    lines.push(`Message: ${diagnostics.error.message}`);
    if (diagnostics.error.stack) {
      lines.push(`Stack:\n${diagnostics.error.stack}`);
    }
  }
  
  if (diagnostics.lastActions && diagnostics.lastActions.length > 0) {
    lines.push('');
    lines.push('--- Last Actions ---');
    diagnostics.lastActions.forEach(action => lines.push(action));
  }
  
  if (diagnostics.network && diagnostics.network.length > 0) {
    lines.push('');
    lines.push('--- Recent Network Requests ---');
    diagnostics.network.slice(-10).forEach(req => {
      const status = req.status ? `${req.status}` : 'pending';
      const duration = req.duration ? `${req.duration}ms` : 'N/A';
      lines.push(`${req.method} ${req.endpoint} - ${status} (${duration})`);
    });
  }
  
  return lines.join('\n');
}
