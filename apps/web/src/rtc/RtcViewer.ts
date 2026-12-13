import type { IceServer } from '@relay/shared';

type SignalOut = (message: Record<string, unknown>) => void;

export class RtcViewer {
  private readonly iceServers: IceServer[];
  private policy: RTCIceTransportPolicy;
  private readonly send: SignalOut;
  private readonly onStream: (stream: MediaStream) => void;
  private readonly onState: (state: RTCPeerConnectionState) => void;
  private connection: RTCPeerConnection | null = null;
  private readonly queuedCandidates: RTCIceCandidateInit[] = [];

  constructor(
    iceServers: IceServer[],
    policy: RTCIceTransportPolicy,
    send: SignalOut,
    onStream: (stream: MediaStream) => void,
    onState: (state: RTCPeerConnectionState) => void,
  ) {
    this.iceServers = iceServers;
    this.policy = policy;
    this.send = send;
    this.onStream = onStream;
    this.onState = onState;
  }

  async receiveOffer(sdp: string): Promise<void> {
    this.connection?.close();
    const connection = new RTCPeerConnection({
      iceServers: this.iceServers,
      iceTransportPolicy: this.policy,
    });
    this.connection = connection;
    connection.addTransceiver('video', { direction: 'recvonly' });
    connection.addTransceiver('audio', { direction: 'recvonly' });
    connection.ontrack = (event) => {
      const stream = event.streams[0] ?? new MediaStream([event.track]);
      this.onStream(stream);
    };
    connection.onicecandidate = (event) => {
      if (event.candidate) {
        this.send({ v: 1, type: 'ice', candidate: event.candidate.toJSON() });
      }
    };
    connection.onconnectionstatechange = () =>
      this.onState(connection.connectionState);

    await connection.setRemoteDescription({ type: 'offer', sdp });
    for (const candidate of this.queuedCandidates.splice(0)) {
      await connection.addIceCandidate(candidate);
    }
    const answer = await connection.createAnswer();
    await connection.setLocalDescription(answer);
    if (!connection.localDescription?.sdp)
      throw new Error('Could not answer the stream offer.');
    this.send({ v: 1, type: 'answer', sdp: connection.localDescription.sdp });
  }

  async receiveCandidate(candidate: RTCIceCandidateInit): Promise<void> {
    if (!this.connection?.remoteDescription) {
      this.queuedCandidates.push(candidate);
      return;
    }
    await this.connection.addIceCandidate(candidate);
  }

  setPrivateMode(enabled: boolean): void {
    this.policy = enabled ? 'relay' : 'all';
    if (this.connection && !this.connection.localDescription) {
      this.connection.setConfiguration({
        ...this.connection.getConfiguration(),
        iceTransportPolicy: this.policy,
      });
    }
  }

  close(): void {
    this.connection?.close();
    this.connection = null;
    this.queuedCandidates.length = 0;
  }
}
