/**
 * Content script: injects the inpage provider and bridges page <-> extension.
 */

const INPAGE_ID = "harbor-wallet-inpage";

function injectInpage() {
  if (document.getElementById(INPAGE_ID)) return;
  const script = document.createElement("script");
  script.id = INPAGE_ID;
  script.src = browser.runtime.getURL("inpage.js");
  script.async = false;
  const parent = document.head || document.documentElement;
  parent.insertBefore(script, parent.firstChild);
  script.addEventListener("load", () => script.remove());
}

injectInpage();

type BridgeRequest = {
  target: "harbor-contentscript";
  id: string;
  method: string;
  params?: unknown[];
};

window.addEventListener("message", (event) => {
  if (event.source !== window) return;
  const data = event.data as BridgeRequest | undefined;
  if (!data || data.target !== "harbor-contentscript") return;

  const origin = window.location.origin;
  void browser.runtime
    .sendMessage({
      type: "PROVIDER_REQUEST",
      request: {
        id: data.id,
        origin,
        method: data.method,
        params: data.params,
      },
    })
    .then((response: { ok: boolean; data?: unknown; error?: string }) => {
      window.postMessage(
        {
          target: "harbor-inpage",
          id: data.id,
          ok: response?.ok ?? false,
          result: response?.data,
          error: response?.error,
        },
        "*"
      );
    })
    .catch((error: Error) => {
      window.postMessage(
        {
          target: "harbor-inpage",
          id: data.id,
          ok: false,
          error: error.message,
        },
        "*"
      );
    });
});

browser.runtime.onMessage.addListener((message: { type?: string; event?: string; data?: unknown }) => {
  if (message?.type === "PROVIDER_EVENT") {
    window.postMessage(
      {
        target: "harbor-inpage",
        event: message.event,
        data: message.data,
      },
      "*"
    );
  }
});
