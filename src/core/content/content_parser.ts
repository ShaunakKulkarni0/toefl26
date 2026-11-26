import { LineCounter, parseDocument, type Document, type Node } from "yaml";
import type { z } from "zod";

/** Validation issue with exact file and 1-based line metadata. */
export interface ValidationIssue {
  severity: "error" | "warning";
  file: string;
  line: number;
  code: string;
  message: string;
}

/** Parsed YAML document paired with its line counter for path-to-line resolution. */
export interface ParsedYamlDoc<T> {
  data: T | null;
  doc: Document.Parsed | null;
  lineCounter: LineCounter;
  issues: ValidationIssue[];
}

/**
 * Resolve a 1-based line number from a YAML AST node path.
 */
export function resolveYamlPathLine(
  doc: Document.Parsed | null,
  lineCounter: LineCounter,
  path: readonly (string | number)[],
): number {
  if (!doc) {
    return 1;
  }

  for (let len = path.length; len >= 0; len -= 1) {
    const prefix = path.slice(0, len);
    const node =
      prefix.length === 0 ? doc.contents : (doc.getIn(prefix, true) as Node | undefined);
    if (node && Array.isArray(node.range)) {
      const offset = node.range[0];
      if (typeof offset === "number") {
        return lineCounter.linePos(offset).line;
      }
    }
  }

  return 1;
}

/**
 * Parse raw YAML text with line-number tracking and validate against a Zod schema.
 */
export function parseAndValidateYaml<T>(
  rawYaml: string,
  filePath: string,
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
): ParsedYamlDoc<T> {
  const lineCounter = new LineCounter();
  const doc = parseDocument(rawYaml, { lineCounter });
  const issues: ValidationIssue[] = [];

  for (const err of doc.errors) {
    const line = err.linePos?.[0]?.line ?? 1;
    issues.push({
      severity: "error",
      file: filePath,
      line,
      code: "yaml_syntax_error",
      message: err.message,
    });
  }

  if (issues.length > 0) {
    return { data: null, doc, lineCounter, issues };
  }

  const rawJs = doc.toJS();
  const parsed = schema.safeParse(rawJs);
  if (!parsed.success) {
    for (const zIssue of parsed.error.issues) {
      const line = resolveYamlPathLine(doc, lineCounter, zIssue.path);
      const pathStr = zIssue.path.length > 0 ? zIssue.path.join(".") : "<root>";
      issues.push({
        severity: "error",
        file: filePath,
        line,
        code: "schema_validation_error",
        message: `${pathStr}: ${zIssue.message}`,
      });
    }
    return { data: null, doc, lineCounter, issues };
  }

  return {
    data: parsed.data,
    doc,
    lineCounter,
    issues: [],
  };
}
