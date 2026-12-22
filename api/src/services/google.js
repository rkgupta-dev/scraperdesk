// "Sign in with Google": the page gets an ID token from Google Identity
// Services and sends it here. google-auth-library checks Google's signature,
// the audience (our GOOGLE_CLIENT_ID; several allowed, comma-separated), the
// expiry and the issuer. Same approach as scraperAI's backend.
const { OAuth2Client } = require("google-auth-library");

let client;

const clientIds = () =>
  String(process.env.GOOGLE_CLIENT_ID || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

const isConfigured = () => clientIds().length > 0;

// → { sub, email, emailVerified, name } or throws
async function verifyCredential(credential) {
  client = client || new OAuth2Client();
  const ticket = await client.verifyIdToken({ idToken: credential, audience: clientIds() });
  const p = ticket.getPayload() || {};
  return {
    sub: String(p.sub || ""),
    email: String(p.email || "").trim().toLowerCase(),
    emailVerified: p.email_verified === true,
    name: p.name || "",
  };
}

module.exports = { clientIds, isConfigured, verifyCredential };
