/// <reference path="./window.d.ts" />

/**
 * In-page EIP-1193 provider injected into web pages as window.ethereum.
 */

type RequestArgs = { method: string; params?: unknown[] };

type Pending = {
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
};

const pending = new Map<string, Pending>();
const listeners = new Map<string, Set<(...args: unknown[]) => void>>();

function uuid() {
  return crypto.randomUUID();
}

function request(args: RequestArgs): Promise<unknown> {
  const id = uuid();
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    window.postMessage(
      {
        target: "harbor-contentscript",
        id,
        method: args.method,
        params: args.params ?? [],
      },
      "*"
    );
  });
}

window.addEventListener("message", (event) => {
  if (event.source !== window) return;
  const data = event.data as {
    target?: string;
    id?: string;
    ok?: boolean;
    result?: unknown;
    error?: string;
    event?: string;
    data?: unknown;
  };
  if (!data || data.target !== "harbor-inpage") return;

  if (data.event) {
    const set = listeners.get(data.event);
    if (set) {
      for (const cb of set) cb(data.data);
    }
    return;
  }

  if (!data.id) return;
  const entry = pending.get(data.id);
  if (!entry) return;
  pending.delete(data.id);
  if (data.ok) entry.resolve(data.result);
  else {
    const err = new Error(data.error ?? "Request failed") as Error & { code?: number };
    err.code = 4001;
    entry.reject(err);
  }
});

const provider = {
  isHarbor: true,
  isMetaMask: true,
  providers: [] as unknown[],
  request,
  enable: () => request({ method: "eth_requestAccounts" }),
  send: (methodOrPayload: string | RequestArgs, params?: unknown[]) => {
    if (typeof methodOrPayload === "string") {
      return request({ method: methodOrPayload, params });
    }
    return request(methodOrPayload);
  },
  sendAsync: (
    payload: { id: number; method: string; params?: unknown[] },
    callback: (err: Error | null, result?: unknown) => void
  ) => {
    request({ method: payload.method, params: payload.params })
      .then((result) => callback(null, { id: payload.id, jsonrpc: "2.0", result }))
      .catch((err: Error) => callback(err));
  },
  on(event: string, cb: (...args: unknown[]) => void) {
    if (!listeners.has(event)) listeners.set(event, new Set());
    listeners.get(event)!.add(cb);
    return provider;
  },
  removeListener(event: string, cb: (...args: unknown[]) => void) {
    listeners.get(event)?.delete(cb);
    return provider;
  },
  removeAllListeners(event?: string) {
    if (event) listeners.delete(event);
    else listeners.clear();
    return provider;
  },
};

provider.providers = [provider];

function announce() {
  window.harbor = provider;
  if (!window.ethereum) {
    window.ethereum = provider;
  } else {
    const existing = window.ethereum as typeof provider & { providers?: unknown[] };
    if (Array.isArray(existing.providers)) {
      existing.providers.push(provider);
    } else {
      window.ethereum = provider;
    }
  }
  window.dispatchEvent(new Event("ethereum#initialized"));
}

announce();

export {};
