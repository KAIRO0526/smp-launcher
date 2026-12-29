package smp.modcheck.server;

import java.util.ArrayList;
import java.util.List;
import org.bukkit.command.Command;
import org.bukkit.command.CommandSender;
import org.bukkit.command.TabExecutor;
import org.bukkit.entity.Player;
import org.bukkit.util.StringUtil;

/**
 * /modcheck, for admins and the console. Without arguments it shows the current settings.
 */
final class ModCheckCommand implements TabExecutor {

    private final ModCheckPlugin plugin;
    private final ModCheckListener listener;

    ModCheckCommand(ModCheckPlugin plugin, ModCheckListener listener) {
        this.plugin = plugin;
        this.listener = listener;
    }

    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        String action = String.join(" ", args);
        if (args.length == 2 && args[0].equals("save")) {
            if (!saveModsOf(sender, args[1])) {
                return true;
            }
        } else if (action.equals("test on") || action.equals("test off")) {
            plugin.changeSetting("test-mode", action.equals("test on"));
        } else if (action.equals("reload")) {
            plugin.loadSettings();
        } else if (args.length > 0) {
            return false;
        }
        sender.sendPlainMessage(plugin.describeSettings());
        return true;
    }

    private boolean saveModsOf(CommandSender sender, String name) {
        Player player = plugin.getServer().getPlayerExact(name);
        if (player == null) {
            sender.sendPlainMessage(name + ": 지금 접속해 있지 않습니다.");
            return false;
        }
        ModList mods = listener.getMods(player);
        if (mods == null) {
            sender.sendPlainMessage(player.getName() + ": 모드 목록을 보내지 않았습니다. 런처로 접속했는지 확인하세요.");
            return false;
        }
        plugin.changeSetting("allowed-mods", mods.toLines());
        sender.sendPlainMessage(player.getName() + "의 모드 " + mods.size() + "개를 허용 목록으로 저장했습니다.");
        return true;
    }

    @Override
    public List<String> onTabComplete(CommandSender sender, Command command, String label, String[] args) {
        if (args.length == 2 && args[0].equals("save")) {
            return null; // The names of the players.
        }
        List<String> options = switch (args.length) {
            case 1 -> List.of("save", "test", "reload");
            case 2 -> args[0].equals("test") ? List.of("on", "off") : List.of();
            default -> List.of();
        };
        return StringUtil.copyPartialMatches(args[args.length - 1], options, new ArrayList<>());
    }
}
