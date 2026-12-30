import { randomUUID } from "node:crypto";
import { lstatSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";

function scratchDirectory(ctx: ExtensionContext) {
  const id = ctx.sessionManager.getSessionId();
  if (!/^[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?$/i.test(id)) return;
  return join(tmpdir(), "pi", id);
}

// Pi exits when this is the agent's whole reply.
const allClear = "All clear";

function instructions(dir: string, forkedAt?: string) {
  return [
    `Clean up your leftovers from this session, including ${dir}.`,
    // A fork remembers its parent's work as its own and removes the parent's directory.
    forkedAt && `This session forked at ${forkedAt}. Whatever was created before then belongs to the parent session; leave it.`,
    // Without "just", agents add a summary after the word.
    // Without "of yours", they withhold it while other sessions' files remain.
    `When nothing of yours is left, just say "${allClear}". Otherwise tell me what you could not remove.`,
  ].filter(Boolean).join("\n");
}

export default function cleanup(pi: ExtensionAPI) {
  let pending: string | undefined;

  // Pi supplies PI_SESSION_ID to its shell tools. Keep the prompt independent of the session UUID.
  const windows = process.platform === "win32";
  const temp = windows ? "TEMP" : "TMPDIR";
  const variable = windows ? "$env:" : "$";
  const pattern = join(process.env[temp] ? variable + temp : tmpdir(), "pi", variable + "PI_SESSION_ID", "YYYY-MM-DD-task");
  pi.on("before_agent_start", (event) => {
    event.systemPromptOptions.promptGuidelines.push(`Put temporary files in ${pattern}`);
  });

  pi.on("session_start", (_, ctx) => {
    if (ctx.mode !== "tui") return;
    pi.registerCommand("cleanup", {
      description: "Clean up all tasks in this session, then exit Pi on success",
      async handler(args, ctx) {
        if (args.trim()) return ctx.ui.notify("Usage: /cleanup", "warning");
        const dir = scratchDirectory(ctx);
        if (!dir) return ctx.ui.notify("Cannot identify this session's scratch directory.", "error");
        if (pending) return ctx.ui.notify("Cleanup already requested.", "warning");
        pending = randomUUID();
        ctx.ui.notify(ctx.isIdle() ? "Cleaning up before exit." : "Cleanup queued after the current work.", "info");
        const header = ctx.sessionManager.getHeader();
        pi.sendMessage({ customType: "cleanup", details: pending, content: instructions(dir, header?.parentSession && header.timestamp), display: false },
          { triggerTurn: true, deliverAs: "followUp" });
      },
    });
  });

  pi.on("agent_settled", ({ aborted }, ctx) => {
    const request = pending;
    pending = undefined;
    if (!request || aborted || ctx.hasPendingMessages() || ctx.ui.getEditorText()) return;

    // A dropped follow-up, a later request or a replayed transcript must never authorize exit.
    const branch = ctx.sessionManager.getBranch();
    const input = branch.findLast(e => e.type === "custom_message" || (e.type === "message" && e.message.role === "user"));
    if (input?.type !== "custom_message" || input.customType !== "cleanup" || input.details !== request) return;
    const last = branch.findLast(e => e.type === "message" || e.type === "custom_message");
    if (last?.type !== "message") return;
    const reply = last.message;
    if (reply.role !== "assistant" || reply.stopReason !== "stop") return;
    const text = reply.content.filter(b => b.type === "text").map(b => b.text).join("").trim();
    if (text !== allClear) return;

    const dir = scratchDirectory(ctx);
    if (!dir || lstatSync(dir, { throwIfNoEntry: false })) {
      ctx.ui.notify(`Cleanup not verified. Check ${dir ?? "the session directory"}.`, "warning");
      return;
    }
    ctx.shutdown();
  });
}
