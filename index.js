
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
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  PermissionFlagsBits,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle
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

const PANEL_GIF =
"https://cdn.discordapp.com/attachments/1579149403111825530/1579619706028163123/standard_26.gif?ex=6b187efd&is=6b172d7d&hm=e10475c47e69d8a7884ec5ebfe7b8c8fc8c2d050f298146c6cc1664178489786&";

const FEEDBACK_GIF =
"https://cdn.discordapp.com/attachments/1510707281770188936/1579317306650132500/standard_25.gif?ex=6b17655c&is=6b1613dc&hm=2496dd3cb9925feb587973928f878fbba62824e0fb43cf7d3240f159eec92e50&";

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent
  ]
});

const commands = [
  new SlashCommandBuilder()
    .setName("ping")
    .setDescription("Check if ZNX BOT is online"),

  new SlashCommandBuilder()
    .setName("help")
    .setDescription("Show ZNX BOT commands"),

  new SlashCommandBuilder()
    .setName("ticket")
    .setDescription("Post the ZNX SHOP ticket panel"),

  new SlashCommandBuilder()
    .setName("close")
    .setDescription("Close the current ticket"),

  new SlashCommandBuilder()
    .setName("rename")
    .setDescription("Rename the current ticket")
    .addStringOption(option =>
      option
        .setName("name")
        .setDescription("New ticket name")
        .setRequired(true)
    )
].map(command => command.toJSON());

function isStaff(member) {
  return member?.roles?.cache?.has(STAFF_ROLE_ID) || false;
}

function safeText(value, max = 1000) {
  return String(value || "")
    .replace(/@/g, "@\u200b")
    .replace(/`/g, "'")
    .slice(0, max);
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
          id: guild.roles.everyone.id,
          deny: [PermissionFlagsBits.ViewChannel]
        },
        {
          id: client.user.id,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory,
            PermissionFlagsBits.ManageChannels,
            PermissionFlagsBits.EmbedLinks
          ]
        },
        {
          id: STAFF_ROLE_ID,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory,
            PermissionFlagsBits.AttachFiles
          ]
        }
      ]
    });
  }

  return category;
}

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
    throw new Error("Discord webhook failed: " + response.status);
  }
}

// SELLAUTH WEBHOOK SECURITY

function verifyWebhook(req) {
  const id = req.headers["webhook-id"];
  const timestamp = req.headers["webhook-timestamp"];
  const signatureHeader = req.headers["webhook-signature"];

  if (!id || !timestamp || !signatureHeader || !SELLAUTH_SECRET) {
    return false;
  }

  if (!SELLAUTH_SECRET.startsWith("whsec_")) {
    return false;
  }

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

// SELLAUTH FEEDBACK NOTIFICATION

async function sendFeedbackNotification(feedbackId) {
  if (!SELLAUTH_API_KEY) {
    throw new Error("SELLAUTH_API_KEY is missing");
  }

  const apiResponse = await fetch(
    `https://api.sellauth.com/v1/shops/${SHOP_ID}/feedbacks/${feedbackId}`,
    {
      headers: {
        Authorization: `Bearer ${SELLAUTH_API_KEY}`,
        Accept: "application/json"
      }
    }
  );

  if (!apiResponse.ok) {
    throw new Error("Could not retrieve SellAuth feedback");
  }

  const result = await apiResponse.json();
  const feedback = result.feedback || {};

  const comment = safeText(
    feedback.message || "No comment provided"
  );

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
      image: { url: FEEDBACK_GIF },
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
}

// ORDER NOTIFICATION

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
      image: { url: FEEDBACK_GIF },
      footer: { text: "ZNX SHOP • SALES" },
      timestamp: new Date().toISOString()
    }]
  });
}

// TICKET PANEL

async function postTicketPanel(guild) {
  const channel = await guild.channels.fetch(
    TICKET_PANEL_CHANNEL_ID
  );

  if (!channel || !channel.isTextBased()) {
    throw new Error("Ticket panel channel not found");
  }

  const embed = new EmbedBuilder()
    .setColor(0xE02050)
    .setTitle("🎫 ZNX SHOP SUPPORT")
    .setDescription(
      "ZNX SHOP is a trusted and well-known online shop offering high-quality, reliable digital products. With a strong focus on customer satisfaction, ZNX SHOP delivers fast, professional, and responsive support to ensure a smooth and secure customer experience.\n\n" +
      "**📌 TICKET GUIDELINES**\n" +
      "• State your issue immediately instead of saying hello.\n" +
      "• Do not create tickets for fun.\n" +
      "• Replacement requests require valid order evidence.\n" +
      "• Be respectful and patient while waiting for a response.\n" +
      "• Select the correct ticket category."
    )
    .setImage(PANEL_GIF)
    .setFooter({ text: "ZNX SHOP • SUPPORT SYSTEM" });

  const menu = new StringSelectMenuBuilder()
    .setCustomId("ticket_create")
    .setPlaceholder("🎫 Select a ticket category")
    .addOptions(
      {
        label: "Delivery",
        description: "Manual delivery and order help",
        value: "delivery",
        emoji: "🚚"
      },
      {
        label: "Support",
        description: "Questions, payment and other issues",
        value: "support",
        emoji: "💬"
      },
      {
        label: "Replace",
        description: "Account problems and replacement requests",
        value: "replace",
        emoji: "♻️"
      }
    );

  const row = new ActionRowBuilder().addComponents(menu);

  await channel.send({
    embeds: [embed],
    components: [row]
  });
}

// CREATE TICKET

async function createTicket(interaction, type) {
  const guild = interaction.guild;
  const user = interaction.user;

  const existing = guild.channels.cache.find(channel =>
    channel.type === ChannelType.GuildText &&
    channel.topic?.includes(`ticket-owner:${user.id}`)
  );

  if (existing) {
    return interaction.reply({
      content: `❌ You already have an open ticket: ${existing}`,
      ephemeral: true
    });
  }

  const category = await getTicketCategory(guild);

  const channel = await guild.channels.create({
    name: `${type}-${user.username}`
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, "")
      .slice(0, 80),
    type: ChannelType.GuildText,
    parent: category.id,
    topic: `ticket-owner:${user.id} | ticket-type:${type}`,
    permissionOverwrites: [
      {
        id: guild.roles.everyone.id,
        deny: [PermissionFlagsBits.ViewChannel]
      },
      {
        id: user.id,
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
          PermissionFlagsBits.AttachFiles
        ]
      },
      {
        id: client.user.id,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.ManageChannels,
          PermissionFlagsBits.EmbedLinks
        ]
      }
    ]
  });

  const embed = new EmbedBuilder()
    .setColor(0xE02050)
    .setTitle("🎫 ZNX SHOP • TICKET CREATED")
    .setDescription(
      `Welcome ${user}!\n\n` +
      `**Ticket category:** ${type.toUpperCase()}\n\n` +
      "Please explain your issue clearly. A staff member will assist you as soon as possible."
    )
    .setFooter({ text: "ZNX SHOP • SUPPORT" });

  if (type === "replace") {
    embed.addFields({
      name: "♻️ Replacement verification",
      value:
        "Please send your SellAuth invoice ID or invoice link first.\n\n" +
        "After that, upload a video showing the login attempt and the exact issue.\n\n" +
        "Staff must check your order before approving the request."
    });
  }

  const closeRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("ticket_cancel")
      .setLabel("Cancel Ticket")
      .setStyle(ButtonStyle.Danger)
  );

  await channel.send({
    content: `${user} <@&${STAFF_ROLE_ID}>`,
    embeds: [embed],
    components: [closeRow],
    allowedMentions: {
      users: [user.id],
      roles: [STAFF_ROLE_ID]
    }
  });

  await interaction.reply({
    content: `✅ Your ticket has been created: ${channel}`,
    ephemeral: true
  });
}

// STAFF REVIEW PANEL

async function sendStaffReview(channel) {
  const embed = new EmbedBuilder()
    .setColor(0xE02050)
    .setTitle("🔒 STAFF REVIEW")
    .setDescription(
      "A replacement request is ready for staff review.\n\n" +
      "Check the invoice, customer information and uploaded video before making a decision."
    );

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("claim_ticket")
      .setLabel("Claim Ticket")
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId("view_ticket")
      .setLabel("View Ticket")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId("done_ticket")
      .setLabel("Done")
      .setStyle(ButtonStyle.Success)
  );

  await channel.send({
    content: `<@&${STAFF_ROLE_ID}>`,
    embeds: [embed],
    components: [row],
    allowedMentions: { roles: [STAFF_ROLE_ID] }
  });
}

// COMPLETE TICKET

async function completeTicket(channel) {
  const topic = channel.topic || "";
  const ownerId = topic.match(/ticket-owner:(\d+)/)?.[1];

  if (!ownerId) return;

  await channel.setName(
    `done-${channel.name.replace(/^done-/, "").slice(0, 85)}`
  );

  const embed = new EmbedBuilder()
    .setColor(0xE02050)
    .setTitle("✅ YOUR TICKET IS COMPLETED")
    .setDescription(
      "Thank you for contacting ZNX SHOP!\n\n" +
      "Please leave your rating and feedback below. Both are required before closing your ticket."
    );

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("leave_review")
      .setLabel("⭐ Leave a Review")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId("customer_close")
      .setLabel("🔒 Close Ticket")
      .setStyle(ButtonStyle.Danger)
      .setDisabled(true)
  );

  await channel.send({
    content: `<@${ownerId}>`,
    embeds: [embed],
    components: [row],
    allowedMentions: { users: [ownerId] }
  });
}

// FEEDBACK MODAL

function createReviewModal() {
  const modal = new ModalBuilder()
    .setCustomId("review_modal")
    .setTitle("ZNX SHOP • Leave Feedback");

  const rating = new TextInputBuilder()
    .setCustomId("rating")
    .setLabel("Rating (1-5)")
    .setPlaceholder("5")
    .setStyle(TextInputStyle.Short)
    .setMinLength(1)
    .setMaxLength(1)
    .setRequired(true);

  const comment = new TextInputBuilder()
    .setCustomId("comment")
    .setLabel("Your comment")
    .setPlaceholder("Write your experience...")
    .setStyle(TextInputStyle.Paragraph)
    .setMinLength(1)
    .setMaxLength(1000)
    .setRequired(true);

  modal.addComponents(
    new ActionRowBuilder().addComponents(rating),
    new ActionRowBuilder().addComponents(comment)
  );

  return modal;
}

// DISCORD READY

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

// INTERACTIONS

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
          .setDescription("Welcome to ZNX SHOP automation!")
          .addFields(
            { name: "/ping", value: "Check if the bot is online." },
            { name: "/help", value: "Show this command list." },
            { name: "/ticket", value: "Post the ticket panel." },
            { name: "/close", value: "Staff: close a ticket." },
            { name: "/rename", value: "Staff: rename a ticket." }
          );

        return interaction.reply({
          embeds: [embed],
          ephemeral: true
        });
      }

      if (interaction.commandName === "ticket") {
        if (!isStaff(interaction.member)) {
          return interaction.reply({
            content: "❌ Staff only.",
            ephemeral: true
          });
        }

        await interaction.deferReply({ ephemeral: true });
        await postTicketPanel(interaction.guild);

        return interaction.editReply(
          "✅ Ticket panel posted successfully!"
        );
      }

      if (interaction.commandName === "close") {
        if (!isStaff(interaction.member)) {
          return interaction.reply({
            content: "❌ Staff only. Customers cannot use this command.",
            ephemeral: true
          });
        }

        if (!interaction.channel.topic?.includes("ticket-owner:")) {
          return interaction.reply({
            content: "❌ This is not a ticket channel.",
            ephemeral: true
          });
        }

        await interaction.reply("🔒 Ticket closed by staff.");
        return interaction.channel.delete();
      }

      if (interaction.commandName === "rename") {
        if (!isStaff(interaction.member)) {
          return interaction.reply({
            content: "❌ Staff only.",
            ephemeral: true
          });
        }

        if (!interaction.channel.topic?.includes("ticket-owner:")) {
          return interaction.reply({
            content: "❌ This is not a ticket channel.",
            ephemeral: true
          });
        }

        const name = interaction.options
          .getString("name")
          .toLowerCase()
          .replace(/[^a-z0-9-]/g, "")
          .slice(0, 90);

        if (!name) {
          return interaction.reply({
            content: "❌ Invalid channel name.",
            ephemeral: true
          });
        }

        await interaction.channel.setName(name);

        return interaction.reply({
          content: `✅ Ticket renamed to **${name}**.`,
          ephemeral: true
        });
      }
    }

    if (interaction.isStringSelectMenu()) {
      if (interaction.customId === "ticket_create") {
        return createTicket(
          interaction,
          interaction.values[0]
        );
      }
    }

    if (interaction.isButton()) {
      const channel = interaction.channel;
      const topic = channel?.topic || "";
      const o
