interface WatchedShow {
    show: {
        title: string;
        year?: number;
        ids: { slug?: string; imdb?: string; trakt?: number; };
        aired_episodes?: number;
    };
    last_watched_at: string;
    last_updated_at?: string;
    seasons?: { number: number; episodes: { number: number; plays?: number; }[]; }[];
}

export interface Completion {
    type: "show";
    show: WatchedShow["show"];
    season: number;
    watched_at: string;
    updatedAt?: string;
}

export function latestCompletion(rows: WatchedShow[], newerThan: number, checkedAt: number) {
    let best: Completion | undefined;
    for (const row of rows) {
        const watched = Date.parse(row.last_watched_at);
        const updated = Date.parse(row.last_updated_at ?? "");
        if (!Number.isFinite(watched) || watched > checkedAt) continue;
        const backdated = updated - watched > 5 * 60_000 && updated <= checkedAt;
        const time = backdated ? updated : watched;
        if (time < newerThan || !row.show?.title || !row.show.aired_episodes || !row.seasons?.length) continue;

        // Replays and specials do not contribute to the regular episode count.
        const seen = new Set<string>();
        let season = 0;
        for (const s of row.seasons) {
            if (!(s.number > 0)) continue;
            for (const e of s.episodes ?? []) {
                if (!(e.number > 0) || e.plays === 0) continue;
                seen.add(s.number + ":" + e.number);
                season = Math.max(season, s.number);
            }
        }
        if (seen.size !== row.show.aired_episodes) continue;
        newerThan = time;
        best = {
            type: "show", show: row.show, season,
            watched_at: row.last_watched_at,
            updatedAt: backdated ? row.last_updated_at : undefined
        };
    }
    return best;
}

export async function recentSeries(get: (path: string) => Promise<Response>, newerThan: number) {
    const checkedAt = Date.now();
    let best: Completion | undefined;
    // Limit the scan to 500 shows so one refresh cannot fetch a whole library.
    for (let page = 1; page <= 5; page++) {
        const response = await get(`watched/shows?extended=progress&page=${page}&limit=100`);
        if (!response.ok) return undefined;
        if (response.status === 204) break;
        const rows: WatchedShow[] = await response.json();
        if (!Array.isArray(rows) || !rows.length) break;
        const match = latestCompletion(rows, newerThan, checkedAt);
        if (match) {
            best = match;
            newerThan = Date.parse(match.updatedAt ?? match.watched_at);
        }
        if (!(Number(response.headers.get("X-Pagination-Page-Count")) > page)) break;
    }
    return best;
}
