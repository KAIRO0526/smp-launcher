package smp.bedspawn;

import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import org.bukkit.Location;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.Listener;
import org.bukkit.event.player.PlayerQuitEvent;
import org.bukkit.event.player.PlayerRespawnEvent;
import org.bukkit.event.player.PlayerTeleportEvent;
import org.bukkit.event.player.PlayerTeleportEvent.TeleportCause;
import org.bukkit.plugin.java.JavaPlugin;

/**
 * Lets players with a bed or a charged respawn anchor respawn there, even if another plugin, such as one for random
 * spawns, wants to send them somewhere else. Players without one are left to the other plugins.
 */
public final class BedSpawnPlugin extends JavaPlugin implements Listener {

    /** Some plugins only teleport the player shortly after the respawn. This is how long that is prevented. */
    private static final int GUARD_TICKS = 3 * 20;

    /** Where the server wants to respawn the players whose respawn event is running. */
    private final Map<UUID, Location> bedLocations = new HashMap<>();

    /** The last tick in which other plugins may not teleport the player. */
    private final Map<UUID, Integer> guardedUntil = new HashMap<>();

    @Override
    public void onEnable() {
        getServer().getPluginManager().registerEvents(this, this);
    }

    /**
     * Runs before the other plugins, so the location is still the one next to the bed.
     */
    @EventHandler(priority = EventPriority.LOWEST)
    public void rememberBed(PlayerRespawnEvent event) {
        UUID id = event.getPlayer().getUniqueId();
        guardedUntil.remove(id);
        if (event.isBedSpawn() || event.isAnchorSpawn()) {
            bedLocations.put(id, event.getRespawnLocation().clone());
        } else if (event.isMissingRespawnBlock()) {
            getLogger().info(event.getPlayer().getName() + ": 침대가 없어졌거나 막혀 있어서 침대에서 살아나지 못합니다.");
        }
    }

    /**
     * MONITOR is not meant for changes, but plugins for random spawns often use HIGHEST, and this has to be after them.
     */
    @EventHandler(priority = EventPriority.MONITOR)
    public void restoreBed(PlayerRespawnEvent event) {
        UUID id = event.getPlayer().getUniqueId();
        Location bed = bedLocations.remove(id);
        if (bed == null) {
            return;
        }
        if (!bed.equals(event.getRespawnLocation())) {
            event.setRespawnLocation(bed);
            getLogger().info(event.getPlayer().getName() + ": 다른 플러그인이 바꾼 리스폰 위치를 침대로 되돌렸습니다.");
        }
        guardedUntil.put(id, getServer().getCurrentTick() + GUARD_TICKS);
    }

    /**
     * Commands like /tp and things like ender pearls have other causes, so they keep working.
     */
    @EventHandler(ignoreCancelled = true)
    public void keepAtBed(PlayerTeleportEvent event) {
        UUID id = event.getPlayer().getUniqueId();
        Integer lastTick = guardedUntil.get(id);
        if (lastTick == null || event.getCause() != TeleportCause.PLUGIN) {
            return;
        }
        if (getServer().getCurrentTick() > lastTick) {
            guardedUntil.remove(id);
            return;
        }
        event.setCancelled(true);
        getLogger().info(event.getPlayer().getName() + ": 침대에서 살아난 직후라서 다른 플러그인의 텔레포트를 막았습니다.");
    }

    @EventHandler
    public void onQuit(PlayerQuitEvent event) {
        guardedUntil.remove(event.getPlayer().getUniqueId());
    }
}
