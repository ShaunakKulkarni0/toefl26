import type { ScoringConfig } from "../schemas/schema_config";
import type { ReadingPath } from "../schemas/schema_session";

/**
 * Determine the Stage-2 Reading branch (`lower` or `upper`) from Router performance.
 *
 * @param routerCorrect Number of scored router items answered correctly.
 * @param routerTotal Total number of scored router items.
 * @param scoringConfig Scoring configuration containing `routing.reading.upper_threshold`.
 * @returns `"upper"` when `routerCorrect / routerTotal >= threshold`, else `"lower"`.
 */
export function determineReadingPath(
  routerCorrect: number,
  routerTotal: number,
  scoringConfig: ScoringConfig,
): ReadingPath {
  if (routerTotal <= 0) {
    return "lower";
  }
  const ratio = routerCorrect / routerTotal;
  return ratio >= scoringConfig.routing.reading.upper_threshold ? "upper" : "lower";
}
