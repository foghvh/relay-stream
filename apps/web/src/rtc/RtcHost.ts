import type { IceServer } from '@relay/shared';

type SignalOut = (message: Record<string, unknown>) => void;

type Peer = {
  connection: RTCPeerConnection;
  queuedCandidates: RTCIceCandidateInit[];
  saver: boolean;
  disconnectTimer: number | null;
  restarting: boolean;
};

export class RtcHost {
  private stream: MediaStream;
  private readonly iceServers: IceServer[];
  private readonly policy: RTCIceTransportPolicy;
  private readonly send: SignalOut;
  private maxBitrate: number;
  private maxFramerate: number;
  private readonly peers = new Map<string, Peer>();

  constructor(
    stream: MediaStream,
    iceServers: IceServer[],
    policy: RTCIceTransportPolicy,
    send: SignalOut,
    maxBitrate = 4_500_000,
    maxFramerate = 30,
  ) {
    this.stream = stream;
    this.iceServers = iceServers;
    this.policy = policy;
    this.send = send;
    this.maxBitrate = maxBitrate;
    this.maxFramerate = maxFramerate;
  }

  async addViewer(viewerId: string): Promise<void> {
    this.removeViewer(viewerId);
    const connection = new RTCPeerConnection({
      iceServers: this.iceServers,
      iceTransportPolicy: this.policy,
    });
    const peer: Peer = {
      connection,
      queuedCandidates: [],
      saver: false,
      disconnectTimer: null,
      restarting: false,
    };
    this.peers.set(viewerId, peer);

    for (const track of this.stream.getTracks()) {
      connection.addTransceiver(track, {
        direction: 'sendonly',
        streams: [this.stream],
      });
    }
    await this.applySenderParameters(peer);
    connection.onicecandidate = (event) => {
      if (event.candidate) {
        this.send({
          v: 1,
          type: 'ice',
          to: viewerId,
          candidate: event.candidate.toJSON(),
        });
      }
    };
    connection.onconnectionstatechange = () => {
      if (connection.connectionState === 'connected') {
        if (peer.disconnectTimer !== null)
          window.clearTimeout(peer.disconnectTimer);
        peer.disconnectTimer = null;
      } else if (connection.connectionState === 'disconnected') {
        if (peer.disconnectTimer === null) {
          peer.disconnectTimer = window.setTimeout(() => {
            peer.disconnectTimer = null;
            if (connection.connectionState === 'disconnected') {
              void this.restart(viewerId);
            }
          }, 3_000);
        }
      } else if (connection.connectionState === 'failed') {
        void this.restart(viewerId);
      }
    };

    const offer = await connection.createOffer();
    await connection.setLocalDescription(offer);
    if (!connection.localDescription?.sdp)
      throw new Error('Could not create a stream offer.');
    this.send({
      v: 1,
      type: 'offer',
      to: viewerId,
      sdp: connection.localDescription.sdp,
    });
  }

  async receiveAnswer(viewerId: string, sdp: string): Promise<void> {
    const peer = this.peers.get(viewerId);
    if (!peer) return;
    await peer.connection.setRemoteDescription({ type: 'answer', sdp });
    await this.flushCandidates(peer);
    peer.restarting = false;
  }

  async receiveCandidate(
    viewerId: string,
    candidate: RTCIceCandidateInit,
  ): Promise<void> {
    const peer = this.peers.get(viewerId);
    if (!peer) return;
    if (!peer.connection.remoteDescription)
      peer.queuedCandidates.push(candidate);
    else await peer.connection.addIceCandidate(candidate);
  }

  removeViewer(viewerId: string): void {
    const peer = this.peers.get(viewerId);
    if (!peer) return;
    if (peer.disconnectTimer !== null)
      window.clearTimeout(peer.disconnectTimer);
    peer.connection.close();
    this.peers.delete(viewerId);
  }

  async replaceStream(stream: MediaStream): Promise<void> {
    this.stream = stream;
    for (const peer of this.peers.values()) {
      const senders = peer.connection.getSenders();
      for (const sender of senders) {
        if (!sender.track) continue;
        const replacement = stream
          .getTracks()
          .find((track) => track.kind === sender.track?.kind);
        if (!replacement) await sender.replaceTrack(null);
      }
      for (const track of stream.getTracks()) {
        const sender = senders.find((item) => item.track?.kind === track.kind);
        if (sender) await sender.replaceTrack(track);
      }
    }
  }

  async setQuality(viewerId: string, saver: boolean): Promise<void> {
    const peer = this.peers.get(viewerId);
    if (!peer) return;
    peer.saver = saver;
    await this.applySenderParameters(peer);
  }

  async setPreset(maxBitrate: number, maxFramerate: number): Promise<void> {
    this.maxBitrate = maxBitrate;
    this.maxFramerate = maxFramerate;
    for (const peer of this.peers.values())
      await this.applySenderParameters(peer);
  }

  private async applySenderParameters(peer: Peer): Promise<void> {
    for (const sender of peer.connection.getSenders()) {
      if (!sender.track) continue;
      const parameters = sender.getParameters();
      const encoding = parameters.encodings?.[0];
      if (!encoding) continue;
      encoding.maxBitrate = Math.round(
        this.maxBitrate * (peer.saver ? 0.4 : 1),
      );
      if (sender.track.kind === 'video') {
        encoding.scaleResolutionDownBy = peer.saver ? 2 : 1;
        encoding.maxFramerate = this.maxFramerate;
      }
      await sender.setParameters(parameters);
    }
  }

  close(): void {
    for (const viewerId of this.peers.keys()) this.removeViewer(viewerId);
  }

  private async restart(viewerId: string): Promise<void> {
    const peer = this.peers.get(viewerId);
    if (!peer || peer.restarting) return;
    peer.restarting = true;
    try {
      await peer.connection.setLocalDescription(
        await peer.connection.createOffer({ iceRestart: true }),
      );
      if (peer.connection.localDescription?.sdp) {
        this.send({
          v: 1,
          type: 'offer',
          to: viewerId,
          sdp: peer.connection.localDescription.sdp,
        });
      }
    } catch {
      this.removeViewer(viewerId);
    }
  }

  private async flushCandidates(peer: Peer): Promise<void> {
    for (const candidate of peer.queuedCandidates.splice(0)) {
      await peer.connection.addIceCandidate(candidate);
    }
  }
}
