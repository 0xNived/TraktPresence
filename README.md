# TraktPresence

Shows what you're watching on Trakt in your Discord activity. If you're not watching anything, it can show your last watch for a while instead.

## Getting started

Put this folder in `src/userplugins/traktPresence` in your Vencord or Equicord checkout, then build from the checkout root:

```sh
node --require=./scripts/suppressExperimentalWarnings.js scripts/build/buildWeb.mjs --skip-extension
```

Enable **TraktPresence** in the plugin settings. Enter your Trakt username and the Client ID from an app you created on Trakt, then switch on **Share on Discord**. You don't need the Client Secret.

Use **Refresh** to check Trakt right away. While sharing is on, the plugin checks for something playing every 30 seconds. It checks your watch history every 5 minutes, so a finished title may take a little longer to show up on its own.

Artwork comes from MetaHub when Trakt has an IMDb ID for the title.
