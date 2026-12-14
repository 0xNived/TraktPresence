import assert from "node:assert/strict";
import test from "node:test";

import { latestCompletion, recentSeries } from "../series.ts";

const now = Date.now();
const recent = new Date(now - 60_000).toISOString();
const old = "2025-01-01T00:00:00.000Z";

function watchedShow() {
    return {
        show: { title: "Silo", year: 2023, ids: { slug: "silo" }, aired_episodes: 20 },
        last_watched_at: old,
        last_updated_at: recent,
        seasons: [1, 2].map(number => ({
            number,
            episodes: Array.from({ length: 10 }, (_, index) => ({ number: index + 1, plays: 1 }))
        }))
    };
}

test("recognizes a show marked watched with an older date", () => {
    const result = latestCompletion([watchedShow()], now - 3_600_000, now);
    assert.equal(result?.show.title, "Silo");
    assert.equal(result?.season, 2);
    assert.equal(result?.updatedAt, recent);
});

test("ignores small timestamp differences", () => {
    const show = watchedShow();
    show.last_updated_at = new Date(Date.parse(old) + 30_000).toISOString();
    assert.equal(latestCompletion([show], now - 3_600_000, now), undefined);
});

test("does not count specials or incomplete seasons", () => {
    const show = watchedShow();
    show.seasons.push({ number: 0, episodes: [{ number: 1, plays: 1 }] });
    assert.equal(latestCompletion([show], now - 3_600_000, now)?.season, 2);
    show.seasons[1].episodes.pop();
    assert.equal(latestCompletion([show], now - 3_600_000, now), undefined);
});

test("discards a partial result when a later page fails", async () => {
    const response = path => path.includes("page=2")
        ? new Response(null, { status: 429 })
        : Response.json([watchedShow()], { headers: { "X-Pagination-Page-Count": "2" } });
    assert.equal(await recentSeries(response, now - 3_600_000), undefined);
});
