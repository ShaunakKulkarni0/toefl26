/** Severity levels supported by the structured core logger. */
export type LogLevel = "debug" | "info" | "warn" | "error";

/** Structured log metadata payload. */
export type LogContext = Record<string, unknown>;

/** Framework-free logging port used across core modules and CLI scripts. */
export interface StructuredLogger {
  debug(message: string, context?: LogContext): void;
  info(message: string, context?: LogContext): void;
  warn(message: string, context?: LogContext): void;
  error(message: string, context?: LogContext): void;
}

const LEVEL_RANK: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

function resolveMinLevel(): LogLevel {
  const raw = typeof process !== "undefined" ? process.env.LOG_LEVEL : undefined;
  if (raw === "debug" || raw === "info" || raw === "warn" || raw === "error") {
    return raw;
  }
  return "info";
}

function formatLine(
  level: LogLevel,
  scope: string,
  message: string,
  context?: LogContext,
): string {
  const base = `[${level.toUpperCase()}] [${scope}] ${message}`;
  if (!context || Object.keys(context).length === 0) {
    return base;
  }
  return `${base} ${JSON.stringify(context)}`;
}

/**
 * Create a scoped structured logger backed by standard output/error streams.
 *
 * @param scope Logical component name emitted in each log line.
 * @returns A {@link StructuredLogger} instance.
 */
export function createLogger(scope: string): StructuredLogger {
  const write = (level: LogLevel, message: string, context?: LogContext): void => {
    const minLevel = resolveMinLevel();
    if (LEVEL_RANK[level] < LEVEL_RANK[minLevel]) {
      return;
    }
    const line = formatLine(level, scope, message, context);
    if (level === "error") {
      console.error(line);
    } else if (level === "warn") {
      console.warn(line);
    } else {
      console.info(line);
    }
  };

  return {
    debug: (message, context) => write("debug", message, context),
    info: (message, context) => write("info", message, context),
    warn: (message, context) => write("warn", message, context),
    error: (message, context) => write("error", message, context),
  };
}
