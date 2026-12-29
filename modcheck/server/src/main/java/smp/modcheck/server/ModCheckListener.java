package smp.modcheck.server;

import com.destroystokyo.paper.event.player.PlayerConnectionCloseEvent;
import io.papermc.paper.connection.PlayerConfigurationConnection;
import io.papermc.paper.connection.PlayerConnection;
import io.papermc.paper.event.connection.configuration.AsyncPlayerConnectionConfigureEvent;
import java.lang.reflect.Method;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import java.util.logging.Level;
import net.kyori.adventure.text.Component;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.plugin.messaging.PluginMessageListener;

/**
 * Asks each client for its mods before the player enters the world, and compares them with the allowed ones.
 */
final class ModCheckListener implements Listener, PluginMessageListener {

    /** Has to be the same as in ModListRequest of the client mod. */
    static final String REQUEST_CHANNEL = "smpmodcheck:request";

    /** Has to be the same as in ModListPayload of the client mod. */
    static final String LIST_CHANNEL = "smpmodcheck:mods";

    private static final int TIMEOUT_SECONDS = 10;

    private final ModCheckPlugin plugin;
    private final Method addChannel;

    /** The checks of the clients which did not answer yet. Each one is completed with the problems it finds. */
    private final Map<PlayerConnection, CompletableFuture<List<String>>> checks = new ConcurrentHashMap<>();

    /** The mods of the connected players. They are only kept in memory, for /modcheck save. */
    private final Map<UUID, ModList> modsByPlayer = new ConcurrentHashMap<>();

    /**
     * The server only sends plugin messages to clients which have announced that they know the channel, but
     * clients don't do that before they have joined. The API has no way around it, so we call the method which
     * handles such an announcement. Clients without our mod ignore the message.
     *
     * @throws ReflectiveOperationException If this version of the server does not have the method.
     */
    ModCheckListener(ModCheckPlugin plugin) throws ReflectiveOperationException {
        this.plugin = plugin;
        this.addChannel = Class.forName("io.papermc.paper.connection.PaperPlayerConfigurationConnection")
            .getMethod("addChannel", String.class);
    }

    ModList getMods(Player player) {
        return modsByPlayer.get(player.getUniqueId());
    }

    /**
     * The player enters the world when this method returns. In test mode it does not wait for the answer.
     */
    @EventHandler
    public void onConfigure(AsyncPlayerConnectionConfigureEvent event) {
        PlayerConfigurationConnection connection = event.getConnection();
        CompletableFuture<List<String>> check = new CompletableFuture<List<String>>()
            .completeOnTimeout(List.of(TIMEOUT_SECONDS + "초 안에 모드 목록이 오지 않았습니다."), TIMEOUT_SECONDS, TimeUnit.SECONDS);
        checks.put(connection, check);
        check.thenRun(() -> checks.remove(connection));

        try {
            addChannel.invoke(connection, REQUEST_CHANNEL);
            connection.sendPluginMessage(plugin, REQUEST_CHANNEL, new byte[0]);
        } catch (ReflectiveOperationException e) {
            // For example if the client has announced too many channels. That must not let it skip the check.
            plugin.getLogger().log(Level.WARNING, "모드 목록을 물어보지 못했습니다.", e);
            check.complete(List.of("서버가 모드 목록을 물어보지 못했습니다."));
        }

        if (plugin.isKickEnabled()) {
            finish(connection, check.join(), true);
        } else {
            check.thenAccept(problems -> finish(connection, problems, false));
        }
    }

    @Override
    public void onPluginMessageReceived(String channel, PlayerConnection connection, byte[] message) {
        CompletableFuture<List<String>> check = checks.get(connection);
        if (check == null) {
            return; // It was not asked, or it has already answered.
        }

        ModList mods;
        try {
            mods = ModList.parse(new String(message, StandardCharsets.UTF_8).lines().toList());
        } catch (IllegalArgumentException e) {
            check.complete(List.of("모드 목록을 읽을 수 없습니다."));
            return;
        }
        modsByPlayer.put(((PlayerConfigurationConnection) connection).getProfile().getId(), mods);
        check.complete(plugin.findProblems(mods));
    }

    @Override
    public void onPluginMessageReceived(String channel, Player player, byte[] message) {
        // Lists are only accepted before the player has joined, see above.
    }

    @EventHandler
    public void onClose(PlayerConnectionCloseEvent event) {
        modsByPlayer.remove(event.getPlayerUniqueId());
    }

    private void finish(PlayerConfigurationConnection connection, List<String> problems, boolean kick) {
        if (!connection.isConnected()) {
            return;
        }

        String name = connection.getProfile().getName();
        if (problems.isEmpty()) {
            plugin.getLogger().info(name + ": 허용 목록과 같습니다.");
            return;
        }

        plugin.getLogger().warning(name + ": " + String.join(" / ", problems) + (kick ? " -> 킥했습니다." : " -> 킥하지 않았습니다."));
        if (kick) {
            connection.disconnect(Component.text(String.join("\n", problems) + "\n\nSMP Launcher로 게임을 다시 켜 주세요."));
        }
    }
}
