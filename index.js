const express = require("express");
const crypto = require("crypto");

const app = express();

const PORT = process.env.PORT || 3000;
const DISCORD_WEBHOOK = process.env.DISCORD_WEBHOOK;
const SELLAUTH_SECRET = process.env.SELLAUTH_SECRET;

app.get("/", (req, res) => {
  res.send("ZNX BOT is online!");
});

function verifyWebhook(req) {
  const id = req.headers["webhook-id"];
  const timestamp = req.headers["webhook-timestamp"];
  const signatureHeader = req.headers["webhook-signature"];

  if (!id || !timestamp || !signatureHeader || !SELLAUTH_SECRET) {
    return false;
  }

  if (!SELLAUTH_SECRET.startsWith("whsec_")) return false;

  const time = Number(timestamp);
  if (!Number.isInteger(time)) return false;

  if (Math.abs(Date.now() / 1000 - time) > 300) return false;

  const secret = Buffer.from(SELLAUTH_SECRET.slice(6), "base64");
  if (!secret.length) return false;

  const body = req.body.toString("utf8");
  const signedContent = `${id}.${timestamp}.${body}`;

  const expected = crypto
    .createHmac("sha256", secret)
    .update(signedContent)
    .digest("base64");

  for (const entry of signatureHeader.split(/\s+/)) {
    const [version, signature] = entry.split(",", 2);
    if (version !== "v1" || !signature) continue;

    const received = Buffer.from(signature);
    const correct = Buffer.from(expected);

    if (
      received.length === correct.length &&
      crypto.timingSafeEqual(received, correct)
    ) return true;
  }

  return false;
}

app.post(
  "/sellauth/webhook",
  express.raw({ type: "application/json" }),
  async (req, res) => {
    try {
      if (!verifyWebhook(req)) {
        console.log("Webhook signature verification failed");
        return res.sendStatus(401);
      }

      const payload = JSON.parse(req.body.toString("utf8"));

      console.log("Verified event:", payload.type);

      if (payload.type === "webhook.test") {
        return res.sendStatus(200);
      }

      if (payload.type !== "invoice.completed") {
        return res.sendStatus(200);
      }

      if (!DISCORD_WEBHOOK) return res.sendStatus(500);

      const data = payload.data || {};
      const invoiceId =
        data.invoice_id || data.invoice?.id || data.id || "Unavailable";

      const items = data.items || data.products || [];

      const productText =
        Array.isArray(items) && items.length
          ? items.map(item => {
              const name =
                item.name || item.product?.name || item.title || "Product";
              return `• ${name} × ${item.quantity || 1}`;
            }).join("\n")
          : "Order received";

      const fields = [
        {
          name: "📦 Products",
          value: String(productText).slice(0, 1024),
          inline: false
        },
        {
          name: "🧾 Order ID",
          value: String(invoiceId),
          inline: false
        }
      ];

      const amount = data.total || data.amount || data.price;
      const payment =
        data.payment_method || data.gateway || data.payment?.method;

      if (amount !== undefined) {
        fields.push({
          name: "💰 Total",
          value: String(amount),
          inline: true
        });
      }

      if (payment) {
        fields.push({
          name: "💳 Payment",
          value: String(payment),
          inline: true
        });
      }

      const response = await fetch(DISCORD_WEBHOOK, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          embeds: [{
            title: "🛍️ NEW ORDER COMPLETED",
            description: "A new order was completed at **ZNX SHOP**!",
            color: 0xE02050,
            fields,
            footer: { text: "ZNX SHOP • Automatic Sales" },
            timestamp: new Date().toISOString()
          }]
        })
      });

      if (!response.ok) {
        console.error("Discord error:", await response.text());
        return res.sendStatus(500);
      }

      return res.sendStatus(200);
    } catch (error) {
      console.error("Webhook error:", error);
      return res.sendStatus(500);
    }
  }
);

app.listen(PORT, () => {
  console.log("ZNX BOT is online!");
});
