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

The terminal shows two six-digit codes, labeled **Chrome extension** and **Web controller**. Each code lasts five minutes by default and can be used once. The server prints a replacement after each successful pairing. Type `p` and press Enter in the server terminal to generate a fresh pair of codes.

### Add the Chrome playback device

1. Open `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select this project's `extension/` directory.
3. Open the **YT Connect** extension popup. Enter `http://localhost:3000` if Chrome and the server run on the same computer. For another desktop on the LAN, use the server laptop's local address and port.
4. Enter a device name and the **Chrome extension** code. Click **Connect** and approve access to the specified server host.
5. Open [YouTube](https://www.youtube.com/) or [YouTube Music](https://music.youtube.com/) and start playback. Refresh any existing YouTube tabs once after installing or reloading the extension.

### Pair your phone

1. Connect your phone to the same Wi-Fi as the server laptop.
2. Find the laptop's IPv4 address. The server prints addresses when it starts. You can also run either command below and look for the address on the Wi-Fi interface.

   ```bash
   ip -4 -br address show up
   ip -4 route get 1.1.1.1
   ```

   In the route output, look for the address after `src`.
3. On your phone, open `http://<laptop-ip>:3000`, for example `http://192.168.1.23:3000`.
4. Enter the **Web controller** code and choose the desktop in **Devices**. Repeat pairing for additional controllers or Chrome profiles using fresh codes.

If the phone cannot reach the server, try `http://<laptop-ip>:3000/health`. Check the laptop firewall and allow TCP port 3000 on the trusted network if needed. Guest Wi-Fi can isolate devices, even when they share a network name.

## Playback and devices

- A Chrome profile is one playback device. With several supported tabs open, the extension prefers a playing tab and uses recent playback activity to break ties. With several paired desktops or profiles, select one from the controller's device list.
- Playback and volume changes in Chrome update the controller. The extension reports media events and takes periodic snapshots. The controller estimates elapsed time between snapshots while media is playing and uses new snapshots to correct the display.
- Previous and Next use the site's own available controls. For example, Previous can be unavailable on a standalone YouTube video. Seeking is available when the media exposes a finite duration and a seekable range. Controls can become temporarily unavailable while the player is reloading or the site is showing an ad.
- A device reconnects with its existing ID after a temporary connection loss. The extension popup's **Disconnect** stops its connection and retains the credential for **Connect**. The controller's **Disconnect controller** removes the controller credential from that browser.

## Local security

Keep this server on a trusted Wi-Fi network. Pairing protects access to the device list, playback state, and commands. The server rate-limits attempts, validates commands and values, and issues separate random credentials for playback devices and controllers.

Local HTTP and WebSocket traffic is unencrypted. A party that can observe or modify LAN traffic may see pairing codes, credentials, playback metadata, or commands. Avoid guest or public Wi-Fi and port forwarding. Internet deployment requires HTTPS/WSS and additional production security. The extension and controller keep their credentials locally. All server sessions and device records live in memory, so restarting the server clears them and requires pairing again. The server receives playback metadata and control messages. Browsers fetch any artwork directly from YouTube image hosts.

## Development and tests

```bash
npm ci
npm run build:extension
npm run dev
npm test
```

Development serves the controller on port **5173** and proxies pairing and WebSocket requests to the server on **3000**. Use the Vite address on the phone and port 3000 in the extension. If you change the backend port, set `YT_CONNECT_SERVER=http://127.0.0.1:<port>` when starting development. Use `npm run build && npm start` to verify the production setup.

The automated tests cover one-time pairing, role authorization, command validation and acknowledgement, device registration, reconnection, and playback-tab priority. They use a temporary local port. Site-specific selectors depend on the current YouTube layouts. See the verification notes below for browser coverage.

### Verification

- The production build and automated tests passed. Both startup commands served the controller, paired a session, and accepted a WebSocket connection. The development command also generated fresh codes from terminal input.
- An isolated Chromium run exercised two unpacked playback profiles and a touch-enabled, phone-sized controller over local HTTP. It verified device selection, remote controls, desktop media events, video element replacement, and reconnection after a forced connection drop. For automation, the test pre-granted access to its temporary server and used representative YouTube and YouTube Music pages around a real browser video element.
- Both live YouTube sites returned HTTP 429 to the isolated browser during testing. Live playback, the browser's permission dialog, and a physical Android phone remain to be verified. Availability of metadata and site-specific controls can vary with the player layout.
