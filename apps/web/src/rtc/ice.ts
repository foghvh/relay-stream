import type { IceServer } from '@relay/shared';

export function hasTurnServer(iceServers: IceServer[]): boolean {
  return iceServers.some((server) => {
    const urls = Array.isArray(server.urls) ? server.urls : [server.urls];
    return urls.some(
      (url) => url.startsWith('turn:') || url.startsWith('turns:'),
    );
  });
}
