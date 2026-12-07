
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

const GIF_URL =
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
    .setDescription("Post the support ticket panel"),

  new SlashCommandBuilder()
    .setName("close")
    .setDescription("Close the current ticket"),

  new SlashCommandBuilder()
    .setName("rename")
    .setDescription("Rename the current ticket")
    .addStringOption(option =>
      option.setName("name")
        .setDescription("New ticket name")
        .setRequired(true)
    )
].map(command => command.toJSON());

function isStaff(member) {
  return member?.roles?.cache?.has(STAFF_ROLE_ID) || false;
}

function cleanText(value, max = 1000) {
  return String(value || "")
    .replace(/@/g, "@\u200b")
    .replace(/`/g, "'")
    .slice(0, max);
}

// ==============================
// DISCORD COMMAND REGISTRATION
// ==============================

client.once(Events.ClientReady, async readyClient => {
  console.log(`ZNX BOT logged in as ${readyClient.user.tag}`);

  try {
    const rest = new REST({ version: "10" })
      .setToken(DISCORD_BOT_TOKEN);

    await rest.put(
      Routes.applicationCommands(readyClient.user.id),
      { body: commands }
    );

    console.log("Slash commands registered!");
  } catch (error) {
    console.error("Command registration error:", error);
  }
});

// ==============================
// TICKET CATEGORY
// ==============================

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
            PermissionFlagsBits.ManageChannels
          ]
        }
      ]
    });
  }

  return category;
}

// ==============================
// TICKET PANEL
// ==============================

async function postTicketPanel(guild) {
  const channel = await guild.channels.fetch(
    TICKET_PANEL_CHANNEL_ID
  );

  if (!channel || !channel.isTextBased()) {
    throw new Error("Ticket panel channel not found.");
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

  await channel.send({
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(menu)
    ]
  });
}

// ==============================
// CREATE PRIVATE TICKET
// ==============================

async function createTicket(interaction, type) {
  const guild = interaction.guild;
  const user = interaction.user;

  const existing = guild.channels.cache.find(channel =>
    channel.type === ChannelType.GuildText &&
    channel.topic?.includes(`ticket-owner:${user.id}`)
  );

  if (existing) {
    return interaction.reply({
      content: `❌ You already have a ticket: ${existing}`,
      ephemeral: true
    });
  }

  const category = await getTicketCategory(guild);

  const channel = await guild.channels.create({
    name: `${type}-${user.username}`
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, "")
      .slice(0, 90),
    type: ChannelType.GuildText,
    parent: category.id,
    topic: `ticket-owner:${user.id}|ticket-type:${type}`,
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
    );

  if (type === "replace") {
    embed.addFields({
      name: "♻️ Replacement verification",
      value:
        "1. Send your SellAuth invoice ID or invoice link.\n" +
        "2. Upload a video showing your login attempt and the exact issue.\n" +
        "3. Wait for staff to review your evidence.\n\n" +
        "Please do not send passwords or other sensitive account information."
    });
  }

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("ticket_cancel")
      .setLabel("Cancel Ticket")
      .setStyle(ButtonStyle.Danger)
  );

  await channel.send({
    content: `${user} <@&${STAFF_ROLE_ID}>`,
    embeds: [embed],
    components: [row],
    allowedMentions: {
      users: [user.id],
      roles: [STAFF_ROLE_ID]
    }
  });

  return interaction.reply({
    content: `✅ Your ticket has been created: ${channel}`,
    ephemeral: true
  });
}

// ==============================
// STAFF REVIEW
// ==============================

async function sendStaffReview(channel) {
  const embed = new EmbedBuilder()
    .setColor(0xE02050)
    .setTitle("🔒 REPLACEMENT • STAFF REVIEW")
    .setDescription(
      "The customer has uploaded video evidence.\n\n" +
      "Please check the invoice and evidence before deciding."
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

// ==============================
// FINISH TICKET
// ==============================

async function completeTicket(channel) {
  const ownerId = channel.topic?.match(
    /ticket-owner:(\d+)/
  )?.[1];

  if (!ownerId) {
    throw new Error("Ticket owner not found.");
  }

  await channel.setName(
    `done-${channel.name.replace(/^done-/, "").slice(0, 85)}`
  );

  const embed = new EmbedBuilder()
    .setColor(0xE02050)
    .setTitle("✅ YOUR TICKET IS COMPLETED")
    .setDescription(
      "Thank you for contacting ZNX SHOP! ❤️\n\n" +
      "Please leave your rating and comment below. Both are required before closing your ticket."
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

// ==============================
// REVIEW MODAL
// ==============================

function makeReviewModal() {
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
    .setMaxLength(1000)
    .setRequired(true);

  modal.addComponents(
    new ActionRowBuilder().addComponents(rating),
    new ActionRowBuilder().addComponents(comment)
  );

  return modal;
}

// ==============================
// DISCORD INTERACTIONS
// ==============================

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
            { name: "/ticket", value: "Post the support panel." },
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

        return interaction.editReply("✅ Ticket panel posted!");
      }

      if (interaction.commandName === "close") {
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
          content: `✅ Ticket renamed to ${name}.`,
          ephemeral: true
        });
      }
    }

    if (interaction.isStringSelectMenu()) {
      if (interaction.customId === "ticket_create") {
        return createTicket(interaction, interaction.values[0]);
      }
    }

    if (interaction.isButton()) {
      const channel = interaction.channel;
      const ownerId = channel?.topic?.match(
        /ticket-owner:(\d+)/
      )?.[1];

      if (interaction.customId === "ticket_cancel") {
        if (
          interaction.user.id !== ownerId &&
          !isStaff(interaction.member)
        ) {
          return interaction.reply({
            content: "❌ You cannot close this ticket.",
            ephemeral: true
          });
        }

        await interaction.reply("🔒 Ticket is closing.");
        return channel.delete();
      }

      if (interaction.customId === "claim_ticket") {
        if (!isStaff(interaction.member)) {
          return interaction.reply({
            content: "❌ Staff only.",
            ephemeral: true
          });
        }

        return interaction.reply({
          content: `✅ Ticket claimed by ${interaction.user}.`
        });
      }

      if (interaction.customId === "view_ticket") {
        if (!isStaff(interaction.member)) {
          return interaction.reply({
            content: "❌ Staff only.",
            ephemeral: true
          });
        }

        return interaction.reply({
          content: "Please review the invoice ID and video in this ticket.",
          ephemeral: true
        });
      }

      if (interaction.customId === "done_ticket") {
        if (!isStaff(interaction.member)) {
          return interaction.reply({
            content: "❌ Staff only.",
            ephemeral: true
          });
        }

        await interaction.deferUpdate();
        return completeTicket(channel);
      }

      if (interaction.customId === "leave_review") {
        if (interaction.user.id !== ownerId) {
          return interaction.reply({
            content: "❌ Only the ticket owner can leave a review.",
            ephemeral: true
          });
        }

        return interaction.showModal(makeReviewModal());
      }

      if (interaction.customId === "customer_close") {
        if (interaction.user.id !== ownerId) {
          return interaction.reply({
            content: "❌ Only the ticket owner can close this ticket.",
            ephemeral: true
          });
        }

        if (!channel.topic?.includes("review-submitted:true")) {
          return interaction.reply({
            content: "❌ Please submit your rating and comment first.",
            ephemeral: true
          });
        }

        await interaction.reply("🔒 Thank you! Closing your ticket.");
        return channel.delete();
      }
    }

    if (interaction.isModalSubmit()) {
      if (interaction.customId === "review_modal") {
        const channel = interaction.channel;
        const ownerId = channel.topic?.match(
          /ticket-owner:(\d+)/
        )?.[1];

        if (interaction.user.id !== ownerId) {
          return interaction.reply({
            content: "❌ Only the ticket owner can submit this review.",
            ephemeral: true
          });
        }

        const rating = interaction.fields
          .getTextInputValue("rating")
          .trim();

        const comment = cleanText(
          interaction.fields.getTextInputValue("comment")
        );

        if (!/^[1-5]$/.test(rating)) {
          return interaction.reply({
            content: "❌ Rating must be a number from 1 to 5.",
            ephemeral: true
          });
        }

        if (!comment.trim()) {
          return interaction.reply({
            content: "❌ Please enter a comment.",
            ephemeral: true
          });
        }

        if (channel.topic?.includes("review-submitted:true")) {
          return interaction.reply({
            content: "❌ You have already submitted your review.",
            ephemeral: true
          });
        }

        await channel.setTopic(
          `${channel.topic}|review-submitted:true`
        );

        const feedbackChannel = await client.channels.fetch(
          FEEDBACK_CHANNEL_ID
        );

        const stars = "⭐".repeat(Number(rating));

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
          `\`${new Date().toLocaleString("en-US", {
            timeZone: "Europe/Berlin"
          })}\``,
          "",
          `🆔 **Feedback ID:** ||${Date.now()}||`
        ].join("\n");

        await feedbackChannel.send({
          allowedMentions: { parse: [] },
          embeds: [{
            title: "💬 New Feedback Received",
            description,
            color: 0xE02050,
            image: { url: GIF_URL },
            footer: { text: "ZNX SHOP • FEEDBACK" },
            time
