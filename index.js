const express = require("express");
const crypto = require("crypto");
const {
  Client,
  GatewayIntentBits,
  Events,
  REST,
  Routes,
  SlashCommandBuilder,
  EmbedBuilder
} = require("discord.js");

const app = express();

const PORT = process.env.PORT || 3000;
const DISCORD_WEBHOOK = process.env.DISCORD_WEBHOOK;
const DISCORD_BOT_TOKEN = process.env.DISCORD_BOT_TOKEN;
const SELLAUTH_SECRET = process.env.SELLAUTH_SECRET;
const SELLAUTH_API_KEY = process.env.SELLAUTH_API_KEY;

const SHOP_ID = 285769;
const WEBSITE_URL = "https://znx-shop.mysellauth.com/";

const FEEDBACK_GIF_URL = "https://cdn.discordapp.com/attachments/1510707281770188936/1579317306650132500/standard_25.gif?ex=6b17655c&is=6b1613dc&hm=2496dd3cb9925feb587973928f878fbba62824e0fb43cf7d3240f159eec92e50&";

const SALES_GIF_URL = "https://cdn.discordapp.com/attachments/1510707281770188936/1579317306650132500/standard_25.gif?ex=6b1ea59c&is=6b1d541c&hm=247706eb518d3ee249c8aae493f9cd66d961fb510d6d9ac27262b349a0c90d2f&";

// DISCORD BOT
const client = new Client({
  intents: [GatewayIntentBits.Guilds]
});

const commands = [
  new SlashCommandBuilder()
    .setName("ping")
    .setDescription("Check if ZNX BOT is online"),

  new SlashCommandBuilder()
    .setName("help")
    .setDescription("Show ZNX BOT commands")
].map(command => command.toJSON());

client.once(Events.ClientReady, async readyClient => {
  console.log(`ZNX BOT logged in as ${readyClient.user.tag}`);

  try {
    const rest = new REST({ version: "10" })
      .setToken(DISCORD_BOT_TOKEN);

    await rest.put(
      Routes.applicationCommands(readyClient.user.id),
      { body: commands }
    );

    console.log("ZNX BOT slash commands registered!");
  } catch (error) {
    console.error("Command registration error:", error.message);
  }
});

client.on(Events.InteractionCreate, async interaction => {
  if (!interaction.isChatInputCommand()) return;

  try {
    if (interaction.commandName === "ping") {
      await interaction.reply({
        content: "🏓 **ZNX BOT is online!** ❤️",
        ephemeral: true
      });
    }

    if (interaction.commandName === "help") {
      const embed = new EmbedBuilder()
        .setColor(0xE02050)
        .setTitle("🤖 ZNX BOT • Commands")
        .setDescription("Welcome to ZNX SHOP automation!")
        .addFields(
          {
            name: "🏓 /ping",
            value: "Check if the bot is online."
          },
          {
            name: "📖 /help",
            value: "Show this command list."
          }
        )
        .setFooter({ text: "ZNX SHOP • PREMIUM AUTOMATION" });

      await interaction.reply({
        embeds: [embed],
        ephemeral: true
      });
    }
  } catch (error) {
    console.error("Command error:", error.message);

    if (!interaction.replied) {
      await interaction.reply({
        content: "Something went wrong. Please try again.",
        ephemeral: true
      });
    }
  }
});

// WEBSITE STATUS
app.get("/", (req, res) => {
  res.send("ZNX BOT is online!");
});

// SELLAUTH WEBHOOK SECURITY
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

// SEND DISCORD WEBHOOK MESSAGE
async function sendToDiscord(message) {
  if (!DISCORD_WEBHOOK) {
    throw new Error("DISCORD_WEBHOOK is missing");
  }

  const response = await fetch(DISCORD_WEBHOOK, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(message)
  });

  if (!response.ok) {
    console.error("Discord error:", response.status);
    throw new Error("Discord message failed");
  }
}

// FEEDBACK NOTIFICATION
async function sendFeedbackNotification(feedbackId) {
  if (!SELLAUTH_API_KEY) {
    throw new Error("SELLAUTH_API_KEY is missing");
  }

  const apiResponse = await fetch(
    `https://api.sellauth.com/v1/shops/${SHOP_ID}/feedbacks/${feedbackId}`,
    {
      method: "GET",
      headers: {
        "Authorization": `Bearer ${SELLAUTH_API_KEY}`,
        "Accept": "application/json"
      }
    }
  );

  if (!apiResponse.ok) {
    console.error("SellAuth feedback API error:", apiResponse.status);
    throw new Error("Could not retrieve feedback");
  }

  const result = await apiResponse.json();
  const feedback = result.feedback || {};

  const comment = String(feedback.message || "No comment provided")
    .replace(/@/g, "@\u200b")
    .replace(/`/g, "'")
    .slice(0, 1000);

  const rating = Math.max(
    0,
    Math.min(5, Number(feedback.rating || 0))
  );

  const stars = "⭐".repeat(rating) || "No rating";

  const date = feedback.created_at
    ? new Date(feedback.created_at).toLocaleString("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
        timeZone: "Europe/Berlin"
      })
    : "Unavailable";

  const description = [
    "A new feedback has been received for ZNX SHOP",
    "Thank you for your feedback! ❤️",
    "",
    "📝 **Comment:**",
    `\`${comment}\``,
    "",
    "⚡ **Rating:**",
    `\`${stars}\``,
    "",
    "📆 **Date:**",
    `\`${date}\``,
    "",
    `🆔 **Feedback ID:** ||${feedback.id || feedbackId}||`
  ].join("\n");

  await sendToDiscord({
    allowed_mentions: { parse: [] },
    embeds: [{
      title: "💬 New Feedback Received",
      description: description.slice(0, 4000),
      color: 0xE02050,
      image: { url: FEEDBACK_GIF_URL },
      footer: { text: "ZNX SHOP • FEEDBACK" },
      timestamp: new Date().toISOString()
    }],
    components: [{
      type: 1,
      components: [{
        type: 2,
        style: 5,
        label: "🌐 Visit our Website",
        url: WEBSITE_URL
      }]
    }]
  });

  console.log("ZNX SHOP feedback notification sent!");
}

// ORDER NOTIFICATION
async function sendOrderNotification(payload) {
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

        const qty = Number(item.quantity || 1);

        return `<a:emoji_5:1581397438944776332> (\`${qty}x\` ${name})`;
      }).join("\n")
    : "<a:emoji_5:1581397438944776332> (\`1x\` Product)";

  const quantity = items.reduce(
    (sum, item) => sum + Number(item.quantity || 1),
    0
  );

  const price = invoice.price ?? invoice.paid ?? "0.00";
  const currency = invoice.currency || "EUR";

  const methodName =
    invoice.payment_method?.name ||
    invoice.gateway ||
    "Unknown";

  const gateway = invoice.gateway || "";

  const method =
    gateway &&
    !methodName.toLowerCase().includes(gateway.toLowerCase())
      ? `${methodName} (${gateway})`
      : methodName;

  const orderId = invoice.id || "Unavailable";

  const description = [
    "# <a:emoji_2:1581396256222355456> NEW ORDER COMPLETED",
    "━━━━━━━━━━━━━━━━━━━━",
    "**Product:**",
    productText,
    "",
    "<:emoji_10:1581405621536694313> **Quantity:** `" + quantity + "`",
    "<a:emoji_11:1581405642009350285> **Price:** `" + price + " " + currency + "`",
    "<a:emoji_10:1581403249569960007> **Method:** `" + method + "`",
    "",
    "<a:emoji_12:1581406447563051169> **Order ID:** ||" + orderId + "||"
  ].join("\n");

  await sendToDiscord({
    allowed_mentions: { parse: [] },
    embeds: [{
      description: description.slice(0, 4000),
      color: 0xE02050,
      image: { url: SALES_GIF_URL },
      footer: { text: "ZNX SHOP • SALES" },
      timestamp: new Date().toISOString()
    }]
  });

  console.log("ZNX SHOP sale notification sent!");
}

// SELLAUTH WEBHOOK ENDPOINT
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
      const event = payload.type || payload.event;

      if (event === "webhook.test") {
        return res.sendStatus(200);
      }

      if (!DISCORD_WEBHOOK) {
        return res.sendStatus(500);
      }

      if (event === "invoice.completed") {
        await sendOrderNotification(payload);
        return res.sendStatus(200);
      }

      if (event === "feedback.created") {
        const feedbackId =
          payload.data?.id ||
          payload.data?.feedback_id ||
          payload.data?.feedback?.id;

        if (!feedbackId) {
          console.error("Feedback ID missing from webhook");
          return res.sendStatus(400);
        }

        await sendFeedbackNotification(feedbackId);
        return res.sendStatus(200);
      }

      console.log("Ignored event:", event);
      return res.sendStatus(200);

    } catch (error) {
      console.error("Webhook error:", error.message);
      return res.sendStatus(500);
    }
  }
);

// START SERVER
app.listen(PORT, () => {
  console.log("ZNX BOT web server is online!");
});

// START DISCORD BOT
if (DISCORD_BOT_TOKEN) {
  client.login(DISCORD_BOT_TOKEN).catch(error => {
    console.error("Discord login failed:", error.message);
  });
} else {
  console.error("DISCORD_BOT_TOKEN is missing!");
}

