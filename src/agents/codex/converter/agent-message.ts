import type {
  ResponsesAgentMessageContentPart,
  ResponsesAgentMessageInput,
} from "./types";

export function isAgentMessageItem(
  item: unknown,
): item is ResponsesAgentMessageInput {
  return (
    Boolean(item) &&
    typeof item === "object" &&
    !Array.isArray(item) &&
    (item as { type?: unknown }).type === "agent_message"
  );
}

/**
 * Format a Codex MultiAgentV2 `type: "agent_message"` item into plain text
 * suitable for a `role: "user"` message on models/endpoints that do not
 * natively understand `agent_message` items (e.g. Gemini ChatCompletions or
 * non-OpenAI Responses models like MAI-Code).
 */
export function formatAgentMessageItem(
  item: Pick<ResponsesAgentMessageInput, "author" | "recipient" | "content">,
): string | null {
  const body = stringifyAgentMessageContent(item.content).trim();
  const author = typeof item.author === "string" ? item.author.trim() : "";
  const recipient =
    typeof item.recipient === "string" ? item.recipient.trim() : "";

  if (!body && !author && !recipient) {
    return null;
  }

  // Codex MultiAgentV2 plaintext inter-agent messages already carry structured
  // headers like "Message Type: ...\nTask name: ...\nSender: ...\nPayload:".
  if (
    body &&
    /(?:^|\n)Sender:\s*/.test(body) &&
    /(?:^|\n)Payload:\s*/.test(body)
  ) {
    return body;
  }

  const headerParts: string[] = [];
  if (author) headerParts.push(`from=${author}`);
  if (recipient) headerParts.push(`to=${recipient}`);
  const header =
    headerParts.length > 0
      ? `[Agent message (${headerParts.join(", ")})]`
      : "[Agent message]";

  return body ? `${header}\n${body}` : header;
}

function stringifyAgentMessageContent(
  content: string | ResponsesAgentMessageContentPart[] | undefined,
): string {
  if (content === undefined || content === null) return "";
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";

  const parts: string[] = [];
  for (const part of content) {
    if (typeof part === "string") {
      if (part) parts.push(part);
      continue;
    }
    if (!part || typeof part !== "object") continue;
    switch (part.type) {
      case "input_text":
      case "output_text":
      case "text":
        if (typeof part.text === "string" && part.text) {
          parts.push(part.text);
        }
        break;
      case "encrypted_content":
        // In Codex MultiAgentV2, subagent NEW_TASK payloads are placed inside
        // an `encrypted_content` part whose `encrypted_content` field holds the
        // actual plaintext task text (not opaque ciphertext). Preserve it.
        if (typeof part.encrypted_content === "string" && part.encrypted_content) {
          parts.push(part.encrypted_content);
        }
        break;
      default:
        break;
    }
  }
  return joinAgentMessageParts(parts);
}

function joinAgentMessageParts(parts: string[]): string {
  let out = "";
  for (const part of parts) {
    if (!part) continue;
    if (!out) {
      out = part;
    } else if (out.endsWith("\n") || part.startsWith("\n")) {
      out += part;
    } else {
      out += `\n${part}`;
    }
  }
  return out;
}
