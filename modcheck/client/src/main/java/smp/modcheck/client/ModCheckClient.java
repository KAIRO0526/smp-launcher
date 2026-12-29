package smp.modcheck.client;

import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.networking.v1.ClientConfigurationNetworking;
import net.fabricmc.fabric.api.networking.v1.PayloadTypeRegistry;

/**
 * Sends the list of the loaded mods to a server which asks for it. Only our plugin asks,
 * so other servers receive nothing.
 */
public final class ModCheckClient implements ClientModInitializer {

    @Override
    public void onInitializeClient() {
        PayloadTypeRegistry.clientboundConfiguration().register(ModListRequest.TYPE, ModListRequest.CODEC);
        PayloadTypeRegistry.serverboundConfiguration().register(ModListPayload.TYPE, ModListPayload.CODEC);

        ClientConfigurationNetworking.registerGlobalReceiver(ModListRequest.TYPE,
            (request, context) -> context.responseSender().sendPacket(ModListPayload.ofLoadedMods()));
    }
}
