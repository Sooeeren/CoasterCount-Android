<div align="center">

<img src="docs/icon-128.png" width="96" height="96" alt="Coaster-Count app icon">

# Coaster-Count for Android and iOS

> **Unofficial project:** this app is not affiliated with, endorsed by or maintained by Coaster-Count or its operators.

**[coaster-count.com](https://coaster-count.com) as a fast, clean app for your phone.**<br>
Count your rides, browse the catalogue and compare rankings, with a modern look that follows your phone's light or dark mode.

[![Latest release](https://img.shields.io/github/v/release/Sooeeren/CoasterCount-Android?label=release&color=004a80)](https://github.com/Sooeeren/CoasterCount-Android/releases/latest)
![Android 7+](https://img.shields.io/badge/Android-7.0%2B-004a80)
![iOS beta](https://img.shields.io/badge/iOS-beta%2C%20sideload-004a80)
![Built with Tauri 2](https://img.shields.io/badge/built%20with-Tauri%202-004a80)

[**Download for Android**](https://github.com/Sooeeren/CoasterCount-Android/releases/latest/download/CoasterCount.apk)
&nbsp;·&nbsp;
[**Download for iPhone (beta)**](https://github.com/Sooeeren/CoasterCount-Android/releases/latest/download/CoasterCount-unsigned.ipa)

<br>

<img src="docs/screenshots/home.png" width="160" alt="Home screen with your counts">&nbsp;
<img src="docs/screenshots/nearby.png" width="160" alt="Parks near you">&nbsp;
<img src="docs/screenshots/park.png" width="160" alt="A park page with live wait times">&nbsp;
<img src="docs/screenshots/dark.png" width="160" alt="A park's coaster list in dark mode">&nbsp;
<img src="docs/screenshots/recap.png" width="160" alt="The year recap">

</div>

## Install

### Android

1. Open the [latest release](https://github.com/Sooeeren/CoasterCount-Android/releases/latest) on your phone and download **CoasterCount.apk**.
2. Open it. Android asks once to allow installs from your browser. Allow it, then tap **Install**.
3. Sign in with your Coaster-Count account as usual.

**Updates install from inside the app.** When a new version is out, a banner offers it on launch.
You can also check any time under **ⓘ / ⋯ → About this app**.

### iPhone and iPad (beta)

There's no App Store version. Each release has an **unsigned** app file,
[CoasterCount-unsigned.ipa](https://github.com/Sooeeren/CoasterCount-Android/releases/latest/download/CoasterCount-unsigned.ipa),
which you sign with your own Apple ID using a free sideloading tool. That makes it an app only you
can install, on your own devices.

**What you need**
- An Apple ID. A free one works; it just needs re-signing more often (see below).
- **Developer Mode** on the iPhone (iOS 16 and later): *Settings → Privacy & Security → Developer Mode*.
  It appears after the first sideloaded install; switch it on and restart.
- For the first install: a computer (Windows or Mac) and a cable.

**Install it once**
1. Install a sideloading tool: [SideStore](https://sidestore.io), [AltStore](https://altstore.io)
   (with AltServer on your computer) or [Sideloadly](https://sideloadly.io). Each one's site walks you through setting it up.
2. Download **CoasterCount-unsigned.ipa** to the iPhone (or the computer, for Sideloadly).
3. Open it in the tool (*My Apps → +* in SideStore and AltStore, drag it in for Sideloadly), sign in with your Apple ID and install.
4. If iOS says the developer isn't trusted: *Settings → General → VPN & Device Management*, tap your Apple ID, **Trust**.

**Keep it signed automatically**

With a free Apple ID, apps you sign yourself stop opening after **7 days**, and you can have at
most 3 of them. Re-signing (a "refresh") resets the 7 days and keeps the app and your login. You
don't have to do it by hand:

| Tool | How it refreshes on its own |
|---|---|
| **SideStore** | Refreshes on the iPhone itself, no computer needed after setup. Add a daily automation in the **Shortcuts** app (*Automation → Time of Day → Refresh All* from SideStore) and it renews every app in the background. |
| **AltStore** | Refreshes in the background whenever the iPhone and a computer running **AltServer** are on the same Wi-Fi. Keep AltServer running at login and, for a guaranteed daily run, add the same Shortcuts automation with AltStore's *Refresh All*. |
| **Sideloadly** | Turn on **automatic refresh** for the app. Sideloadly then renews it over Wi-Fi in the background while it runs on your computer. |
| **Paid Apple Developer account** | A signed app lasts **a year** instead of 7 days, with no app limit. Sign the IPA with your developer certificate in any of the tools above. |

Whichever you use, open the tool every now and then. If an app has expired anyway, a manual
refresh brings it back with your data intact.

**Updating:** download the new IPA from the [latest release](https://github.com/Sooeeren/CoasterCount-Android/releases/latest)
and install it over the old one with the same tool and Apple ID. The app's update button opens that
page for you.

**Differences on iOS:** no in-app updates and no recap notifications, and recap images save through
the share sheet. Everything else is the same as on Android. The iOS version is new: if something
looks wrong, please [open an issue](https://github.com/Sooeeren/CoasterCount-Android/issues).

## What's different from the website

- **Feels like an app.** A floating bottom nav bar with menus that open above it, a slim logo header, a full-screen login, roomy touch targets and no sideways scrolling.
- **Light and dark, and colour themes.** Follows your system setting or your pick under Appearance (in the menus), with seven colour themes, including the parts of the site that hard-code dark icons.
- **An experimental design** (Beta, under Appearance): a darker, bolder look in three themes, Night Ride, Afterglow and Ghost Train, with their own type and a solid glowing tab bar. Always dark.
- **Nearby that works** with approximate location too, and that gives up with a message instead of spinning forever when the phone can't find you.
- **The home screen fits one screen,** with Log in / Join right there when you're signed out.
- **A setup wizard** on first launch: pick light/dark and a colour theme, switch on recap notifications and location for Nearby, and log in or join. Run it again any time from Appearance.
- **Day and year recaps.** Under Recaps in your profile menu: a one-page recap of any ride day (rides, ride of the day, your time on the rails, the day as a timeline) and a story of your year with your top coasters, parks, peak season and coaster personality. Both save or share as a story-sized image. A notification offers the day recap after 20:00 on days you logged rides, and the year recap from 1 December.
- **Live wait times** on park pages for the parks [Queue-Times.com](https://queue-times.com/) covers, plus an RCDB button for the park and an "Open on RCDB" button in the RCDB popup.
- **Shorter menus:** entries that don't help on a phone (Count documentation, Purchases, Our apps) are hidden.
- **Quick to respond:** the tab you tap lights up straight away with a loading bar while the page comes, and the connection to the site is kept warm while you use the app.
- **Links to other sites** (RCDB, maps, PayPal, social) open in your browser; the app stays on Coaster-Count.
- **Android back button** walks back through pages; an offline screen appears when there's no connection.
- **In-app updates** from GitHub Releases, verified by Android against the app's signing key.

Everything you see is the live coaster-count.com: your account, counts and data stay on the site.

## Privacy

- **Your account stays with Coaster-Count.** You log in on coaster-count.com itself, and your counts
  and data live there. The app adds no account, tracking or analytics of its own.
- **Location** is only used for Nearby, and only when you open it.
- **Other services the app talks to:** [Queue-Times.com](https://queue-times.com) for wait times on park pages,
  GitHub to check for updates, and Google Fonts for the experimental design's typefaces. Links to
  other websites open in your browser.

## Questions

**Nearby can't find me.** Check that the app may use your location (*Settings → Apps → Coaster-Count → Permissions*,
on iPhone *Settings → Coaster-Count → Location*). Approximate location is enough. Indoors it can take a few seconds.

**Will updating log me out?** No. Updates keep your login on Android, and on iPhone as long as you
install over the old app with the same Apple ID.

**Android says the app isn't installed.** That happens when the installed copy was built by someone
else (a different signature). Uninstall it first, then install the release, and log in again.

**The iPhone app won't open anymore.** Its 7 days ran out: refresh it in your sideloading tool,
and set up automatic refresh (above) so it doesn't happen again.

**Something looks broken.** The app shows the live website, which can change at any time. Please
[open an issue](https://github.com/Sooeeren/CoasterCount-Android/issues) with a screenshot.

## For developers

The app is a [Tauri 2](https://tauri.app) shell around the live site: it loads coaster-count.com and
restyles and extends it with CSS and JavaScript injected into every page (`inject/`), plus a few native
pieces for Android (`src-tauri/`). Android builds with `npm run android:build`; the iOS app is built by
GitHub Actions ([`ios.yml`](.github/workflows/ios.yml)). [AGENTS.md](AGENTS.md) explains how it's put
together, how to build and test it, and how releases work. Contributions are welcome.

## Credits

All content, data and the Coaster-Count name and logo belong to [coaster-count.com](https://coaster-count.com).
This repository only contains the app shell and its styling. Wait times by [Queue-Times.com](https://queue-times.com).

Built by [Sooeeren](https://github.com/Sooeeren) together with [Claude](https://claude.com/claude-code) (Anthropic).
