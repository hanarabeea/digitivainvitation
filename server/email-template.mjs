// Builds the RSVP email (subject + plain text + HTML).
// Email clients ignore most modern CSS, so this uses tables and inline styles only.

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// Invitation palette (same as the website).
const WINE = "#6B1F2A";
const MUTED = "#8a817c";
const CREAM = "#EDE6DF";
const PAPER = "#FBF8F4";
const INK = "#2E2523";
const LINE = "#e6dccf";
const SERIF = "Georgia, 'Times New Roman', serif";

const formatDate = (date) =>
  new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeStyle: "short", timeZone: "Africa/Cairo" }).format(date);

const row = (label, valueHtml) => `
  <tr>
    <td style="padding:14px 0;border-bottom:1px solid ${LINE};width:38%;vertical-align:top;font:12px ${SERIF};letter-spacing:1.5px;text-transform:uppercase;color:${MUTED};">${label}</td>
    <td dir="auto" style="padding:14px 0;border-bottom:1px solid ${LINE};vertical-align:top;font:16px ${SERIF};color:${INK};">${valueHtml}</td>
  </tr>`;

const dash = `<span style="color:#b3aaa4;">—</span>`;
const orDash = (v) => (v ? escapeHtml(v).replace(/\n/g, "<br>") : dash);

export const buildRsvpEmail = ({
  name, attending, guests, side, guestNames, dietary, phone, email, message, siteUrl, receivedAt = new Date(),
}) => {
  const yes = attending === "Yes";
  const when = formatDate(receivedAt);

  // Subjects are plain-text headers: keep them on one line (no header injection).
  const subjectName = name.replace(/\s+/g, " ");
  const subject = yes
    ? `RSVP · ${subjectName} · Attending${guests > 1 ? ` (${guests} guests)` : ""}`
    : `RSVP · ${subjectName} · Can't attend`;

  const badge = yes
    ? `<span style="display:inline-block;padding:6px 14px;border-radius:999px;background:#e3ead8;color:#2f5a2a;font:bold 13px ${SERIF};">✓ Will attend</span>`
    : `<span style="display:inline-block;padding:6px 14px;border-radius:999px;background:#f3dcd7;color:#8a3a2e;font:bold 13px ${SERIF};">✕ Can't attend</span>`;

  const messageBlock = message
    ? `<div dir="auto" style="margin-top:2px;padding:14px 16px;background:${CREAM};border-left:3px solid ${WINE};border-radius:4px;font:16px/1.6 ${SERIF};color:${INK};">${escapeHtml(message).replace(/\n/g, "<br>")}</div>`
    : dash;

  const phoneHtml = phone ? `<a href="tel:${escapeHtml(phone.replace(/[^\d+]/g, ""))}" style="color:${WINE};text-decoration:none;">${escapeHtml(phone)}</a>` : dash;
  const emailHtml = email ? `<a href="mailto:${escapeHtml(email)}" style="color:${WINE};">${escapeHtml(email)}</a>` : dash;
  const sideLabel = { Bride: "The bride", Groom: "The groom", Both: "Both" }[side] || side;

  const html = `<!doctype html>
<html>
<body style="margin:0;padding:0;background:${CREAM};">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(subject)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${CREAM};padding:28px 12px;">
    <tr><td align="center">
      <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;">
        <tr>
          <td style="background:${WINE};border-radius:14px 14px 0 0;padding:30px 28px;text-align:center;">
            <div style="font:12px ${SERIF};letter-spacing:3px;text-transform:uppercase;color:#e7cfd2;">New RSVP</div>
            <div style="margin-top:8px;font:italic 30px ${SERIF};color:#ffffff;">Wael &amp; Mai</div>
          </td>
        </tr>
        <tr>
          <td style="background:${PAPER};border-radius:0 0 14px 14px;padding:28px;">
            <div dir="auto" style="font:26px ${SERIF};color:${INK};">${escapeHtml(name)}</div>
            <div style="margin-top:12px;">${badge}</div>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:20px;border-top:1px solid ${LINE};">
              ${yes ? row("Guests", `${guests} ${guests === 1 ? "person" : "people"}`) : ""}
              ${yes && guests > 1 ? row("Guest names", orDash(guestNames)) : ""}
              ${yes ? row("Guest of", sideLabel ? escapeHtml(sideLabel) : dash) : ""}
              ${yes ? row("Dietary", orDash(dietary)) : ""}
              ${row("Phone", phoneHtml)}
              ${row("Email", emailHtml)}
              ${row("Message", messageBlock)}
              ${row("Received", escapeHtml(when))}
            </table>
          </td>
        </tr>
        <tr>
          <td style="padding:16px 8px;text-align:center;font:12px ${SERIF};color:#8b8772;">
            Sent automatically from your Katb Ketab website${siteUrl ? ` · <a href="${escapeHtml(siteUrl)}" style="color:${WINE};">${escapeHtml(siteUrl)}</a>` : ""}
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  const text = [
    "New RSVP - Wael & Mai",
    "",
    `Name: ${name}`,
    `Attending: ${yes ? "Yes" : "No"}`,
    ...(yes ? [`Guests: ${guests}`] : []),
    ...(yes && guests > 1 ? [`Guest names: ${guestNames || "-"}`] : []),
    ...(yes ? [`Guest of: ${sideLabel || "-"}`, `Dietary: ${dietary || "-"}`] : []),
    `Phone: ${phone || "-"}`,
    `Email: ${email || "-"}`,
    `Message: ${message || "-"}`,
    `Received: ${when}`,
    ...(siteUrl ? ["", siteUrl] : []),
  ].join("\n");

  return { subject, html, text };
};
