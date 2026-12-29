package smp.modcheck.client;

import net.minecraft.network.FriendlyByteBuf;
import net.minecraft.network.codec.StreamCodec;
import net.minecraft.network.protocol.common.custom.CustomPacketPayload;
import net.minecraft.resources.Identifier;

/**
 * The server asks for the list of mods. The packet has no content.
 */
record ModListRequest() implements CustomPacketPayload {

    /** Has to be the same as REQUEST_CHANNEL in the plugin. */
    static final Type<ModListRequest> TYPE = new Type<>(Identifier.fromNamespaceAndPath("smpmodcheck", "request"));

    static final StreamCodec<FriendlyByteBuf, ModListRequest> CODEC = StreamCodec.unit(new ModListRequest());

    @Override
    public Type<ModListRequest> type() {
        return TYPE;
    }
}
