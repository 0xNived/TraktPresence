import ErrorBoundary from "@components/ErrorBoundary";
import { definePluginSettings } from "@api/Settings";
import definePlugin, { OptionType } from "@utils/types";
import type { Activity } from "@vencord/discord-types";
import { ActivityFlags, ActivityStatusDisplayType, ActivityType } from "@vencord/discord-types/enums";
import { ApplicationAssetUtils, FluxDispatcher, UserStore } from "@webpack/common";

import { ActivityLinks, Panel } from "./Panel";
import { type Completion, recentSeries } from "./series";

export const settings = definePluginSettings({
    panel: { type: OptionType.COMPONENT, component: Panel },
    firstButton: { type: OptionType.STRING, hidden: true, default: "Profile", description: "First button.", onChange: refreshDisplay },
    secondButton: { type: OptionType.STRING, hidden: true, default: "View on Trakt", description: "Second button.", onChange: refreshDisplay },
    idleFirst: { type: OptionType.STRING, hidden: true, default: "Profile", description: "First idle button.", onChange: refreshDisplay },
    idleSecond: { type: OptionType.STRING, hidden: true, default: "Watchlist", description: "Second idle button.", onChange: refreshDisplay },
    lastWatched: { type: OptionType.BOOLEAN, hidden: true, default: true, description: "Show the last watched title when idle.", onChange: restart },
    expiryMinutes: { type: OptionType.SELECT, hidden: true, description: "Hide the last watched title after this long.", options: [
        { label: "30 minutes", value: 30 }, { label: "1 hour", value: 60, default: true },
        { label: "6 hours", value: 360 }, { label: "24 hours", value: 1440 }, { label: "Always", value: 0 }
    ] as const, onChange: restart },
    customLabel: { type: OptionType.STRING, hidden: true, default: "", description: "Custom label.", onChange: refreshDisplay },
    customUrl: { type: OptionType.STRING, hidden: true, default: "", description: "Custom link.", onChange: refreshDisplay },
    titleFormat: { type: OptionType.STRING, hidden: true, default: "", description: "Title template.", onChange: refreshDisplay },
    lineFormat: { type: OptionType.STRING, hidden: true, default: "", description: "Details template.", onChange: refreshDisplay },
    progress: { type: OptionType.BOOLEAN, hidden: true, default: true, description: "Show playback time.", onChange: refreshDisplay },
    username: {
        hidden: true,
        type: OptionType.STRING,
        description: "Your public Trakt profile slug from trakt.tv/users/yourname.",
        default: "",
        onChange: restart
    },
    clientId: {
        hidden: true,
        type: OptionType.STRING,
        description: "Trakt Client ID from developer.trakt.tv/apps. Never enter a client secret or token.",
        default: "",
        onChange: restart
    },
    artwork: {
        hidden: true,
        type: OptionType.SELECT,
        description: "Discord fetches artwork from MetaHub using the title's IMDb ID. Discord may crop backdrops.",
        options: [
            { label: "Poster", value: "poster", default: true },
            { label: "Wide backdrop", value: "background" },
            { label: "Off", value: "off" }
        ] as const,
        onChange: refreshDisplay
    },
    share: {
        hidden: true,
        type: OptionType.BOOLEAN,
        description: "Share your current title and episode on Discord. Check Trakt every 30 seconds.",
        default: false,
        onChange: restart
    }
});

interface Media {
    title: string;
    year?: number;
    runtime?: number;
    genres?: string[];
    rating?: number;
    ids?: { slug?: string; imdb?: string; };
}

type Watching = {
    watched_at?: string;
    started_at?: string;
    expires_at?: string;
} & (
    Completion
    | { type: "movie"; movie: Media; }
    | { type: "episode"; show: Media; episode: { season: number; number: number; title?: string; runtime?: number; }; }
);

function idleTime(item: Watching) {
    return Date.parse((item.type === "show" ? item.updatedAt : undefined) ?? item.watched_at ?? "");
}

export const idleHeader = "Last watched";
const applicationId = "1387827471822622850";
let cachedArtwork: { url: string; asset: string; } | undefined;

async function toActivity(item: Watching, share: boolean): Promise<Activity | null> {
    const start = Date.parse(item.started_at ?? "");
    const expiry = Date.parse(item.expires_at ?? "");
    if (expiry <= Date.now()) return null;
    const idle = item.watched_at !== undefined;
    const elapsed = Date.now() - idleTime(item);
    const { expiryMinutes } = settings.store;
    if (idle && (!Number.isFinite(elapsed) || elapsed < 0 || (expiryMinutes && elapsed >= expiryMinutes * 60000))) return null;
    const media: Media = item.type === "movie" ? item.movie : item.show;
    const episode = item.type === "episode" ? item.episode : null;
    const runtime = episode?.runtime ?? media.runtime;
    const estimatedEnd = start + (runtime ?? 0) * 60000;
    const end = Number.isFinite(expiry) ? expiry : estimatedEnd > Date.now() ? estimatedEnd : undefined;
    const duration = runtime && runtime > 0 ? `${runtime} min` : "";
    const genres = media.genres?.slice(0, 2).map(g => g.replace(/-/g, " ").replace(/\b\w/g, c => c.toUpperCase())).join(" / ");
    const rating = media.rating ? `★ ${media.rating.toFixed(1)}/10` : "";
    const summary = [genres || (item.type === "movie" ? "Movie" : "TV series"), duration, rating].filter(Boolean).join(" · ");
    const details = media.year ? `${media.title} (${media.year})` : media.title;
    let state = summary;
    const slug = media.ids?.slug;
    const link = slug && /^[\w-]+$/.test(slug) ? `https://trakt.tv/${item.type === "movie" ? "movies" : "shows"}/${slug}` : undefined;
    let target = link;
    if (episode) {
        const { season, number, title } = episode;
        const code = `S${String(season).padStart(2, "0")}E${String(number).padStart(2, "0")}`;
        state = [code, title, duration].filter(Boolean).join(" · ");
        if (link) target = `${link}/seasons/${season}/episodes/${number}`;
    }
    const imdb = media.ids?.imdb;
    const { titleFormat, lineFormat, progress, firstButton, secondButton, username, customLabel, customUrl } = settings.store;
    const profile = "https://app.trakt.tv/profile/" + encodeURIComponent(username.trim());
    const fields: Record<string, string> = {
        title: media.title, year: String(media.year ?? ""), genres: genres ?? "", runtime: duration,
        rating: media.rating?.toFixed(1) ?? "", episode: episode?.title ?? "", code: episode ? state.split(" · ")[0] : ""
    };
    const format = (template: string, fallback: string) =>
        (template.replace(/\{(\w+)\}/g, (token, key) => fields[key] ?? token).trim() || fallback).slice(0, 128);
    const activity: Activity = {
        application_id: applicationId,
        name: "TV with Trakt",
        type: ActivityType.WATCHING,
        flags: ActivityFlags.INSTANCE,
        status_display_type: ActivityStatusDisplayType.DETAILS,
        details: format(titleFormat, details),
        state: format(lineFormat, state),
        timestamps: progress && start <= Date.now() ? { start, end } : undefined
    };
    if (idle) {
        const minutes = Math.floor(elapsed / 60000);
        const age = minutes < 1 ? "Just now" : minutes < 60 ? minutes + " min ago"
            : minutes < 1440 ? Math.floor(minutes / 60) + " hr ago" : Math.floor(minutes / 1440) + "d ago";
        activity.name = idleHeader;
        const context = item.type === "show" ? `Caught up through Season ${item.season}` : fields.code;
        activity.details = [activity.details, context].filter(Boolean).join(" · ").slice(0, 128);
        activity.state = age;
        delete activity.timestamps;
    }
    if (target) {
        activity.details_url = link;
        activity.state_url = target;
    }
    const query = encodeURIComponent(media.title);
    const destinations: Record<string, string | undefined> = {
        Profile: profile,
        Watchlist: "https://app.trakt.tv/users/" + encodeURIComponent(username.trim()) + "/watchlist",
        History: profile + "/history",
        "View on Trakt": target,
        IMDb: imdb && /^tt\d+$/.test(imdb) ? "https://www.imdb.com/title/" + imdb + "/" : undefined,
        Trailer: "https://www.youtube.com/results?search_query=" + query + "+official+trailer",
        Custom: validLink(customUrl)
    };
    const links = new Map<string, string>();
    const buttons = idle ? [settings.store.idleFirst, settings.store.idleSecond] : [firstButton, secondButton];
    for (const slot of buttons) {
        const choice = buttonChoice(slot);
        const url = destinations[choice];
        const label = choice === "Custom" ? customLabel.trim().slice(0, 32) : choice;
        if (url && label && !links.has(url)) links.set(url, label);
    }
    if (links.size) {
        activity.buttons = [...links.values()];
        activity.metadata = { button_urls: [...links.keys()] };
    }
    const { artwork } = settings.store;
    if (share && artwork !== "off" && imdb && /^tt\d+$/.test(imdb)) {
        const url = `https://images.metahub.space/${artwork}/medium/${imdb}/img`;
        try {
            if (cachedArtwork?.url !== url) {
                const [asset] = await Promise.race([
                    ApplicationAssetUtils.fetchAssetIds(applicationId, [url]),
                    new Promise<string[]>(resolve => setTimeout(() => resolve([]), 4500))
                ]);
                if (asset) cachedArtwork = { url, asset };
            }
            if (cachedArtwork?.url === url)
                activity.assets = { large_image: cachedArtwork.asset, large_text: summary.slice(0, 128), large_url: target };
        } catch {
            cachedArtwork = undefined;
        }
    }
    return activity;
}

export function buttonChoice(slot: string) {
    return slot === "Watch Now" ? "View on Trakt" : slot;
}

export function validLink(input: string) {
    const url = URL.parse(input);
    return url?.protocol === "https:" && !url.username && !url.password && url.href.length <= 512 ? url.href : undefined;
}

let recentHistory: { item: Watching | null; until: number; } | undefined;
let expireTimer: ReturnType<typeof setTimeout>;
let current: Watching | null = null;
let displayRevision = 0;
let updateTimer: ReturnType<typeof setTimeout>;
let preview: Activity | null = null;
export let running = false;
let timer: ReturnType<typeof setTimeout> | undefined;
export let request: AbortController | undefined;
let publishedActivity = "";
let failedPolls = 0;
let connected = false;
export let snapshot: { message: string; preview: Activity | null; connected: boolean; } = { message: "Enable TraktPresence to check your profile.", preview, connected };
const listeners = new Set<() => void>();

export function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

function report(message: string) {
    snapshot = { message, preview, connected };
    listeners.forEach(listener => listener());
}

function refreshDisplay() {
    if (!running || !current) return;
    clearTimeout(updateTimer);
    updateTimer = setTimeout(() => void display(), 300);
}

async function display() {
    const id = ++displayRevision;
    clearTimeout(expireTimer);
    const { share } = settings.store;
    const activity = current ? await toActivity(current, share) : null;
    if (id !== displayRevision) return;
    const { expiryMinutes } = settings.store;
    const expiresAt = current?.watched_at
        ? expiryMinutes ? idleTime(current) + expiryMinutes * 60000 : NaN
        : Date.parse(current?.expires_at ?? "");
    if (activity && Number.isFinite(expiresAt)) {
        const remaining = expiresAt - Date.now();
        if (remaining <= 0) return clearActivity();
        expireTimer = setTimeout(clearActivity, remaining);
    }
    preview = activity;
    publish(share ? activity : null);
    const missing = share && settings.store.artwork !== "off" && !activity?.assets;
    report(!activity ? "Connected to Trakt. Nothing is playing." : !share ? "Private preview" : missing ? "Sharing without artwork" : "Sharing on Discord");
}

function publish(activity: Activity | null) {
    const key = activity ? JSON.stringify(activity) : "";
    if (publishedActivity === key) return;
    FluxDispatcher.dispatch({ type: "LOCAL_ACTIVITY_UPDATE", socketId: "TraktPresence", activity });
    publishedActivity = key;
}

function clearActivity() {
    clearTimeout(expireTimer);
    displayRevision++;
    current = preview = null;
    publish(null);
    report("Nothing is playing. Your activity is hidden.");
}

function reset() {
    connected = false;
    failedPolls = 0;
    clearTimeout(expireTimer);
    recentHistory = undefined;
    cachedArtwork = undefined;
    displayRevision++;
    current = preview = null;
    clearTimeout(updateTimer);
    clearTimeout(timer);
    request?.abort();
    request = undefined;
    publish(null);
}

function restart() {
    if (!running) return;
    reset();
    if (!/^[a-z0-9_-]+$/i.test(settings.store.username.trim()) || !settings.store.clientId.trim()) {
        if (settings.store.share) {
            settings.store.share = false;
            return;
        }
        report("Enter your Trakt username and Client ID to connect.");
        return;
    }
    if (settings.store.share) {
        report("Connecting to Trakt…");
        timer = setTimeout(() => void check(), 600);
    }
    else report("Sharing is off. Check your profile for a private preview.");
}

function reportFailure(message: string) {
    failedPolls++;
    const expiryMinutes = settings.store.expiryMinutes ?? 0;
    const expired = current?.watched_at
        ? expiryMinutes > 0 && idleTime(current) + expiryMinutes * 60000 <= Date.now()
        : current?.expires_at && Date.parse(current.expires_at) <= Date.now();
    if (failedPolls >= 3 || expired) clearActivity();
    report(message);
}

export async function check(force = false) {
    if (!running || request) return;
    clearTimeout(timer);
    const username = settings.store.username.trim();
    const clientId = settings.store.clientId.trim();
    if (!/^[a-z0-9_-]+$/i.test(username) || !clientId)
        return report("Enter your Trakt profile slug and Client ID first.");

    const controller = request = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    let delay = 30000;
    report("Checking Trakt…");
    try {
        const get = (path: string) => fetch(`https://api.trakt.tv/users/${username}/${path}`, {
            headers: { "trakt-api-version": "2", "trakt-api-key": clientId },
            signal: controller.signal, credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store", redirect: "error"
        });
        let response = await get("watching?extended=full");
        if (request !== controller) return;
        if (response.ok) connected = true;
        let item: Watching | null = response.ok && response.status !== 204 ? await response.json() : null;
        if (request !== controller) return;
        if (item && Date.parse(item.expires_at ?? "") <= Date.now()) item = null;
        if (item) recentHistory = undefined;
        if (response.ok && !item && settings.store.lastWatched) {
            if (force || !recentHistory || recentHistory.until <= Date.now()) {
                response = await get("history?limit=1&extended=full");
                if (request !== controller) return;
                if ([401, 403, 404, 412].includes(response.status)) {
                    recentHistory = { item: null, until: Date.now() + 300000 };
                    clearActivity();
                    return report("Could not load your watch history. Live activity still works.");
                }
                const [entry] = response.ok && response.status !== 204 ? await response.json() : [];
                if (request !== controller) return;
                let latest: Watching | null = entry?.watched_at ? entry : null;
                if (response.ok) {
                    const series = await recentSeries(get, latest ? idleTime(latest) : 0).catch(() => undefined);
                    if (request !== controller) return;
                    if (series && (!latest || (idleTime(series) > idleTime(latest)
                        && !(latest.type === "episode" && series.show.ids?.slug === latest.show.ids?.slug))))
                        latest = series;
                }
                recentHistory = response.ok ? { item: latest, until: Date.now() + 5 * 60_000 } : undefined;
            }
            item = recentHistory?.item ?? null;
        }
        if (!response.ok) {
            delay = Math.max(60000, (Number(response.headers.get("Retry-After")) || 0) * 1000);
            const permanent = [401, 403, 404, 412].includes(response.status);
            if (permanent) {
                delay = 0;
                connected = false;
                clearActivity();
            } else reportFailure(`Trakt returned ${response.status}. Retrying shortly.`);
            if (permanent) report(`Trakt returned ${response.status}. Check your Client ID, username, and profile visibility.`);
            return;
        }
        failedPolls = 0;
        current = item;
        await display();
    } catch {
        if (request !== controller) return;
        reportFailure("Could not reach Trakt. Retrying shortly.");
        delay = 60000;
    } finally {
        clearTimeout(timeout);
        if (request === controller) {
            request = undefined;
            report(snapshot.message);
            if (running && settings.store.share && delay) timer = setTimeout(() => void check(), delay);
        }
    }
}

export default definePlugin({
    name: "TraktPresence",
    description: "Show Trakt movies and TV shows in your Discord Rich Presence.",
    authors: [{ name: "0xNived", id: 1493471581660512317n }],
    tags: ["Activity", "Media"],
    searchTerms: ["Trakt", "movie", "TV show", "series", "Rich Presence"],
    settings,
    patches: [{
        find: ".USER_PROFILE_ACTIVITY_BUTTONS)",
        replacement: [
            {
                match: /(\(0,\i\.\i\)\((\i)\))(?=,\i=null!=\i\.text&&""!==\i\.text,\{largeImage:)/,
                replace: "$self.cardHeader($2,$1)"
            },
            {
                match: /(?<=return)(?=\(0,\i\.jsx\)\(\i,\{containerClassName:\i\.\i,activity:(\i),user:(\i),onAction:)/,
                replace: " $self.ownLinks($1,$2)??"
            },
            {
                match: /!\i\.bot&&(?=\(0,\i\.jsx\)\(\i\.\i,\{user:\i,activity:(\i),className:\i\.\i\}\),function\(\)\{if\(!)/,
                replace: "$&!$self.hideElapsed($1)&&"
            }
        ]
    }],
    cardHeader(activity: Activity, header: { text?: string; }) {
        return running && activity?.application_id === applicationId && activity.name === idleHeader
            ? { ...header, text: idleHeader }
            : header;
    },
    hideElapsed(activity: Activity) {
        return running && activity?.application_id === applicationId && (activity.name === idleHeader || !settings.store.progress);
    },
    ownLinks(activity: Activity, user: { id: string; }) {
        if (!running || !publishedActivity || !preview?.buttons?.length || activity?.application_id !== applicationId || user?.id !== UserStore.getCurrentUser()?.id) return null;
        return <ErrorBoundary noop><ActivityLinks activity={preview} /></ErrorBoundary>;
    },
    start() {
        running = true;
        restart();
    },
    stop() {
        running = false;
        reset();
        report("Enable TraktPresence to check your profile.");
    }
});

