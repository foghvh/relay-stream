/** Publishes a captured MediaStream to a MediaMTX WHIP endpoint. */
export class WhipPublisher {
  private readonly peer: RTCPeerConnection;
  private resourceUrl: string | null = null;

  private constructor(stream: MediaStream) {
    this.peer = new RTCPeerConnection({ iceServers: [] });
    for (const track of stream.getTracks()) this.peer.addTrack(track, stream);
    for (const transceiver of this.peer.getTransceivers()) {
      const capabilities = RTCRtpSender.getCapabilities(transceiver.receiver.track.kind);
      if (!capabilities) continue;
      const preferred = capabilities.codecs.filter((codec) =>
        transceiver.receiver.track.kind === 'video'
          ? codec.mimeType.toLowerCase() === 'video/h264'
          : codec.mimeType.toLowerCase() === 'audio/opus',
      );
      if (preferred.length > 0) {
        transceiver.setCodecPreferences([
          ...preferred,
          ...capabilities.codecs.filter((codec) => !preferred.includes(codec)),
        ]);
      }
    }
  }

  static async start(
    baseUrl: string,
    path: string,
    stream: MediaStream,
  ): Promise<WhipPublisher> {
    const endpoint = `${baseUrl.replace(/\/$/, '')}/${path}/whip`;
    const publisher = new WhipPublisher(stream);
    try {
      const offer = await publisher.peer.createOffer();
      await publisher.peer.setLocalDescription(offer);
      await waitForIceGathering(publisher.peer);

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/sdp' },
        body: publisher.peer.localDescription?.sdp,
      });
      if (!response.ok) {
        throw new Error(`Media server returned HTTP ${response.status}.`);
      }

      const location = response.headers.get('Location');
      publisher.resourceUrl = location
        ? new URL(location, endpoint).href
        : null;
      await publisher.peer.setRemoteDescription({
        type: 'answer',
        sdp: await response.text(),
      });
      await waitForConnection(publisher.peer);
      return publisher;
    } catch (error) {
      publisher.close();
      throw error;
    }
  }

  async replaceStream(stream: MediaStream) {
    const senders = this.peer.getSenders();
    const replacements = stream.getTracks().map(async (track) => {
      const sender = senders.find((item) => item.track?.kind === track.kind);
      if (sender) await sender.replaceTrack(track);
    });
    await Promise.all(replacements);
  }

  close() {
    if (this.resourceUrl) {
      void fetch(this.resourceUrl, { method: 'DELETE' }).catch(() => undefined);
      this.resourceUrl = null;
    }
    this.peer.close();
  }
}

function waitForConnection(peer: RTCPeerConnection): Promise<void> {
  if (peer.connectionState === 'connected') return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error('Media server did not establish the WebRTC connection.'));
    }, 15_000);
    const onStateChange = () => {
      if (peer.connectionState === 'connected') {
        cleanup();
        resolve();
      } else if (peer.connectionState === 'failed' || peer.connectionState === 'closed') {
        cleanup();
        reject(new Error('Media server did not establish the WebRTC connection.'));
      }
    };
    const cleanup = () => {
      window.clearTimeout(timeout);
      peer.removeEventListener('connectionstatechange', onStateChange);
    };
    peer.addEventListener('connectionstatechange', onStateChange);
  });
}

function waitForIceGathering(peer: RTCPeerConnection): Promise<void> {
  if (peer.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error('Timed out while gathering local ICE candidates.'));
    }, 10_000);
    const onStateChange = () => {
      if (peer.iceGatheringState === 'complete') {
        cleanup();
        resolve();
      }
    };
    const cleanup = () => {
      window.clearTimeout(timeout);
      peer.removeEventListener('icegatheringstatechange', onStateChange);
    };
    peer.addEventListener('icegatheringstatechange', onStateChange);
  });
}
