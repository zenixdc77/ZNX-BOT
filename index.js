const express = require("express");
const crypto = require("crypto");

const app = express();

const PORT = process.env.PORT || 3000;
const DISCORD_WEBHOOK = process.env.DISCORD_WEBHOOK;
const SELLAUTH_SECRET = process.env.SELLAUTH_SECRET;

const GIF_URL = "https://cdn.discordapp.com/attachments/1579149403111825530/1579308917346017471/standard_25.gif?ex=6b175d8c&is=6b160c0c&hm=c3f750448e78b930bda35e48b5d313042550be841409b93149e2b2bee5eb5346&";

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

  const secret = Buffer.from(
    SELLAUTH_SECRET.slice(6),
    "base64"
  );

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
    ) {
      return true;
    }
  }

  return false;
}

app.post(
  "/sellauth/webhook",
  express.raw({ type: "application/json" }),
  async (req, res) => {
    try {
      if (!verifyWebhook(req)) {
        console.log("Signature verification failed");
        return res.sendStatus(401);
      }

      const payload = JSON.parse(req.body.toString("utf8"));

      if (payload.type === "webhook.test") {
        return res.sendStatus(200);
      }

      if (payload.type !== "invoice.completed") {
        return res.sendStatus(200);
      }

      if (!DISCORD_WEBHOOK) {
        return res.sendStatus(500);
      }

      const invoice = payload.data?.invoice || {};
      const items = Array.isArray(invoice.items)
        ? invoice.items
        : [];

      const productText = items.length
        ? items.map(item => {
            const name =
              item.product?.name ||
              item.custom_name ||
              item.variant?.name ||
              "Product";

            return `🛒 **Product:**\n${name}\n\n⏳ **Quantity:** \`${item.quantity || 1}\``;
          }).join("\n\n")
        : "🛒 **Product:** Order";

      const price = invoice.price ?? invoice.paid ?? "0.00";
      const currency = invoice.currency || "EUR";

      const methodName =
        invoice.payment_method?.name ||
        invoice.gateway ||
        "Unknown";

      const gateway = invoice.gateway || "";

      const method =
        gateway && !methodName.toLowerCase().includes(gateway.toLowerCase())
          ? `${methodName} (${gateway})`
          : methodName;

      const orderId = invoice.id || "Unavailable";

      const description = [
        productText,
        `💸 **Price:** \`${price} ${currency}\``,
        `💳 **Method:** \`${method}\``,
        `\n**Order ID:** ||${orderId}||`
      ].join("\n\n");

      const response = await fetch(DISCORD_WEBHOOK, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          allowed_mentions: { parse: [] },
          embeds: [{
            title: "# NEW ORDER COMPLETED",
            description: description.slice(0, 4000),
            color: 0xE02050,
            image: {
              url: GIF_URL
            },
            footer: {
              text: "ZNX SHOP • SALES"
            },
            timestamp: new Date().toISOString()
          }]
        })
      });

      if (!response.ok) {
        console.error(
          "Discord error:",
          await response.text()
        );
        return res.sendStatus(500);
      }

      console.log("ZNX SHOP sale notification sent!");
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
