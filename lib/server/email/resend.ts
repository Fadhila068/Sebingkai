import { Resend } from "resend";

export interface SendStripEmailInput {
  to: string;
  caption?: string;
  downloadUrl: string;
}

export interface SendEmailResult {
  id: string;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function isEmailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim() && process.env.EMAIL_FROM?.trim());
}

export async function sendStripEmailWithResend(
  input: SendStripEmailInput,
): Promise<SendEmailResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();
  if (!apiKey || !from) {
    throw new Error("EMAIL_NOT_CONFIGURED");
  }

  const resend = new Resend(apiKey);
  const safeCaption = input.caption ? escapeHtml(input.caption) : null;
  const safeUrl = escapeHtml(input.downloadUrl);

  const html = `
    <div style="font-family: Georgia, serif; background: #f4ebdd; color: #2b211c; padding: 32px; border-radius: 8px;">
      <p style="font-family: monospace; font-size: 11px; letter-spacing: 0.14em; color: #b5372d; margin: 0 0 8px;">PHOTO/BOOTH</p>
      <h1 style="font-size: 28px; margin: 0 0 12px;">Your photo strip is ready.</h1>
      ${safeCaption ? `<p style="font-style: italic; font-size: 18px; margin: 0 0 20px;">“${safeCaption}”</p>` : ""}
      <p style="font-family: sans-serif; font-size: 14px; line-height: 1.6; margin: 0 0 24px;">
        Download your strip using the private link below. For your privacy, stored photos are automatically deleted after 30 days.
      </p>
      <a href="${safeUrl}" style="display: inline-block; background: #b5372d; color: #fff9ee; padding: 12px 24px; border-radius: 6px; text-decoration: none; font-family: monospace; font-weight: bold; font-size: 13px;">
        DOWNLOAD YOUR STRIP
      </a>
    </div>
  `.trim();

  const text = [
    "Your photo/booth strip is ready.",
    input.caption ? `Caption: "${input.caption}"` : "",
    `Download your strip: ${input.downloadUrl}`,
    "For your privacy, stored photos are automatically deleted after 30 days.",
  ]
    .filter(Boolean)
    .join("\n\n");

  const { data, error } = await resend.emails.send({
    from,
    to: input.to,
    subject: "Your photo/booth strip is ready",
    html,
    text,
  });

  if (error || !data?.id) {
    throw new Error(error?.message || "Resend failed to send email.");
  }

  return { id: data.id };
}

export async function sendWithRetry<T>(
  operation: () => Promise<T>,
  options: { maxAttempts?: number; baseDelayMs?: number } = {},
): Promise<{ ok: true; result: T; attempts: number } | { ok: false; error: Error; attempts: number }> {
  const maxAttempts = options.maxAttempts ?? 3;
  const baseDelayMs = options.baseDelayMs ?? 200;
  let lastError = new Error("Unknown email error");

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const result = await operation();
      return { ok: true, result, attempts: attempt };
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      if (lastError.message === "EMAIL_NOT_CONFIGURED") {
        return { ok: false, error: lastError, attempts: attempt };
      }
      if (attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, baseDelayMs * attempt));
      }
    }
  }

  return { ok: false, error: lastError, attempts: maxAttempts };
}
