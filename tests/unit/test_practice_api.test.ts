import { describe, expect, it } from "vitest";
import { GET, POST } from "@/app/api/practice/items/route";

interface PracticeGetResponse {
  items: unknown[];
  strategies: Record<string, string>;
  readingWindowConfig: {
    min_s: number;
    max_s: number;
    words_per_second: number;
  };
  recentlySeenIds: string[];
  weakTags: string[];
}

interface PracticePostResponse {
  items: unknown[];
  strategyMarkdown: string;
  readingWindowConfig: {
    min_s: number;
    max_s: number;
    words_per_second: number;
  };
}

describe("practice items API", () => {
  it("GET returns validated items, strategies, reading window config, and history", async () => {
    const response = await GET();
    expect(response.status).toBe(200);

    const data = (await response.json()) as PracticeGetResponse;
    expect(Array.isArray(data.items)).toBe(true);
    expect(data.items.length).toBeGreaterThan(0);
    expect(typeof data.strategies).toBe("object");
    expect(data.strategies).not.toBeNull();
    expect(typeof data.readingWindowConfig.min_s).toBe("number");
    expect(typeof data.readingWindowConfig.max_s).toBe("number");
    expect(typeof data.readingWindowConfig.words_per_second).toBe("number");
    expect(Array.isArray(data.recentlySeenIds)).toBe(true);
    expect(Array.isArray(data.weakTags)).toBe(true);
  });

  it("POST returns academic_passage response at difficulty 4", async () => {
    const request = new Request("http://localhost/api/practice/items", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        taskType: "academic_passage",
        difficulty: 4,
        count: 2,
      }),
    });

    const response = await POST(request);
    expect(response.status).toBe(200);

    const data = (await response.json()) as PracticePostResponse;
    expect(Array.isArray(data.items)).toBe(true);
    expect(data.items.length).toBeLessThanOrEqual(2);
    expect(typeof data.strategyMarkdown).toBe("string");
    expect(typeof data.readingWindowConfig.min_s).toBe("number");
  });

  it("POST returns selected complete_the_words items with adaptive difficulty", async () => {
    const request = new Request("http://localhost/api/practice/items", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        taskType: "complete_the_words",
        difficulty: "adaptive",
        count: 2,
      }),
    });

    const response = await POST(request);
    expect(response.status).toBe(200);

    const data = (await response.json()) as PracticePostResponse;
    expect(Array.isArray(data.items)).toBe(true);
    expect(data.items.length).toBeGreaterThan(0);
    expect(data.items.length).toBeLessThanOrEqual(2);
    expect(typeof data.strategyMarkdown).toBe("string");
    expect(typeof data.readingWindowConfig.min_s).toBe("number");
    for (const item of data.items) {
      expect(item).toBeDefined();
    }
  });
});
