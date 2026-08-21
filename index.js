const { 
    Client, 
    GatewayIntentBits, 
    REST, 
    Routes, 
    SlashCommandBuilder, 
    EmbedBuilder, 
    ActionRowBuilder, 
    ButtonBuilder, 
    ButtonStyle 
} = require('discord.js');
const cron = require('node-cron');

require('dotenv').config();
const TOKEN = process.env.DISCORD_TOKEN;
const GUILD_ID = process.env.DISCORD_GUILD_ID;

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.GuildVoiceStates,
        GatewayIntentBits.MessageContent
    ]
});

const activeEvents = {};

client.once('ready', async () => {
    console.log(`Bot je ulogovan kao ${client.user.tag}!`);
    registerCommands();
});

async function registerCommands() {
    const commands = [
        new SlashCommandBuilder()
            .setName('event')
            .setDescription('Napravi event za igranje')
            .addStringOption(option =>
                option.setName('igra')
                    .setDescription('CS2 ili Warzone')
                    .setRequired(true)
                    .addChoices(
                        { name: 'CS2', value: 'CS2' },
                        { name: 'Warzone', value: 'Warzone' }
                    ))
            .addStringOption(option =>
                option.setName('vreme')
                    .setDescription('Vreme u formatu HH:MM (npr. 22:00)')
                    .setRequired(true))
    ].map(command => command.toJSON());

    const rest = new REST({ version: '10' }).setToken(TOKEN);
    try {
        await rest.put(
            Routes.applicationGuildCommands(client.user.id, GUILD_ID),
            { body: commands }
        );
        console.log('Slash komande uspešno registrovane za server!');
    } catch (error) {
        console.error('Greška pri registraciji komandi:', error);
    }
}

client.on('interactionCreate', async interaction => {
    if (interaction.isChatInputCommand()) {
        if (interaction.commandName === 'event') {
            const game = interaction.options.getString('igra');
            const timeInput = interaction.options.getString('vreme');
            const eventId = `${interaction.user.id}-${Date.now()}`;
            
            activeEvents[eventId] = {
                game,
                time: timeInput,
                creator: interaction.user.id,
                participants: new Set([interaction.user.id]),
                channelId: interaction.channelId
            };

            const embed = new EmbedBuilder()
                .setTitle(`🎮 NOVI EVENT: ${game}`)
                .setDescription(`Organizator: <@${interaction.user.id}>\nPočetak: **${timeInput}**\n\nPrijavljeni (${activeEvents[eventId].participants.size}):\n<@${interaction.user.id}>`)
                .setColor(game === 'CS2' ? '#ff9900' : '#00ffcc');

            const row = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId(`join_${eventId}`).setLabel('Prijava').setStyle(ButtonStyle.Success),
                new ButtonBuilder().setCustomId(`leave_${eventId}`).setLabel('Preskačem').setStyle(ButtonStyle.Danger)
            );

            const msg = await interaction.reply({ embeds: [embed], components: [row], fetchReply: true });
            activeEvents[eventId].messageId = msg.id;
        }
    } else if (interaction.isButton()) {
        const [action, eventId] = interaction.customId.split('_');
        const event = activeEvents[eventId];
        if (!event) return interaction.reply({ content: 'Event više ne postoji.', ephemeral: true });

        if (action === 'join') event.participants.add(interaction.user.id);
        else event.participants.delete(interaction.user.id);

        await interaction.deferUpdate();
        
        const participantList = Array.from(event.participants).map(id => `<@${id}>`).join('\n');
        const updatedEmbed = new EmbedBuilder()
            .setTitle(`🎮 NOVI EVENT: ${event.game}`)
            .setDescription(`Organizator: <@${event.creator}>\nPočetak: **${event.time}**\n\nPrijavljeni (${event.participants.size}):\n${participantList}`)
            .setColor(event.game === 'CS2' ? '#ff9900' : '#00ffcc');

        const channel = await client.channels.fetch(event.channelId);
        const msg = await channel.messages.fetch(event.messageId);
        await msg.edit({ embeds: [updatedEmbed] });
    }
});

cron.schedule('* * * * *', async () => {
    const now = new Date();
    // Dodajemo 2 sata jer je server verovatno u UTC a mi smo u Srbiji (UTC+2)
    now.setHours(now.getHours() + 2); 
    
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    
    console.log(`Provera eventova... Trenutno vreme: ${timeStr}`); // Ovo će ti reći da li se vreme poklapa
    
    for (const [id, event] of Object.entries(activeEvents)) {
        console.log(`Poređenje: ${event.time} === ${timeStr}`);
        if (event.time === timeStr) {
            try {
                const guild = await client.guilds.fetch(GUILD_ID);
                const vc = await guild.channels.create({ 
                    name: `🎮-${event.game}-Soba`, 
                    type: 2 // 2 = GUILD_VOICE
                });
                
                const chan = await client.channels.fetch(event.channelId);
                await chan.send(`🚨 **Vreme je!** <@${event.creator}>, pravac u ${vc.name}!`);

                for (const userId of event.participants) {
                    try {
                        const member = await guild.members.fetch(userId);
                        if (member.voice.channel) await member.voice.setChannel(vc);
                    } catch (e) { console.error('Ne mogu da prebacim člana:', e); }
                }
                delete activeEvents[eventId]; // Ovo ispravljeno
            } catch (e) { console.error('Greška pri kreiranju sobe:', e); }
        }
    }
}););

client.login(TOKEN);