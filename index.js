const express = require("express");
const crypto = require("crypto");

const {
  Client,
  GatewayIntentBits,
  Events,
  REST,
  Routes,
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ChannelType,
  PermissionFlagsBits
} = require("discord.js");

const app = express();

const PORT = process.env.PORT || 3000;
const DISCORD_WEBHOOK = process.env.DISCORD_WEBHOOK;
const DISCORD_BOT_TOKEN = process.env.DISCORD_BOT_TOKEN;
const SELLAUTH_SECRET = process.env.SELLAUTH_SECRET;
const SELLAUTH_API_KEY = process.env.SELLAUTH_API_KEY;

const SHOP_ID = 285769;
const WEBSITE_URL = "https://znx-shop.mysellauth.com/";

const STAFF_ROLE_ID = "1579160748146561204";
const FEEDBACK_CHANNEL_ID = "1579151571621781504";
const TICKET_PANEL_CHANNEL_ID = "1579152230085300294";
const TICKET_CATEGORY_NAME = "🎫 TICKETS";

const GIF_URL = "https://cdn.discordapp.com/attachments/1510707281770188936/1579317306650132500/standard_25.gif?ex=6b17655c&is=6b1613dc&hm=2496dd3cb9925feb587973928f878fbba62824e0fb43cf7d3240f159eec92e50&";

const client = new Client({
  intents: [GatewayIntentBits.Guilds]
});

// ================================
// SLASH COMMANDS
// ================================

const commands = [
  new SlashCommandBuilder()
    .setName("ping")
    .setDescription("Check if ZNX BOT is online"),

  new SlashCommandBuilder()
    .setName("help")
    .setDescription("Show ZNX BOT commands"),

  new SlashCommandBuilder()
    .setName("ticket")
    .setDescription("Send the ZNX SHOP ticket panel"),

  new SlashCommandBuilder()
    .setName("close")
    .setDescription("Close this ticket"),

  new SlashCommandBuilder()
    .setName("rename")
    .setDescription("Rename this ticket")
    .addStringOption(option =>
      option
        .setName("name")
        .setDescription("New ticket channel name")
        .setRequired(true)
        .setMaxLength(80)
    )
].map(command => command.toJSON());

// ================================
// HELPERS
// ================================

function isStaff(member) {
  return member?.roles?.cache?.has(STAFF_ROLE_ID);
}

function safeName(value) {
  return String(value)
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 70) || "ticket";
}

async function getTicketCategory(guild) {
  let category = guild.channels.cache.find(
    channel =>
      channel.type === ChannelType.GuildCategory &&
      channel.name === TICKET_CATEGORY_NAME
  );

  if (!category) {
    category = await guild.channels.create({
      name: TICKET_CATEGORY_NAME,
      type: ChannelType.GuildCategory,
      permissionOverwrites: [
        {
          id: guild.id,
          deny: [PermissionFlagsBits.ViewChannel]
        },
        {
          id: STAFF_ROLE_ID,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory
          ]
        },
        {
          id: client.user.id,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ManageChannels,
            PermissionFlagsBits.ReadMessageHistory
          ]
        }
      ]
    });
  }

  return category;
}

// ================================
// TICKET PANEL
// ================================

async function sendTicketPanel(guild) {
  const panelChannel = await guild.channels.fetch(
    TICKET_PANEL_CHANNEL_ID
  );

  if (!panelChannel || !panelChannel.isTextBased()) {
    throw new Error("Ticket panel channel not found.");
  }

  const embed = new EmbedBuilder()
    .setColor(0xE02050)
    .setTitle("🎫 ZNX SHOP SUPPORT")
    .setDescription(
      "ZNX SHOP is a trusted and well-known online shop offering high-quality, reliable digital products. With a strong focus on customer satisfaction, ZNX SHOP delivers fast, professional, and responsive support to ensure a smooth and secure customer experience.\n\n" +
      "**Please select your ticket category below.**\n\n" +
      "• State your issue immediately instead of saying hello.\n" +
      "• Do not create tickets for fun.\n" +
      "• Be respectful and patient.\n" +
      "• Select the correct category."
    )
    .setImage(
      "https://cdn.discordapp.com/attachments/1579149403111825530/1579619706028163123/standard_26.gif?ex=6b187efd&is=6b172d7d&hm=e10475c47e69d8a7884ec5ebfe7b8c8fc8c2d050f298146c6cc1664178489786&"
    )
    .setFooter({ text: "ZNX SHOP • SUPPORT" });

  const menu = new StringSelectMenuBuilder()
    .setCustomId("znx_ticket_select")
    .setPlaceholder("Choose your ticket category")
    .addOptions(
      {
        label: "Delivery",
        value: "delivery",
        emoji: "🚚",
        description: "Help with an order or delivery"
      },
      {
        label: "Support",
        value: "support",
        emoji: "💬",
        description: "General shop support"
      },
      {
        label: "Replace",
        value: "replace",
        emoji: "♻️",
        description: "Request a replacement"
      }
    );

  const row = new ActionRowBuilder().addComponents(menu);

  await panelChannel.send({
    embeds: [embed],
    components: [row]
  });
}

// ================================
// CREATE PRIVATE TICKET
// ================================

async function createTicket(interaction, ticketType) {
  const guild = interaction.guild;
  const member = interaction.member;

  await guild.channels.fetch();

  const existing = guild.channels.cache.find(channel =>
    channel.type === ChannelType.GuildText &&
    channel.topic === `ticket-owner:${interaction.user.id}`
  );

  if (existing) {
    return interaction.reply({
      content: `You already have an open ticket: ${existing}`,
      ephemeral: true
    });
  }

  const category = await getTicketCategory(guild);

  const names = {
    delivery: "delivery",
    support: "support",
    replace: "replace"
  };

  const channel = await guild.channels.create({
    name: `${names[ticketType]}-${safeName(interaction.user.username)}`,
    type: ChannelType.GuildText,
    parent: category.id,
    topic: `ticket-owner:${interaction.user.id}`,
    permissionOverwrites: [
      {
        id: guild.id,
        deny: [PermissionFlagsBits.ViewChannel]
      },
      {
        id: interaction.user.id,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.AttachFiles,
          PermissionFlagsBits.EmbedLinks
        ]
      },
      {
        id: STAFF_ROLE_ID,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.AttachFiles,
          PermissionFlagsBits.EmbedLinks
        ]
      },
      {
        id: client.user.id,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ManageChannels,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.AttachFiles,
          PermissionFlagsBits.EmbedLinks
        ]
      }
    ]
  });

  const ticketEmbed = new EmbedBuilder()
    .setColor(0xE02050)
    .setTitle("🎫 ZNX SHOP SUPPORT")
    .setDescription(
      `Welcome ${interaction.user}!\n\n` +
      `**Ticket type:** ${ticketType.toUpperCase()}\n\n` +
      "Please explain your issue clearly.\n" +
      "Our staff will assist you as soon as possible.\n\n" +
      "Please be patient and respectful."
    )
    .setFooter({ text: "ZNX SHOP • SUPPORT" })
    .setTimestamp();

  await channel.send({
    content: `${interaction.user} <@&${STAFF_ROLE_ID}>`,
    embeds: [ticketEmbed],
    allowedMentions: {
      users: [interaction.user.id],
      roles: [STAFF_ROLE_ID]
    }
  });

  await interaction.reply({
    content: `Your ticket has been created: ${channel}`,
    ephemeral: true
  });
}

// ================================
// BOT READY
// ================================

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
    console.error("Command registration error:", error);
  }
});

// ================================
// INTERACTIONS
// ================================

client.on(Events.InteractionCreate, async interaction => {
  try {
    if (interaction.isChatInputCommand()) {
      if (interaction.commandName === "ping") {
        return interaction.reply({
          content: "🏓 **ZNX BOT is online!** ❤️",
          ephemeral: true
        });
      }

      if (interaction.commandName === "help") {
        const embed = new EmbedBuilder()
          .setColor(0xE02050)
          .setTitle("🤖 ZNX BOT • Commands")
          .addFields(
            {
              name: "/ping",
              value: "Check if the bot is online."
            },
            {
              name: "/help",
              value: "Show this command list."
            },
            {
              name: "/ticket",
              value: "Publish the ticket panel. Staff only."
            },
            {
              name: "/close",
              value: "Close a ticket. Staff only."
            },
            {
              name: "/rename",
              value: "Rename a ticket. Staff only."
            }
          )
          .setFooter({ text: "ZNX SHOP • PREMIUM AUTOMATION" });

        return interaction.reply({
          embeds: [embed],
          ephemeral: true
        });
      }

      if (interaction.commandName === "ticket") {
        if (!isStaff(interaction.member)) {
          return interaction.reply({
            content: "❌ Only staff can use this command.",
            ephemeral: true
          });
        }

        await interaction.deferReply({ ephemeral: true });
        await sendTicketPanel(interaction.guild);

        return interaction.editReply(
          "✅ ZNX SHOP ticket panel has been sent!"
        );
      }

      if (interaction.commandName === "close") {
        if (!isStaff(interaction.member)) {
          return interaction.reply({
            content: "❌ Only staff can close tickets with this command.",
            ephemeral: true
          });
        }

        if (!interaction.channel.topic?.startsWith("ticket-owner:")) {
          return interaction.reply({
            content: "❌ This is not a ticket channel.",
            ephemeral: true
          });
        }

        await interaction.reply("🔒 Ticket closed. This channel will be deleted in 5 seconds.");

        setTimeout(() => {
          interaction.channel.delete().catch(console.error);
        }, 5000);

        return;
      }

      if (interaction.commandName === "rename") {
        if (!isStaff(interaction.member)) {
          return interaction.reply({
            content: "❌ Only staff can rename tickets.",
            ephemeral: true
          });
        }

        if (!interaction.channel.topic?.startsWith("ticket-owner:")) {
          return interaction.reply({
            content: "❌ This is not a ticket channel.",
            ephemeral: true
          });
        }

        const name = interaction.options.getString("name", true);

        await interaction.channel.setName(safeName(name));

        return interaction.reply({
          content: "✅ Ticket renamed successfully.",
          ephemeral: true
        });
      }
    }

    if (interaction.isStringSelectMenu()) {
      if (interaction.customId !== "znx_ticket_select") return;

      await interaction.deferReply({ ephemeral: true });

      const ticketType = interaction.values[0];

      if (!["delivery", "support", "replace"].includes(ticketType)) {
        return interaction.editReply("Invalid ticket category.");
      }

      await createTicket(interaction, ticketType);
    }
  } catch (error) {
    console.error("Interaction error:", error);

    const message = "❌ Something went wrong. Please try again.";

    if (interaction.deferred) {
      await interaction.editReply(message).catch(() => {});
    } else if (interaction.replied) {
      await interaction.followUp({
        content: message,
        ephemeral: true
      }).catch(() => {});
    } else {
      await interaction.reply({
        content: message,
        ephemeral: true
      }).catch(() => {});
    }
  }
});

// ================================
// WEBSITE STATUS
// ================================

app.get("/", (req, res) => {
  res.send("ZNX BOT is online!");
});

// ================================
// SELLAUTH WEBHOOK SECURITY
// ================================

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

// ================================
// SEND DISCORD WEBHOOK MESSAGE
// ================================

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

// ================================
// FEEDBACK NOTIFICATION
// ================================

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
      image: { url: GIF_URL },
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

// ================================
// ORDER NOTIFICATION
// ================================

async function sendOrderNotification(payload) {
  const invoice = payload.data?.invoice || {};

  const items = Array.isArray(invoice.items)
    ? invoice.items
    : [];

  const productText = items.length
    ? items.map(item =>
        item.product?.name ||
        item.custom_name ||
        item.variant?.name ||
        "Product"
      ).join(", ")
    : "Order";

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
    "# ✅ NEW ORDER COMPLETED",
    "━━━━━━━━━━━━━━━━━━━━",
    `**Product:**\n${productText}`,
    "",
    `**Quantity:** \`${quantity}\``,
    `**Price:** \`${price} ${currency}\``,
    `**Method:** \`${method}\``,
    "",
    `**Order ID:** ||${orderId}||`
  ].join("\n");

  await sendToDiscord({
    allowed_mentions: { parse: [] },
    embeds: [{
      description: description.slice(0, 4000),
      color: 0xE02050,
      image: { url: GIF_URL },
      footer: { text: "ZNX SHOP • SALES" },
      timestamp: new Date().toISOString()
    }]
  });

  console.log("ZNX SHOP sale notification sent!");
}

// ================================
// SELLAUTH WEBHOOK ENDPOINT
// ================================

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

// ================================
// START SERVER
// ================================

ap
