// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import type { EndpointProfile } from '@core/types';
import { isChatProviderProtocol, isImageProviderProtocol, isRunningHubProtocol } from '@core/model-registry';

type EndpointSelections = {
  activeEndpointId: string;
  activeChatEndpointId?: string | undefined;
  activeRunningHubEndpointId?: string | undefined;
};

export function resolveEndpointSelections(
  endpoints: ReadonlyArray<EndpointProfile>,
  current: EndpointSelections,
  preferredId?: string,
): EndpointSelections {
  const select = (
    activeId: string | undefined,
    accepts: (protocol: EndpointProfile['protocol']) => boolean,
  ): string | undefined => {
    const group = endpoints.filter((ep) => accepts(ep.protocol));
    return (
      group.find((ep) => ep.id === activeId)?.id ??
      group.find((ep) => ep.id === preferredId)?.id ??
      group[0]?.id
    );
  };
  return {
    activeEndpointId: select(current.activeEndpointId, isImageProviderProtocol) ?? '',
    activeChatEndpointId: select(current.activeChatEndpointId, isChatProviderProtocol),
    activeRunningHubEndpointId: select(current.activeRunningHubEndpointId, isRunningHubProtocol),
  };
}
