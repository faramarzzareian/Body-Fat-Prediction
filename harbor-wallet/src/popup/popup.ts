import "./popup.css";
import { sendMessage } from "../shared/messaging";
import { NETWORK_OPTIONS } from "../shared/networks";
import { isAddressLike, shortAddress, validateMnemonic } from "../shared/crypto";
import type { PendingRequest, WalletState } from "../shared/types";

type View =
  | "loading"
  | "welcome"
  | "create"
  | "import"
  | "backup"
  | "unlock"
  | "home"
  | "send"
  | "settings"
  | "pending";

const app = document.getElementById("app")!;
let state: (WalletState & { hasVault: boolean }) | null = null;
let view: View = "loading";
let createdMnemonic = "";
let error = "";
let success = "";
let pendingRequests: PendingRequest[] = [];
let busy = false;

async function refresh() {
  state = await sendMessage<WalletState & { hasVault: boolean }>({ type: "GET_STATE" });
  pendingRequests = await sendMessage<PendingRequest[]>({ type: "GET_PENDING" });
  if (!state.hasVault) {
    view = view === "create" || view === "import" || view === "backup" ? view : "welcome";
  } else if (state.locked) {
    view = "unlock";
  } else if (pendingRequests.length > 0) {
    view = "pending";
  } else if (view === "loading" || view === "unlock" || view === "welcome" || view === "backup") {
    view = "home";
  }
  render();
}

function brand() {
  return `
    <div class="brand">
      <div class="brand-mark" aria-hidden="true"></div>
      <div>
        <div class="brand-name">Harbor</div>
        <div class="brand-sub">Firefox wallet</div>
      </div>
    </div>
  `;
}

function render() {
  error = error;
  const errHtml = error ? `<div class="error">${escapeHtml(error)}</div>` : "";
  const okHtml = success ? `<div class="success">${escapeHtml(success)}</div>` : "";

  if (view === "loading") {
    app.innerHTML = `${brand()}<div class="panel"><p>Loading wallet…</p></div>`;
    return;
  }

  if (view === "welcome") {
    app.innerHTML = `
      ${brand()}
      <div class="panel stack">
        <h1>Your keys, your harbor</h1>
        <p>Create a new Ethereum wallet or import an existing recovery phrase. Harbor keeps your seed encrypted on this device.</p>
        <button class="btn btn-primary" data-action="go-create">Create a new wallet</button>
        <button class="btn btn-secondary" data-action="go-import">Import recovery phrase</button>
        ${errHtml}
      </div>
      <div class="footer-note">Works with Sepolia &amp; Ethereum mainnet</div>
    `;
    bind();
    return;
  }

  if (view === "create") {
    app.innerHTML = `
      ${brand()}
      <div class="panel stack">
        <h2>Create wallet</h2>
        <p>Choose a password to encrypt your vault. You’ll see your recovery phrase next.</p>
        <div>
          <label for="password">Password (min 8 characters)</label>
          <input id="password" type="password" autocomplete="new-password" />
        </div>
        <div>
          <label for="password2">Confirm password</label>
          <input id="password2" type="password" autocomplete="new-password" />
        </div>
        ${errHtml}
        <div class="row">
          <button class="btn btn-secondary" data-action="go-welcome">Back</button>
          <button class="btn btn-primary" data-action="create" ${busy ? "disabled" : ""}>Create</button>
        </div>
      </div>
    `;
    bind();
    return;
  }

  if (view === "import") {
    app.innerHTML = `
      ${brand()}
      <div class="panel stack">
        <h2>Import wallet</h2>
        <p>Enter your 12 or 24 word recovery phrase and set a password.</p>
        <div>
          <label for="mnemonic">Recovery phrase</label>
          <textarea id="mnemonic" placeholder="word1 word2 word3 …"></textarea>
        </div>
        <div>
          <label for="password">Password (min 8 characters)</label>
          <input id="password" type="password" autocomplete="new-password" />
        </div>
        ${errHtml}
        <div class="row">
          <button class="btn btn-secondary" data-action="go-welcome">Back</button>
          <button class="btn btn-primary" data-action="import" ${busy ? "disabled" : ""}>Import</button>
        </div>
      </div>
    `;
    bind();
    return;
  }

  if (view === "backup") {
    app.innerHTML = `
      ${brand()}
      <div class="panel stack">
        <h2>Save your recovery phrase</h2>
        <p>Write these words down offline. Anyone with this phrase can control your funds.</p>
        <div class="seed-box">${escapeHtml(createdMnemonic)}</div>
        ${errHtml}
        <button class="btn btn-primary" data-action="backup-done">I’ve saved it securely</button>
      </div>
    `;
    bind();
    return;
  }

  if (view === "unlock") {
    app.innerHTML = `
      ${brand()}
      <div class="panel stack">
        <h2>Welcome back</h2>
        <p>Unlock Harbor to view balances and approve dApp requests.</p>
        <div>
          <label for="password">Password</label>
          <input id="password" type="password" autocomplete="current-password" />
        </div>
        ${errHtml}
        <button class="btn btn-primary" data-action="unlock" ${busy ? "disabled" : ""}>Unlock</button>
      </div>
    `;
    bind();
    document.getElementById("password")?.addEventListener("keydown", (e) => {
      if ((e as KeyboardEvent).key === "Enter") void onUnlock();
    });
    return;
  }

  if (view === "pending" && pendingRequests[0]) {
    const req = pendingRequests[0];
    const detail =
      req.type === "connect"
        ? `<p><strong>${escapeHtml(req.origin)}</strong> wants to connect to your wallet.</p>`
        : `<p><strong>${escapeHtml(req.origin)}</strong> requests <code>${escapeHtml(req.method)}</code>.</p>
           <pre class="seed-box">${escapeHtml(JSON.stringify(req.params, null, 2))}</pre>`;
    app.innerHTML = `
      ${brand()}
      <div class="pending-banner"><strong>Approval needed</strong></div>
      <div class="panel stack">
        <h2>${req.type === "connect" ? "Connect" : "Sign request"}</h2>
        ${detail}
        ${errHtml}
        <div class="row">
          <button class="btn btn-danger" data-action="reject" data-id="${escapeHtml(req.id)}">Reject</button>
          <button class="btn btn-primary" data-action="approve" data-id="${escapeHtml(req.id)}">Approve</button>
        </div>
      </div>
    `;
    bind();
    return;
  }

  if (!state || state.locked) {
    view = "unlock";
    render();
    return;
  }

  const network = NETWORK_OPTIONS.find((n) => n.chainId === state!.chainId) ?? NETWORK_OPTIONS[0];

  if (view === "send") {
    app.innerHTML = `
      ${brand()}
      <div class="panel stack">
        <h2>Send ${network.currency.symbol}</h2>
        <p>From ${shortAddress(state.selectedAddress ?? "")} on ${escapeHtml(network.name)}</p>
        <div>
          <label for="to">Recipient address</label>
          <input id="to" placeholder="0x…" spellcheck="false" />
        </div>
        <div>
          <label for="amount">Amount (${network.currency.symbol})</label>
          <input id="amount" type="text" inputmode="decimal" placeholder="0.01" />
        </div>
        ${errHtml}${okHtml}
        <div class="row">
          <button class="btn btn-secondary" data-action="go-home">Cancel</button>
          <button class="btn btn-primary" data-action="send" ${busy ? "disabled" : ""}>Send</button>
        </div>
      </div>
    `;
    bind();
    return;
  }

  if (view === "settings") {
    app.innerHTML = `
      ${brand()}
      <div class="tabs">
        <button class="tab" data-action="go-home">Home</button>
        <button class="tab active">Settings</button>
      </div>
      <div class="panel stack">
        <h2>Network</h2>
        <select id="network">
          ${NETWORK_OPTIONS.map(
            (n) =>
              `<option value="${n.chainId}" ${n.chainId === state!.chainId ? "selected" : ""}>${escapeHtml(n.name)}</option>`
          ).join("")}
        </select>
        <h2>Accounts</h2>
        <div class="list">
          ${state.accounts
            .map(
              (a) => `
            <button class="list-item ${a.address === state!.selectedAddress ? "active" : ""}" data-action="select-account" data-address="${a.address}">
              <span>${escapeHtml(a.name)}<br/><span class="muted">${shortAddress(a.address)}</span></span>
              ${a.address === state!.selectedAddress ? "<span class='muted'>Selected</span>" : ""}
            </button>`
            )
            .join("")}
        </div>
        <button class="btn btn-secondary" data-action="add-account" ${busy ? "disabled" : ""}>Add account</button>
        <h2>Connected sites</h2>
        ${
          state.connectedOrigins.length === 0
            ? `<p class="muted">No sites connected</p>`
            : `<div class="list">${state.connectedOrigins
                .map(
                  (o) => `
              <div class="list-item">
                <span>${escapeHtml(o)}</span>
                <button class="btn btn-ghost" data-action="disconnect" data-origin="${escapeHtml(o)}">Disconnect</button>
              </div>`
                )
                .join("")}</div>`
        }
        ${errHtml}${okHtml}
        <button class="btn btn-danger" data-action="lock">Lock wallet</button>
      </div>
    `;
    bind();
    document.getElementById("network")?.addEventListener("change", async (e) => {
      const chainId = Number((e.target as HTMLSelectElement).value);
      try {
        state = await sendMessage({ type: "SWITCH_NETWORK", chainId });
        success = "Network switched";
        error = "";
        render();
      } catch (err) {
        error = (err as Error).message;
        render();
      }
    });
    return;
  }

  // home
  app.innerHTML = `
    <div class="home-top">
      ${brand().replace('class="brand"', 'class="brand" style="margin:0"')}
      <button class="pill" data-action="go-settings" title="Network & settings">${escapeHtml(network.name)}</button>
    </div>
    ${
      pendingRequests.length
        ? `<div class="pending-banner"><button class="btn btn-ghost" data-action="go-pending">Review ${pendingRequests.length} pending request(s)</button></div>`
        : ""
    }
    <div class="panel">
      <div class="balance">
        <div class="muted">${escapeHtml(state.accounts.find((a) => a.address === state!.selectedAddress)?.name ?? "Account")}</div>
        <div class="balance-amount">${formatBalance(state.balance)} <span style="font-size:1rem">${network.currency.symbol}</span></div>
        <div class="address" data-action="copy-address" title="Copy address">${shortAddress(state.selectedAddress ?? "")}</div>
      </div>
      <div class="actions">
        <button class="btn btn-primary" data-action="go-send">Send</button>
        <button class="btn btn-secondary" data-action="refresh" ${busy ? "disabled" : ""}>Refresh</button>
      </div>
      ${errHtml}${okHtml}
    </div>
    <div class="footer-note">Encrypted locally · EIP-1193 provider injected</div>
  `;
  bind();
}

function bind() {
  app.querySelectorAll("[data-action]").forEach((el) => {
    el.addEventListener("click", () => {
      const action = (el as HTMLElement).dataset.action!;
      void handleAction(action, el as HTMLElement);
    });
  });
}

async function handleAction(action: string, el: HTMLElement) {
  error = "";
  success = "";
  try {
    switch (action) {
      case "go-welcome":
        view = "welcome";
        break;
      case "go-create":
        view = "create";
        break;
      case "go-import":
        view = "import";
        break;
      case "go-home":
        view = "home";
        await refresh();
        return;
      case "go-send":
        view = "send";
        break;
      case "go-settings":
        view = "settings";
        break;
      case "go-pending":
        view = "pending";
        break;
      case "create":
        await onCreate();
        return;
      case "import":
        await onImport();
        return;
      case "backup-done":
        view = "home";
        await refresh();
        return;
      case "unlock":
        await onUnlock();
        return;
      case "send":
        await onSend();
        return;
      case "refresh":
        busy = true;
        render();
        state = await sendMessage({ type: "REFRESH_BALANCE" });
        success = "Balance updated";
        busy = false;
        break;
      case "lock":
        state = await sendMessage({ type: "LOCK" });
        view = "unlock";
        break;
      case "add-account":
        busy = true;
        render();
        state = await sendMessage({ type: "ADD_ACCOUNT" });
        busy = false;
        success = "Account added";
        break;
      case "select-account":
        state = await sendMessage({
          type: "SELECT_ACCOUNT",
          address: el.dataset.address!,
        });
        success = "Account selected";
        break;
      case "disconnect":
        state = await sendMessage({
          type: "DISCONNECT_ORIGIN",
          origin: el.dataset.origin!,
        });
        success = "Site disconnected";
        break;
      case "approve":
        state = await sendMessage({ type: "APPROVE_REQUEST", requestId: el.dataset.id! });
        pendingRequests = await sendMessage({ type: "GET_PENDING" });
        view = pendingRequests.length ? "pending" : "home";
        break;
      case "reject":
        state = await sendMessage({ type: "REJECT_REQUEST", requestId: el.dataset.id! });
        pendingRequests = await sendMessage({ type: "GET_PENDING" });
        view = pendingRequests.length ? "pending" : "home";
        break;
      case "copy-address":
        if (state?.selectedAddress) {
          await navigator.clipboard.writeText(state.selectedAddress);
          success = "Address copied";
        }
        break;
      default:
        break;
    }
  } catch (err) {
    busy = false;
    error = (err as Error).message;
  }
  render();
}

async function onCreate() {
  const password = (document.getElementById("password") as HTMLInputElement).value;
  const password2 = (document.getElementById("password2") as HTMLInputElement).value;
  if (password !== password2) throw new Error("Passwords do not match");
  busy = true;
  render();
  const result = await sendMessage<{ mnemonic: string; state: WalletState & { hasVault: boolean } }>({
    type: "CREATE_WALLET",
    password,
  });
  createdMnemonic = result.mnemonic;
  state = result.state;
  busy = false;
  view = "backup";
  render();
}

async function onImport() {
  const mnemonic = (document.getElementById("mnemonic") as HTMLTextAreaElement).value;
  const password = (document.getElementById("password") as HTMLInputElement).value;
  if (!validateMnemonic(mnemonic)) throw new Error("Invalid recovery phrase");
  busy = true;
  render();
  state = await sendMessage({ type: "IMPORT_WALLET", mnemonic, password });
  busy = false;
  view = "home";
  render();
}

async function onUnlock() {
  const password = (document.getElementById("password") as HTMLInputElement).value;
  busy = true;
  render();
  state = await sendMessage({ type: "UNLOCK", password });
  pendingRequests = await sendMessage({ type: "GET_PENDING" });
  busy = false;
  view = pendingRequests.length ? "pending" : "home";
  render();
}

async function onSend() {
  const to = (document.getElementById("to") as HTMLInputElement).value.trim();
  const amount = (document.getElementById("amount") as HTMLInputElement).value.trim();
  if (!isAddressLike(to)) throw new Error("Enter a valid 0x address");
  if (!amount || Number(amount) <= 0) throw new Error("Enter a valid amount");
  busy = true;
  render();
  const result = await sendMessage<{ hash: string; explorer: string }>({
    type: "SEND_TRANSACTION",
    to,
    valueEth: amount,
  });
  busy = false;
  success = `Sent · ${result.hash.slice(0, 10)}…`;
  view = "home";
  await refresh();
}

function formatBalance(value: string): string {
  const n = Number(value);
  if (!Number.isFinite(n)) return "0";
  if (n === 0) return "0";
  if (n < 0.0001) return n.toExponential(2);
  return n.toLocaleString(undefined, { maximumFractionDigits: 6 });
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

void refresh().catch((err) => {
  error = (err as Error).message;
  view = "welcome";
  render();
});
