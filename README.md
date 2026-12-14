# TraktPresence

Show the movies and shows you watch on Trakt in Discord.

TraktPresence is a user plugin for Vencord and Equicord. It reads your Trakt activity and displays it on your Discord profile as a **Watching** activity.

- Shows the movie or TV episode you're watching, with season and episode details when available.
- Adds a poster or backdrop, playback time, and links to Trakt, your profile, or your watchlist if you want them.
- Can show your last watched movie, TV episode, or completed season when you're idle, then hide it after a time you choose.

## Preview

<p align="center">
  <img src="assets/discord-profile-watching.png" alt="Discord profile showing a TraktPresence watching activity" width="720">
</p>

| Now watching | Last watched |
| :--: | :--: |
| <img src="assets/now-watching.png" alt="Movie watching activity with rating and playback progress" width="400"> | <img src="assets/last-watched.png" alt="Last watched movie activity" width="400"> |

Edited previews of the Discord activity cards.

You'll need a source checkout of Vencord or Equicord to build the plugin.

## Install

1. From your Vencord or Equicord checkout, clone the plugin into the user plugins folder:

   ```sh
   git clone https://github.com/0xNived/TraktPresence.git src/userplugins/traktPresence
   ```

   If you downloaded a ZIP instead, extract it to that path. `index.tsx`, `Panel.tsx`, and `style.css` should be directly inside `traktPresence`.
2. From the checkout root, build the client:

   ```sh
   node --require=./scripts/suppressExperimentalWarnings.js scripts/build/buildWeb.mjs --skip-extension
   ```

3. Load that build in your Discord client, then enable **TraktPresence** in **Plugins**. If you already had Discord open, reload it after updating the build.

## Get a Trakt Client ID

1. Sign in to [Trakt My Apps](https://developer.trakt.tv/apps). If Trakt asks you to connect a verified GitHub account in the Developer panel, do that first.
2. Create an app and leave it in **Development** for personal use. Give it a name and description. If the form requires a redirect URI, `http://localhost:5173/callback` works for a Development app; this plugin does not use the redirect.
3. Open the app you created and copy its **Client ID**. You do not need a Client Secret or an access token.

Trakt's [Create an App guide](https://developer.trakt.tv/docs/create-an-app) has the current form requirements.

## Connect it

1. Open **TraktPresence → Settings → Account** in Discord.
2. Enter your Trakt username (the name at the end of your profile URL) and paste the Client ID.
3. Press **Refresh** in the preview. A successful check opens **Appearance**. You can change the appearance and buttons before sharing.
4. Turn on **Share on Discord** when you're ready for the activity to appear on your profile. Sharing starts off. You can use **Refresh** again to check immediately.

While sharing is on, TraktPresence checks what you're watching every 30 seconds. It refreshes your recent watch history every 5 minutes, so a title you mark watched may not appear right away. The last-watched card hides after one hour by default; change that under **Appearance**. Artwork comes from MetaHub when the title has an IMDb ID.

## A few common questions

**Does it track movies and TV shows?** It reads your Trakt watching and watch history. It does not send plays or ratings back to Trakt.

**Do I need a separate Discord RPC app?** No. The activity is published inside your Vencord or Equicord client, so keep that client open while sharing.

**Does it work with BetterDiscord?** No. There is no BetterDiscord build.

TraktPresence uses the Trakt API but is not endorsed or certified by Trakt.
