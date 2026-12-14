import "./style.css";

import { Button } from "@components/Button";
import { EyeIcon } from "@components/Icons";
import { Switch } from "@components/Switch";
import type { Activity } from "@vencord/discord-types";
import { React, Select, TabBar, TextInput, useEffect, useState } from "@webpack/common";

import { buttonChoice, check, idleHeader, request, running, settings, snapshot, subscribe, validLink } from "./index";

const choices = ["Profile", "View on Trakt", "Watchlist", "History", "IMDb", "Trailer", "Custom", "Off"].map(value => ({ label: value, value }));

function Progress({ start, end }: { start: number; end?: number; }) {
    const [now, setNow] = useState(Date.now);
    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(timer);
    }, []);
    const format = (ms: number) => new Date(Math.max(0, ms)).toISOString().slice(ms >= 3600000 ? 11 : 14, 19);
    return <div className="vc-trakt-time">
        {format(Math.min(now, end ?? now) - start)}
        {end && end > start && <><progress value={Math.max(0, now - start)} max={end - start} />{format(end - start)}</>}
    </div>;
}

function Buttons({ idle }: { idle: boolean; }) {
    const options = settings.use();
    const keys = idle ? ["idleFirst", "idleSecond"] as const : ["firstButton", "secondButton"] as const;
    const [first, second] = keys.map(key => buttonChoice(options[key]));
    return <div className="vc-trakt-fields">
        <strong>{idle ? "Last watched" : "Now watching"}</strong>
        <div className="vc-trakt-grid">
            {keys.map((key, i) => <div key={key}>
                <span>Button {i + 1}</span>
                <Select options={choices} maxVisibleItems={5} closeOnSelect serialize={String}
                    isSelected={v => buttonChoice(options[key]) === v} select={v => settings.store[key] = v} />
            </div>)}
        </div>
        {first === second && first !== "Off" && <span>Duplicate buttons appear only once.</span>}
    </div>;
}

function Account() {
    const options = settings.use();
    const [visible, setVisible] = useState(false);
    return <section>
        <div className="vc-trakt-fields">
            <strong>Trakt username</strong>
            <TextInput value={options.username} placeholder="Public profile slug" onChange={v => settings.store.username = v.trim()} />
        </div>
        <div className="vc-trakt-fields">
            <strong>Client ID</strong>
            <div className="vc-trakt-secret">
                <TextInput type={visible ? "text" : "password"} value={options.clientId} placeholder="Trakt Client ID" onChange={v => settings.store.clientId = v.trim()} />
                <Button variant="secondary" size="iconOnly" type="button" aria-label={visible ? "Hide Client ID" : "Show Client ID"}
                    aria-pressed={visible} onClick={() => setVisible(!visible)}><span className={visible ? "vc-trakt-eye-hidden" : undefined}><EyeIcon width={18} height={18} /></span></Button>
            </div>
            <span>Use your application's Client ID. The Client Secret is not needed.</span>
            <div className="vc-trakt-help-links">
                <a href="https://developer.trakt.tv/apps" target="_blank" rel="noopener noreferrer">Get a Client ID</a>
                <a href="https://github.com/0xNived/TraktPresence#install" target="_blank" rel="noopener noreferrer">Setup instructions</a>
            </div>
        </div>
    </section>;
}

export function ActivityLinks({ activity }: { activity: Activity; }) {
    return <div className="vc-trakt-links">
        {activity.buttons?.map((label, i) => {
            const url = validLink(activity.metadata?.button_urls?.[i] ?? "");
            if (!url) return null;
            return <Button key={url} type="button" variant="secondary" size="small" title={url} onClick={event => {
                event.stopPropagation();
                window.open(url, "_blank", "noopener,noreferrer");
            }}>{label}</Button>;
        })}
    </div>;
}

const tabs = ["Appearance", "Buttons", "Account"] as const;

export function Panel() {
    const options = settings.use();
    const { message, preview, connected } = React.useSyncExternalStore(subscribe, () => snapshot);
    const [tab, setTab] = useState<typeof tabs[number]>(connected ? "Appearance" : "Account");
    useEffect(() => {
        if (connected) setTab("Appearance");
    }, [connected]);
    const artwork = preview?.assets?.large_image;
    const hasCustomButton = [options.firstButton, options.secondButton, ...(options.lastWatched ? [options.idleFirst, options.idleSecond] : [])].includes("Custom");
    return <div className="vc-trakt-panel">
        <div className="vc-trakt-card">
            <div className="vc-trakt-line">
                <strong>Preview</strong>
                <Button size="xs" variant="secondary" disabled={!running || !!request} onClick={() => void check(true)}>Refresh</Button>
            </div>
            <span role="status">{message}</span>
            {!options.share && options.artwork !== "off" && <span>Artwork appears when you share your activity.</span>}
            {preview && <>
                {preview.name === idleHeader && <strong>{idleHeader}</strong>}
                <div className="vc-trakt-media">
                    {artwork?.startsWith("mp:external/") && <img alt="" src={"https://media.discordapp.net/" + artwork.slice(3)} />}
                    <div>
                        <strong>{preview.details}</strong>
                        {preview.state && <div>{preview.state}</div>}
                        {preview.timestamps?.start && <Progress start={preview.timestamps.start} end={preview.timestamps.end} />}
                    </div>
                </div>
                {!!preview.buttons?.length && <ActivityLinks activity={preview} />}
            </>}
        </div>
        <div className="vc-trakt-line">
            <div><strong id="vc-trakt-share">Share on Discord</strong><span>{options.lastWatched ? "Shows your last watch when you are not watching anything." : "Shows what you are watching now."}</span></div>
            <Switch aria-labelledby="vc-trakt-share" checked={options.share} disabled={!options.username.trim() || !options.clientId.trim()}
                onChange={v => settings.store.share = v} />
        </div>
        <TabBar type="top" look="brand" className="vc-trakt-tabs" selectedItem={tab} onItemSelect={setTab}>
            {tabs.map(name => <TabBar.Item key={name} id={name} className="vc-trakt-tab">{name}</TabBar.Item>)}
        </TabBar>
        {tab === "Account" && <Account />}
        {tab === "Buttons" && <section>
            <span>Test links in the preview. Choose Off to hide a button.</span>
            <Buttons idle={false} />
            {options.lastWatched && <Buttons idle />}
            {hasCustomButton && <>
                <TextInput placeholder="Button label" value={options.customLabel} maxLength={32} onChange={v => settings.store.customLabel = v} />
                <TextInput placeholder="https://example.com" value={options.customUrl} onChange={v => settings.store.customUrl = v} />
                {(!validLink(options.customUrl) || !options.customLabel.trim()) && <span>Enter a label and a valid HTTPS address to show this button.</span>}
            </>}
        </section>}
        {tab === "Appearance" && <section>
            <div className="vc-trakt-grid">
                <div><strong>Artwork</strong>
                    <Select options={[...settings.def.artwork.options]} closeOnSelect serialize={String}
                        isSelected={v => options.artwork === v} select={v => settings.store.artwork = v} />
                </div>
                <div className="vc-trakt-line">
                    <strong id="vc-trakt-progress">Playback time</strong>
                    <Switch aria-labelledby="vc-trakt-progress" checked={options.progress} onChange={v => settings.store.progress = v} />
                </div>
            </div>
            <div className="vc-trakt-grid">
                <div><strong>When idle</strong>
                    <Select options={[{ label: "Last watched", value: "last" }, { label: "Hidden", value: "hidden" }]}
                        closeOnSelect serialize={String} isSelected={v => v === (options.lastWatched ? "last" : "hidden")}
                        select={v => settings.store.lastWatched = v === "last"} />
                </div>
                {options.lastWatched && <div><strong>Hide after</strong>
                    <Select options={[...settings.def.expiryMinutes.options]} closeOnSelect serialize={String}
                        isSelected={v => options.expiryMinutes === v} select={v => settings.store.expiryMinutes = v} />
                </div>}
            </div>
            {options.lastWatched && <span>For shows marked watched with an earlier date, the timer starts when Trakt updates the show.</span>}
            <details>
                <summary>Customize text</summary>
                <span>Leave blank for automatic formatting. Use {"{title}, {year}, {genres}, {rating}, {runtime}, {code}, {episode}"}.</span>
                <TextInput value={options.titleFormat} placeholder="Title" onChange={v => settings.store.titleFormat = v} />
                <TextInput value={options.lineFormat} placeholder="Details" onChange={v => settings.store.lineFormat = v} />
            </details>
        </section>}
        <div className="vc-trakt-credit">TraktPresence by <a href="https://github.com/0xNived" target="_blank" rel="noopener noreferrer">0xNived</a></div>
    </div>;
}
