const form = document.querySelector('form');
const address = document.querySelector('#address');
const name = document.querySelector('#name');
const code = document.querySelector('#code');
const errorLabel = document.querySelector('#error');
const dot = document.querySelector('#dot');
const statusLabel = document.querySelector('#status');
const connectButton = document.querySelector('#connect');
const disconnectButton = document.querySelector('#disconnect');
const labels = {
  connected: 'Connected',
  connecting: 'Connecting…',
  reconnecting: 'Reconnecting…',
  disconnected: 'Disconnected',
};
let working = false;
let actionError = '';
let lastStatus;
let polling = false;

const send = (type, fields) => chrome.runtime.sendMessage({ type: 'connection:' + type, ...fields });

function render() {
  const state = lastStatus?.state ?? 'disconnected';
  dot.dataset.state = state;
  statusLabel.textContent = labels[state];
  const locked = working || state !== 'disconnected';
  address.disabled = name.disabled = code.disabled = locked;
  disconnectButton.hidden = state === 'disconnected';
  disconnectButton.disabled = working;
  connectButton.hidden = state !== 'disconnected';
  connectButton.disabled = working;
  const reuse = lastStatus?.paired && address.value.trim().replace(/\/$/, '') === lastStatus.address;
  code.required = !reuse;
  code.placeholder = reuse ? 'Leave blank to use the saved session' : '6 digits from the server terminal';
  const error = actionError || lastStatus?.error;
  errorLabel.textContent = error || '';
  errorLabel.hidden = !error;
}

async function poll() {
  if (polling || working) return;
  polling = true;
  try {
    const status = await send('status');
    if (working) return;
    if (!lastStatus) {
      address.value = status.address || 'http://localhost:3000';
      name.value = status.name || 'Desktop Chrome';
    }
    lastStatus = status;
    render();
  } catch {
    if (!working) {
      actionError = 'The extension is initializing. Reopen this popup if the issue continues.';
      render();
    }
  } finally {
    polling = false;
  }
}

async function run(operation) {
  actionError = '';
  working = true;
  render();
  try {
    lastStatus = await operation();
  } catch (error) {
    actionError = error.message;
  } finally {
    working = false;
    render();
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  let url;
  try {
    url = globalThis.YTConnectSettings.serverUrl(address.value);
  } catch {
    actionError = 'Enter a server address such as http://192.168.1.10:3000.';
    render();
    return;
  }
  const fields = { address: url.origin, name: name.value, code: code.value.trim() };
  const origins = [globalThis.YTConnectSettings.permission(url)];
  const request = chrome.permissions.request({ origins });
  run(async () => {
    if (!await request) throw new Error('Allow access to the server address to connect.');
    const status = await send('connect', fields);
    if (!status.error) {
      code.value = '';
      address.value = url.origin;
    }
    return { ...lastStatus, ...status };
  });
});

disconnectButton.addEventListener('click', () => run(() => send('disconnect')));
address.addEventListener('input', render);
poll();
setInterval(poll, 1200);
