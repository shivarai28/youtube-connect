# YT Connect

Use a phone or another computer on the same Wi-Fi to control YouTube or YouTube Music playing in Chrome on your desktop. The Chrome extension controls the site's player, and the phone displays its playback state and sends commands.

## Run on Linux

You need Node.js 22.12 or newer with npm, and Chrome or Chromium 120 or newer. If you use [nvm](https://github.com/nvm-sh/nvm), run `nvm install 22 && nvm use 22` first. Run the following from the project directory.

```bash
node --version
npm ci
npm run build
npm start
```

The build compiles the React controller and copies the Socket.IO browser bundle into `extension/vendor/`. The server serves the controller on port **3000** and listens on all IPv4 interfaces by default. Visit [http://localhost:3000/health](http://localhost:3000/health) for the health check. To customize the default host, port, or code lifetime, copy `server/.env.example` to `server/.env` before starting.

The terminal shows a six-digit **Chrome extension** code and a **phone pairing QR code**. Each can be used once and lasts five minutes by default. The server prints a replacement after successful pairing. Type `p` and press Enter in the server terminal to get a fresh QR code and extension code.

### Add the Chrome playback device

1. Open `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select this project's `extension/` directory.
3. Open the **YT Connect** extension popup. Enter `http://localhost:3000` if Chrome and the server run on the same computer. For another desktop on the LAN, use the server laptop's local address and port.
4. Enter a device name and the **Chrome extension** code. Click **Connect** and approve access to the specified server host.
5. Open [YouTube](https://www.youtube.com/) or [YouTube Music](https://music.youtube.com/) and start playback. Refresh any existing YouTube tabs once after installing or reloading the extension.

### Update an existing installation

On the computer running the server, pull the latest files from the project directory and rebuild.

```bash
git pull --ff-only
npm ci
npm run build
```

Stop the old server and run `npm start` again. If Chrome runs on a separate music laptop, update the project copy on that laptop too. Run `git pull --ff-only`, `npm ci`, and `npm run build:extension` there, or extract the bundled extension files into the same folder Chrome already loads.

On the music laptop, open `chrome://extensions`, enable **Developer mode**, and click **Reload** on **YT Connect**. The updated extension shows version **0.3.0**. Refresh any open YouTube or YouTube Music tab. When upgrading from the version that held pairings in memory, pair the extension and phone once with the new code and QR from the server terminal. [Chrome’s extension reload guide](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#reload-the-extension)

### Pair your phone

1. Connect your phone to the same Wi-Fi as the server laptop.
2. Open your phone’s camera, scan the **phone pairing QR code** in the server terminal, and open the link. YT Connect pairs the controller automatically.
3. Choose the desktop in **Devices**. For another phone, scan the latest QR code printed in the terminal.

If the QR code points to the wrong network address, set `CONTROLLER_URL` in `server/.env` to the address your phone can reach, for example `http://192.168.1.23:3000`, then restart the server. Use `ip -4 -br address show up` to find the laptop’s LAN IP. You can also open the displayed controller address manually and enter the **Web controller** code as a fallback.

If the phone cannot reach the server, try `http://<laptop-ip>:3000/health`. Check the laptop firewall and allow TCP port 3000 on the trusted network if needed. Guest Wi-Fi can isolate devices, even when they share a network name.

## Playback and devices

- A Chrome profile is one playback device. With several supported tabs open, the extension prefers a playing tab and uses recent playback activity to break ties. With several paired desktops or profiles, select one from the controller's device list.
- Playback and volume changes in Chrome update the controller. The extension reports media events and takes periodic snapshots. The controller estimates elapsed time between snapshots while media is playing and uses new snapshots to correct the display.
- Previous and Next use the site's own available controls. For example, Previous can be unavailable on a standalone YouTube video. Seeking is available when the media exposes a finite duration and a seekable range. Controls can become temporarily unavailable while the player is reloading or the site is showing an ad.
- A device reconnects with its existing ID after a network interruption or server restart. The controller remembers the last selected desktop, and **Reconnect** retries immediately if the controller is waiting. The extension popup’s **Disconnect** stops its connection and keeps the credential for **Connect**. The controller’s **Disconnect controller** clears its pairing from that browser.

## Reconnect after a restart

After installing the update that adds saved pairings, pair each browser once using the QR code or extension code. From then on, reopen the same controller URL in the same browser or tap **Reconnect** if the page is already open and waiting. The desktop extension reconnects automatically, and the controller keeps the last desktop selected even if another desktop comes online first.

The server keeps pairing records under `server/.data/pairings/`. You can set `PAIRING_DIRECTORY` in `server/.env` to use another private directory. The browser needs a new pairing if its storage is cleared or you move to a different controller URL. Removing the saved pairing directory while the server is stopped revokes all pairings.

## Search from your phone

With a desktop selected, open **Search** above the player, choose YouTube or YouTube Music, and enter a video, song, artist, or channel name. Search reads playable results from a temporary background tab in the paired browser. Tap a result to open it in the current playback tab, or a new tab if there is no active YouTube tab. If the browser blocks autoplay, start the result on the desktop. [Chrome autoplay policy](https://www.chromium.org/audio-video/autoplay/)

Search uses the selected browser's access to YouTube, and YouTube can record the query according to that profile's search history settings. If a site returns an error, search in YouTube on your phone, use **Share → Copy link**, and paste the link into the Search field. Choose **Open link** to send the video to the desktop.

## Control a desktop from another city

The default Wi-Fi address, such as `192.168.1.23`, only works on the home network. For remote access, put the desktop and phone on the same private VPN, such as a Tailscale tailnet, and open `http://<desktop-vpn-ip>:3000` on the phone. The desktop must stay awake with the YT Connect server and Chrome running. The extension on that desktop can keep using `http://localhost:3000`. To pair over the VPN, set `CONTROLLER_URL` to the VPN address and scan the new QR code before leaving. Keep port 3000 private. [Connecting to devices with Tailscale](https://tailscale.com/docs/how-to/connect-to-devices)

## Local security

Keep this server on a trusted Wi-Fi network. Pairing protects access to the device list, playback state, and commands. The server rate-limits attempts, validates commands and values, and issues separate random credentials for playback devices and controllers.

Local HTTP and WebSocket traffic is unencrypted. A party that can observe or modify LAN traffic may see pairing codes, credentials, playback metadata, or commands. Avoid guest or public Wi-Fi and port forwarding. Internet deployment requires HTTPS/WSS and additional production security. The extension and controller keep their credentials locally. The server saves only credential hashes and session identities to restore pairings after a restart. Playback metadata and live device status stay in memory. The server receives playback metadata and control messages. Browsers fetch any artwork directly from YouTube image hosts.

## Development and tests

```bash
npm ci
npm run build:extension
npm run dev
npm test
```

Development serves the controller on port **5173** and proxies pairing and WebSocket requests to the server on **3000**. The development QR points to the Vite address. Use port 3000 in the extension. If you change the backend port, set `YT_CONNECT_SERVER=http://127.0.0.1:<port>` when starting development. Use `npm run build && npm start` to verify the production setup.

The automated tests cover one-time pairing, role authorization, command validation and acknowledgement, device registration, reconnection, and playback-tab priority. They use a temporary local port. Site-specific selectors depend on the current YouTube layouts. See the verification notes below for browser coverage.

### Verification

- A mobile browser and the Chrome extension reused their pairings after a full server process restart. The controller restored its last selected desktop after a page reload and kept it selected while a different desktop reconnected first.
- A QR scanner decoded the terminal output in both startup modes. A mobile Chromium session paired from the scan, rejected a reused code, and paired again from a fresh QR code.
- The production build and automated tests passed. Both startup commands served the controller, paired a session, and accepted a WebSocket connection. The development command also generated fresh codes from terminal input.
- An isolated Chromium run exercised two unpacked playback profiles and a touch-enabled, phone-sized controller over local HTTP. It verified device selection, remote controls, desktop media events, video element replacement, and reconnection after a forced connection drop. For automation, the test pre-granted access to its temporary server and used representative YouTube and YouTube Music pages around a real browser video element.
- Search tests verified authorized requests, result validation, empty results, and opening a result on the chosen desktop. Chromium verified both search platforms with local fixtures and received eight results from a live YouTube search through the controller. Live YouTube Music returned a browser compatibility page in isolated Chromium, so its live results remain unverified.
- The live sites returned HTTP 429 during the initial playback checks. Live playback, the browser's permission dialog, and a physical Android phone remain to be verified. Availability of metadata and site-specific controls can vary with the player layout.
