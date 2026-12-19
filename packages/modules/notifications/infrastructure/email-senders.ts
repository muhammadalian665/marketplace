import type { EmailSender } from "../application/ports.js";

/** Postmark transactional email (SAD: email provider). */
export class PostmarkEmailSender implements EmailSender {
  constructor(private readonly token: string, private readonly from: string) {}

  async send(m: { to: string; subject: string; text: string; idempotencyKey: string }): Promise<string> {
    const res = await fetch("https://api.postmarkapp.com/email", {
      method: "POST",
      headers: { accept: "application/json", "content-type": "application/json", "x-postmark-server-token": this.token },
      body: JSON.stringify({ From: this.from, To: m.to, Subject: m.subject, TextBody: m.text, MessageStream: "outbound", Metadata: { key: m.idempotencyKey } }),
    });
    if (!res.ok) throw new Error(`Postmark answered ${res.status}`);
    return ((await res.json()) as { MessageID: string }).MessageID;
  }
}

/** Local and test: keeps the last emails in memory and never contacts a provider. */
export class LocalEmailSender implements EmailSender {
  readonly sent: { to: string; subject: string; text: string }[] = [];

  async send(m: { to: string; subject: string; text: string; idempotencyKey: string }): Promise<string> {
    this.sent.push({ to: m.to, subject: m.subject, text: m.text });
    if (this.sent.length > 200) this.sent.shift();
    return `local-${m.idempotencyKey}`;
  }
}
