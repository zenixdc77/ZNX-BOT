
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

      if (!SELLAUTH_SECRET || !signature) {
        return res.sendStatus(401);
      }

      const expected = crypto
        .createHmac("sha256", SELLAUTH_SECRET)
        .update(req.body)
        .digest("hex");

      const a = Buffer.from(signature, "hex");
      const b = Buffer.from(expected, "hex");

      if (a.length !== b.length ||
          !crypto.timingSafeEqual(a, b)) {
        return res.sendStatus(401);
      }

      const payload = JSON.parse(req.body.toString());

      if (payload.event === "NOTIFICATION.SHOP_INVOICE_PROCESSED") {
        const invoiceId = payload.data?.invoice_id || "Unknown";

        if (!DISCORD_WEBHOOK) {
          return res.sendStatus(500);
        }

        await fetch(DISCORD_WEBHOOK, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            embeds: [{
              title: "🛍️ NEW ORDER COMPLETED",
              description: "A new order was received at ZNX SHOP!",
              color: 0xE02050,
              fields: [
                {
                  name: "Invoice ID",
                  value: String(invoiceId),
                  inline: true
                }
              ],
              footer: { text: "ZNX SHOP • Automatic Sales" }
            }]
          })
        });
      }

      res.sendStatus(200);
    } catch (error) {
      console.error(error);
      res.sendStatus(500);
    }
  }
);

app.listen(PORT, () => {
  console.log("ZNX BOT is online!");
});
