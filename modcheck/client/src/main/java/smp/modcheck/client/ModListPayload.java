package smp.modcheck.client;

import java.nio.charset.StandardCharsets;
import net.fabricmc.loader.api.FabricLoader;
import net.fabricmc.loader.api.ModContainer;
import net.fabricmc.loader.api.metadata.ModMetadata;
import net.minecraft.network.FriendlyByteBuf;
import net.minecraft.network.codec.StreamCodec;
import net.minecraft.network.protocol.common.custom.CustomPacketPayload;
import net.minecraft.resources.Identifier;

/**
 * The loaded mods, one "id version" per line. Nothing else is sent.
 *
 * <p>Servers accept up to 32767 bytes, which is enough for about 800 mods.
 */
record ModListPayload(String mods) implements CustomPacketPayload {

    /** Has to be the same as LIST_CHANNEL in the plugin. */
    static final Type<ModListPayload> TYPE = new Type<>(Identifier.fromNamespaceAndPath("smpmodcheck", "mods"));

    static final StreamCodec<FriendlyByteBuf, ModListPayload> CODEC = CustomPacketPayload.codec(
        (payload, buf) -> buf.writeBytes(payload.mods().getBytes(StandardCharsets.UTF_8)),
        buf -> new ModListPayload(buf.readCharSequence(buf.readableBytes(), StandardCharsets.UTF_8).toString())
    );

    static ModListPayload ofLoadedMods() {
        StringBuilder mods = new StringBuilder();
        for (ModContainer mod : FabricLoader.getInstance().getAllMods()) {
            ModMetadata metadata = mod.getMetadata();
            // Fabric also lists Java itself. It is not a mod, and its version depends on the computer.
            if (!metadata.getId().equals("java")) {
                mods.append(metadata.getId()).append(' ').append(metadata.getVersion().getFriendlyString()).append('\n');
            }
        }
        return new ModListPayload(mods.toString());
    }

    @Override
    public Type<ModListPayload> type() {
        return TYPE;
    }
}
