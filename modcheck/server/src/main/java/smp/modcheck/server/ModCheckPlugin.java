package smp.modcheck.server;

import java.util.List;
import java.util.logging.Level;
import org.bukkit.plugin.java.JavaPlugin;
import org.bukkit.plugin.messaging.Messenger;

/**
 * Checks the mods of the players who connect. It only sees what the client reports, and that can be forged.
 */
public final class ModCheckPlugin extends JavaPlugin {

    private record Settings(boolean testMode, ModList allowed) {}

    /** Also read while players connect, which does not happen on the main thread. */
    private volatile Settings settings;

    @Override
    public void onEnable() {
        ModCheckListener listener;
        try {
            listener = new ModCheckListener(this);
        } catch (ReflectiveOperationException e) {
            getLogger().log(Level.SEVERE, "이 서버 버전에서는 모드 검사를 할 수 없어서 플러그인을 끕니다.", e);
            getServer().getPluginManager().disablePlugin(this);
            return;
        }

        saveDefaultConfig();
        loadSettings();

        Messenger messenger = getServer().getMessenger();
        messenger.registerOutgoingPluginChannel(this, ModCheckListener.REQUEST_CHANNEL);
        messenger.registerIncomingPluginChannel(this, ModCheckListener.LIST_CHANNEL, listener);
        getServer().getPluginManager().registerEvents(listener, this);
        getCommand("modcheck").setExecutor(new ModCheckCommand(this, listener));

        getLogger().info(describeSettings());
    }

    /**
     * Read config.yml again. If the list can't be read, nobody is kicked until it is fixed.
     */
    void loadSettings() {
        reloadConfig();
        ModList allowed;
        try {
            allowed = ModList.parse(getConfig().getList("allowed-mods", List.of()).stream().map(String::valueOf).toList());
        } catch (IllegalArgumentException e) {
            getLogger().severe("config.yml의 allowed-mods에 잘못된 줄이 있어서 허용 목록을 쓰지 않습니다: " + e.getMessage());
            allowed = ModList.parse(List.of());
        }
        settings = new Settings(getConfig().getBoolean("test-mode", true), allowed);
    }

    /**
     * Change a setting in config.yml. The file is read first, to keep what was changed by hand.
     */
    void changeSetting(String key, Object value) {
        reloadConfig();
        getConfig().set(key, value);
        saveConfig();
        loadSettings();
    }

    /**
     * Without a list everyone would be kicked, even the admin who has to connect to create it.
     */
    boolean isKickEnabled() {
        return !settings.testMode() && settings.allowed().size() > 0;
    }

    /**
     * @return What is wrong with the mods of a client, or an empty list.
     */
    List<String> findProblems(ModList mods) {
        ModList allowed = settings.allowed();
        return allowed.size() > 0 ? allowed.describeDifferences(mods)
            : List.of("모드 " + mods.size() + "개를 받았지만 허용 목록이 비어 있습니다.");
    }

    String describeSettings() {
        return "테스트 모드: " + (settings.testMode() ? "켜짐 (킥하지 않고 로그만 남김)" : "꺼짐")
            + ", 허용 목록: 모드 " + settings.allowed().size() + "개"
            + (settings.allowed().size() == 0 ? " (비어 있는 동안에는 아무도 킥하지 않음)" : "");
    }
}
