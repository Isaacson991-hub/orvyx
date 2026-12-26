import { getUserSettings } from "@/lib/settings";
import { listProviderStatuses } from "@/providers/service";
import { getProviderCapabilities } from "./provider-capabilities";
import type { ProviderDescriptor } from "./types";

/**
 * ProviderRegistry: único ponto que reúne os provedores configurados do usuário
 * com suas capacidades técnicas reais. O motor local está sempre disponível.
 */
export async function listProviderDescriptors(userId: string): Promise<ProviderDescriptor[]> {
  const [statuses, settings] = await Promise.all([listProviderStatuses(userId), getUserSettings(userId)]);
  void settings;
  return statuses.providers.map((status) => {
    const isLocal = status.id === "local";
    const model = status.model || (isLocal ? "orvyx-local-v1" : "");
    return {
      id: status.id,
      name: status.name,
      kind: isLocal ? "local" : "external",
      model,
      enabled: isLocal ? true : status.enabled,
      configured: isLocal ? true : status.hasKey,
      // O motor local está sempre disponível. Provedores externos com falha de
      // configuração (chave/modelo) ficam indisponíveis até correção ou novo teste.
      available: isLocal ? true : status.enabled && status.hasKey && status.available,
      capabilities: getProviderCapabilities(status.id, model),
    };
  });
}

export async function getProviderDescriptor(userId: string, provider: string): Promise<ProviderDescriptor | null> {
  const descriptors = await listProviderDescriptors(userId);
  return descriptors.find((descriptor) => descriptor.id === provider) ?? null;
}
