import fs from "node:fs";
import path from "node:path";
import type { BugReportPayload } from "@centerconsole/sdk";

export interface BugQueueResult {
  status: "sent" | "queued";
  pendingCount: number;
}

/**
 * Persists Beta bug reports locally when offline on LAN and automatically flushes
 * them to the cloud API once connectivity returns.
 */
export class OfflineBugReportQueue {
  private readonly queueFilePath: string;
  private readonly apiBaseUrl: string;
  private flushing = false;

  constructor(userDataDirectory: string, apiBaseUrl: string) {
    this.queueFilePath = path.join(userDataDirectory, "pending_bugs.json");
    this.apiBaseUrl = apiBaseUrl.replace(/\/+$/, "");
  }

  private readQueue(): BugReportPayload[] {
    if (!fs.existsSync(this.queueFilePath)) return [];
    try {
      const parsed = JSON.parse(fs.readFileSync(this.queueFilePath, "utf8"));
      return Array.isArray(parsed) ? (parsed as BugReportPayload[]) : [];
    } catch {
      return [];
    }
  }

  private writeQueue(items: BugReportPayload[]): void {
    fs.mkdirSync(path.dirname(this.queueFilePath), { recursive: true });
    fs.writeFileSync(this.queueFilePath, JSON.stringify(items, null, 2), "utf8");
  }

  private async postReport(report: BugReportPayload): Promise<boolean> {
    if (!this.apiBaseUrl) return false;
    try {
      const response = await fetch(`${this.apiBaseUrl}/bugs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(report),
      });
      return response.ok;
    } catch {
      return false;
    }
  }

  async submit(report: BugReportPayload): Promise<BugQueueResult> {
    const delivered = await this.postReport(report);
    if (delivered) {
      return { status: "sent", pendingCount: this.readQueue().length };
    }
    const queue = this.readQueue();
    queue.push(report);
    this.writeQueue(queue);
    return { status: "queued", pendingCount: queue.length };
  }

  async flush(): Promise<number> {
    if (this.flushing) return 0;
    const queue = this.readQueue();
    if (queue.length === 0) return 0;

    this.flushing = true;
    try {
      const remaining: BugReportPayload[] = [];
      let deliveredCount = 0;
      for (const report of queue) {
        const delivered = await this.postReport(report);
        if (delivered) {
          deliveredCount += 1;
        } else {
          remaining.push(report);
        }
      }
      this.writeQueue(remaining);
      return deliveredCount;
    } finally {
      this.flushing = false;
    }
  }

  clear(): void {
    fs.rmSync(this.queueFilePath, { force: true });
  }
}
