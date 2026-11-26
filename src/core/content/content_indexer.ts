import type {
  BlueprintConfig,
  DifficultyConfig,
  GraderConfig,
  Item,
  MockDefinition,
  ScoringConfig,
  TaskType,
} from "../schemas";
import type { ValidationIssue } from "./content_parser";
import type { ContentValidationReport } from "./content_validator";

/** Read-only in-memory index of valid items, mocks, configs, and health issues. */
export interface ContentIndex {
  configs: {
    blueprint: BlueprintConfig | null;
    scoring: ScoringConfig | null;
    difficulty: DifficultyConfig | null;
    grader: GraderConfig | null;
  };
  itemsById: ReadonlyMap<string, Item>;
  itemsByType: ReadonlyMap<TaskType, readonly Item[]>;
  mocksById: ReadonlyMap<string, MockDefinition>;
  issues: readonly ValidationIssue[];
}

/**
 * Build a runtime {@link ContentIndex} from a {@link ContentValidationReport},
 * skipping invalid items/mocks gracefully so malformed YAML never crashes the app.
 */
export function buildContentIndex(report: ContentValidationReport): ContentIndex {
  const itemsById = new Map<string, Item>();
  const itemsByType = new Map<TaskType, Item[]>();

  for (const record of report.items) {
    itemsById.set(record.item.id, record.item);
    const list = itemsByType.get(record.item.type) ?? [];
    list.push(record.item);
    itemsByType.set(record.item.type, list);
  }

  const mocksById = new Map<string, MockDefinition>();
  for (const record of report.mocks) {
    mocksById.set(record.mock.id, record.mock);
  }

  return {
    configs: report.configs,
    itemsById,
    itemsByType,
    mocksById,
    issues: report.issues,
  };
}
