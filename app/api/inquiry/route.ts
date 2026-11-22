import nodemailer from "nodemailer";

export const runtime = "nodejs";

const MAX = { name: 80, email: 120, phone: 30, organization: 120, interest: 60, message: 4000 };

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function field(v: unknown, max: number) {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

function transporter() {
  const user = process.env.EMAIL_USER;
  const pass = process.env.EMAIL_PASS;
  if (!user || !pass) return null;

  const timeouts = { connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 15_000 };
  const host = process.env.EMAIL_HOST;
  if (host) {
    const port = Number(process.env.EMAIL_PORT ?? 465);
    return nodemailer.createTransport({ host, port, secure: port === 465, auth: { user, pass }, ...timeouts });
  }
  return nodemailer.createTransport({ service: "gmail", auth: { user, pass }, ...timeouts });
}

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid request." }, { status: 400 });
  }

  // Honeypot: real visitors never fill this hidden field.
  if (field(body.website, 200)) return Response.json({ success: true });

  const first = field(body.first_name, MAX.name);
  const last = field(body.last_name, MAX.name);
  const email = field(body.email, MAX.email);
  const phone = field(body.phone, MAX.phone);
  const organization = field(body.organization, MAX.organization) || "—";
  const interest = field(body.interest, MAX.interest);
  const message = field(body.message, MAX.message) || "—";

  if (!first || !last || !phone || !interest || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return Response.json({ error: "Please fill in all required fields." }, { status: 400 });
  }

  const mailer = transporter();
  if (!mailer) {
    console.error("Email is not configured: set EMAIL_USER and EMAIL_PASS.");
    return Response.json({ error: "Email service is not configured." }, { status: 500 });
  }

  const row = (label: string, value: string, shaded = false) =>
    `<tr${shaded ? ' style="background:#f9f9f9;"' : ""}><td style="padding:8px;font-weight:bold;width:180px;vertical-align:top;">${label}</td><td style="padding:8px;">${value}</td></tr>`;

  try {
    await mailer.sendMail({
      from: `"Future Labs Africa Website" <${process.env.EMAIL_USER}>`,
      to: process.env.EMAIL_TO || process.env.EMAIL_USER,
      replyTo: email,
      subject: `New Inquiry: ${interest} — ${first} ${last}`,
      html: `
        <h2 style="color:#2c3e50;">New Enrollment / Inquiry Form Submission</h2>
        <table style="border-collapse:collapse;width:100%;font-family:sans-serif;font-size:15px;">
          ${row("First Name", esc(first))}
          ${row("Last Name", esc(last), true)}
          ${row("Email", `<a href="mailto:${esc(email)}">${esc(email)}</a>`)}
          ${row("Phone", esc(phone), true)}
          ${row("Organization", esc(organization))}
          ${row("Interested In", esc(interest), true)}
          ${row("Message", esc(message).replace(/\n/g, "<br>"))}
        </table>`,
    });
    return Response.json({ success: true });
  } catch (err) {
    console.error("Failed to send inquiry email:", err);
    return Response.json({ error: "Failed to send email. Please try again." }, { status: 500 });
  }
}
