/**
 * Sending messages. No SMS, WhatsApp or email provider is connected yet, so every send is SIMULATED: nothing leaves the server and the
 * result is always a success. When a provider arrives, replace the body of `deliver` for that channel (same arguments, same result shape);
 * the callers do not change.
 */
const CHANNELS = ["sms", "whatsapp", "email"];

/** @returns {Promise<{ok: boolean, simulated: boolean, error?: string}>} */
async function deliver(channel, to, message) {
  if (!CHANNELS.includes(channel)) throw new Error(`Unknown channel ${channel}`);
  void to; void message; // a real provider would send `message` to `to` here
  return { ok: true, simulated: true };
}

module.exports = { CHANNELS, deliver };
