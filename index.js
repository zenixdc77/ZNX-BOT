
const express = require("express");
const crypto = require("crypto");

const app = express();

const PORT = process.env.PORT || 3000;
const DISCORD_WEBHOOK = process.env.DISCORD_WEBHOOK;
const SELLAUTH_SECRET = process.env.SELLAUTH_SECRET;

app.get("/", (req, res) => {
  res.send("ZNX BOT is online!");
});

app.post(
  "/sellauth/webhook",
  express.raw({ type: "application/json" }),
  async (req, res) => {
    try {
      const signature = req.headers["x-signature"];

      if (!signature || !SELLAUTH_SECRET || !DISCORD_WEBHOOK) {
        return res.sendStatus(401);
      }

      const expected = crypto
        .createHmac("sha256", SELLAUTH_SECRET)
        .update(req.body)
        .digest("hex");

      const received = Buffer.from(signature, "hex");
      const correct = Buffer.from(expected, "hex");

      if (
        received.length !== correct.length ||
        !crypto.timingSafeEqual(received, correct)
      ) {
        return res.sendStatus(401);
      }

      const payload = JSON.parse(req.body.toString());
      const data = payload.data || payload;

      const event = String(payload.event || payload.type || "").toLowerCase();

      if (event !== "invoice.completed") {
        return res.sendStatus(200);
      }

      const invoiceId =
        data.invoice_id || data.id || payload.id || "Unknown";

      const items =
        data.items ||
        data.products ||
        data.invoice?.items ||
        [];

      const productText = Array.isArray(items) && items.length
        ? items.map(item => {
            const name =
              item.name ||
              item.product?.name ||
              item.title ||
              "Product";

            const quantity = item.quantity || 1;
            return `• ${name} × ${quantity}`;
          }).join("\n")
        : "Order details unavailable";

      const amount =
        data.total ||
        data.total_amount ||
        data.price ||
        data.amount ||
        data.invoice?.total ||
        "Not provided";

      const payment =
        data.payment_method ||
        data.gateway ||
        data.payment?.method ||
        "Not provided";

      const embed = {
        title: "🛍️ NEW ORDER COMPLETED",
        description: "A new order was completed at **ZNX SHOP**!",
        color: 0xE02050,
        fields: [
          {
            name: "📦 Products",
            value: String(productText).slice(0, 1024),
            inline: false
          },
          {
            name: "💰 Total",
            value: String(amount),
            inline: true
          },
          {
            name: "💳 Payment",
            value: String(payment),
            inline: true
          },
          {
            name: "🧾 Order ID",
            value: String(invoiceId),
            inline: false
          }
        ],
        footer: {
          text: "ZNX SHOP • Automatic Sales"
        },
        timestamp: new Date().toISOString()
      };

      const response = await fetch(DISCORD_WEBHOOK, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ embeds: [embed] })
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
