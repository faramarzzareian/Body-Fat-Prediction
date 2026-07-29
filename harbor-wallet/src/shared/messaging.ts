import type { Message, MessageResponse } from "./types";

export async function sendMessage<T = unknown>(message: Message): Promise<T> {
  const response = (await browser.runtime.sendMessage(message)) as MessageResponse;
  if (!response || response.ok === false) {
    throw new Error(response?.error ?? "Request failed");
  }
  return response.data as T;
}
