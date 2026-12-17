import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowLeft, MonitorUp, MonitorStop, Smartphone, Wifi, ShieldCheck,
  AlertCircle, Radio, ExternalLink, Copy, Check, Users, Link2,
} from "lucide-react";
import { signInAnonymously } from "firebase/auth";
import {
  get, onChildAdded, onChildRemoved, onDisconnect, onValue, push, ref,
  remove, set, type OnDisconnect, type Unsubscribe,
} from "firebase/database";
import { getScreenShareServices, isFirebaseConfigured } from "@/lib/firebase";

type SessionMode = "host" | "viewer";
type CaptureState = "idle" | "starting" | "sharing" | "joining" | "connected" | "error";

const ICE_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ],
  iceCandidatePoolSize: 4,
};

const makeRoomCode = () => {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const values = new Uint8Array(8);
  crypto.getRandomValues(values);
  return Array.from(values, (value) => alphabet[value % alphabet.length]).join("");
};

const getErrorMessage = (cause: unknown) => {
  const message = cause instanceof Error ? cause.message : String(cause);
  if (message.includes("auth/operation-not-allowed")) {
    return "Anonymous sign-in is disabled. In Firebase Console, open Authentication → Sign-in method and enable Anonymous.";
  }
  if (
    message.toLowerCase().includes("permission_denied") ||
    message.toLowerCase().includes("permission denied") ||
    message.toLowerCase().includes("insufficient permissions")
  ) {
    return "Firebase denied the request. Check that Anonymous Authentication is enabled and that database.rules.json has been published to Realtime Database.";
  }
  if (message.toLowerCase().includes("not configured")) return message;
  return message || "Something went wrong. Check your Firebase setup and try again.";
};

const ScreenShare = () => {
  const navigate = useNavigate();
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const viewerPeerRef = useRef<RTCPeerConnection | null>(null);
  const hostPeersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const unsubscribersRef = useRef<Unsubscribe[]>([]);
  const disconnectsRef = useRef<OnDisconnect[]>([]);
  const modeRef = useRef<SessionMode | null>(null);
  const roomCodeRef = useRef("");
  const userIdRef = useRef("");

  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [state, setState] = useState<CaptureState>("idle");
  const [role, setRole] = useState<SessionMode | null>(null);
  const [roomCode, setRoomCode] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [viewerCount, setViewerCount] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [playbackBlocked, setPlaybackBlocked] = useState(false);

  const rememberUnsubscribe = (unsubscribe: Unsubscribe) => {
    unsubscribersRef.current.push(unsubscribe);
  };

  const getSignedInUser = async () => {
    const services = getScreenShareServices();
    const user = services.auth.currentUser ?? (await signInAnonymously(services.auth)).user;
    return { ...services, user };
  };

  const stopSession = useCallback(async (reason?: string) => {
    const previousMode = modeRef.current;
    const previousCode = roomCodeRef.current;
    const previousUid = userIdRef.current;
    modeRef.current = null;
    roomCodeRef.current = "";

    unsubscribersRef.current.forEach((unsubscribe) => unsubscribe());
    unsubscribersRef.current = [];

    const peers = Array.from(hostPeersRef.current.values());
    hostPeersRef.current.clear();
    peers.forEach((peer) => peer.close());
    viewerPeerRef.current?.close();
    viewerPeerRef.current = null;

    const stream = localStreamRef.current;
    localStreamRef.current = null;
    stream?.getTracks().forEach((track) => track.stop());

    disconnectsRef.current.forEach((disconnect) => {
      void disconnect.cancel().catch(() => undefined);
    });
    disconnectsRef.current = [];

    if (previousMode && previousCode && isFirebaseConfigured) {
      try {
        const { database } = getScreenShareServices();
        if (previousMode === "host") {
          await Promise.all([
            remove(ref(database, "rooms/" + previousCode)),
            remove(ref(database, "signals/" + previousCode)),
          ]);
        } else if (previousUid) {
          await remove(ref(database, "rooms/" + previousCode + "/participants/" + previousUid));
        }
      } catch (cleanupError) {
        console.warn("Screen Share cleanup warning:", cleanupError);
      }
    }

    setLocalStream(null);
    setRemoteStream(null);
    setRole(null);
    setRoomCode("");
    setViewerCount(0);
    setPlaybackBlocked(false);
    setState("idle");
    setError(reason ?? "");
  }, []);

  useEffect(() => {
    const codeFromLink = new URLSearchParams(window.location.search).get("room");
    if (codeFromLink) setJoinCode(codeFromLink.toUpperCase());
  }, []);

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
      void localVideoRef.current.play().catch(() => undefined);
    }
  }, [localStream]);

  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
      void remoteVideoRef.current.play()
        .then(() => setPlaybackBlocked(false))
        .catch(() => setPlaybackBlocked(true));
    }
  }, [remoteStream]);

  useEffect(() => () => {
    unsubscribersRef.current.forEach((unsubscribe) => unsubscribe());
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    hostPeersRef.current.forEach((peer) => peer.close());
    viewerPeerRef.current?.close();
    // Firebase onDisconnect handlers remove the room or viewer membership if
    // the tab closes or loses its connection unexpectedly.
  }, []);

  const startHosting = useCallback(async () => {
    setBusy(true);
    setError("");
    setState("starting");

    let capturedStream: MediaStream | null = null;
    try {
      const { database, user } = await getSignedInUser();
      if (!navigator.mediaDevices?.getDisplayMedia) {
        throw new Error("Screen capture is not supported here. Use Chrome or Edge on your Windows PC.");
      }

      capturedStream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 30, max: 60 } },
        audio: true,
      });
      if (!capturedStream.getVideoTracks().length) {
        throw new Error("The browser did not provide a video track.");
      }

      let createdCode = "";
      for (let attempt = 0; attempt < 5 && !createdCode; attempt += 1) {
        const candidate = makeRoomCode();
        try {
          await set(ref(database, "rooms/" + candidate), {
            hostUid: user.uid,
            createdAt: Date.now(),
            status: "open",
            participants: { [user.uid]: "host" },
          });
          createdCode = candidate;
        } catch (createError) {
          if (attempt === 4) throw createError;
        }
      }
      if (!createdCode) throw new Error("Could not create a room. Please try again.");

      modeRef.current = "host";
      roomCodeRef.current = createdCode;
      userIdRef.current = user.uid;
      localStreamRef.current = capturedStream;
      setLocalStream(capturedStream);
      setRoomCode(createdCode);
      setRole("host");
      setState("sharing");

      const roomDisconnect = onDisconnect(ref(database, "rooms/" + createdCode));
      await roomDisconnect.remove();
      disconnectsRef.current.push(roomDisconnect);

      const signalsDisconnect = onDisconnect(ref(database, "signals/" + createdCode));
      await signalsDisconnect.remove();
      disconnectsRef.current.push(signalsDisconnect);

      const participantsRef = ref(database, "rooms/" + createdCode + "/participants");

      const createPeerForViewer = async (viewerUid: string) => {
        if (hostPeersRef.current.has(viewerUid) || !localStreamRef.current) return;

        const peer = new RTCPeerConnection(ICE_CONFIG);
        hostPeersRef.current.set(viewerUid, peer);
        localStreamRef.current.getTracks().forEach((track) => {
          peer.addTrack(track, localStreamRef.current as MediaStream);
        });

        const viewerCandidates: RTCIceCandidateInit[] = [];
        const addViewerCandidate = async (candidate: RTCIceCandidateInit) => {
          if (peer.remoteDescription) {
            await peer.addIceCandidate(new RTCIceCandidate(candidate));
          } else {
            viewerCandidates.push(candidate);
          }
        };

        peer.onicecandidate = (event) => {
          if (event.candidate) {
            void push(
              ref(database, "signals/" + createdCode + "/" + viewerUid + "/candidates/host"),
              event.candidate.toJSON(),
            ).catch((candidateError) => console.warn("Could not send host ICE candidate:", candidateError));
          }
        };

        const candidateUnsubscribe = onChildAdded(
          ref(database, "signals/" + createdCode + "/" + viewerUid + "/candidates/viewer"),
          (snapshot) => {
            const candidate = snapshot.val() as RTCIceCandidateInit | null;
            if (candidate) void addViewerCandidate(candidate).catch((candidateError) => console.warn(candidateError));
          },
        );
        rememberUnsubscribe(candidateUnsubscribe);

        let applyingAnswer = false;
        const answerUnsubscribe = onValue(
          ref(database, "signals/" + createdCode + "/" + viewerUid + "/answer"),
          async (snapshot) => {
            const answer = snapshot.val() as RTCSessionDescriptionInit | null;
            if (!answer || peer.remoteDescription || applyingAnswer) return;
            applyingAnswer = true;
            try {
              await peer.setRemoteDescription(new RTCSessionDescription(answer));
              for (const candidate of viewerCandidates.splice(0)) {
                await peer.addIceCandidate(new RTCIceCandidate(candidate));
              }
            } catch (answerError) {
              console.warn("Could not apply viewer answer:", answerError);
            }
          },
        );
        rememberUnsubscribe(answerUnsubscribe);

        const offer = await peer.createOffer();
        await peer.setLocalDescription(offer);
        await set(
          ref(database, "signals/" + createdCode + "/" + viewerUid + "/offer"),
          peer.localDescription?.toJSON() ?? offer.toJSON(),
        );
      };

      rememberUnsubscribe(onChildAdded(participantsRef, (snapshot) => {
        const viewerUid = snapshot.key;
        if (viewerUid && viewerUid !== user.uid && snapshot.val() === "viewer") {
          void createPeerForViewer(viewerUid).catch((peerError) => {
            setError("Could not connect a viewer: " + getErrorMessage(peerError));
          });
        }
      }));

      rememberUnsubscribe(onChildRemoved(participantsRef, (snapshot) => {
        const viewerUid = snapshot.key;
        if (!viewerUid || viewerUid === user.uid) return;
        const peer = hostPeersRef.current.get(viewerUid);
        peer?.close();
        hostPeersRef.current.delete(viewerUid);
        void remove(ref(database, "signals/" + createdCode + "/" + viewerUid)).catch(() => undefined);
      }));

      rememberUnsubscribe(onValue(participantsRef, (snapshot) => {
        setViewerCount(Math.max(0, snapshot.numChildren() - 1));
      }));

      capturedStream.getVideoTracks()[0].addEventListener("ended", () => {
        void stopSession("Screen capture stopped.");
      }, { once: true });
    } catch (cause) {
      capturedStream?.getTracks().forEach((track) => track.stop());
      await stopSession(getErrorMessage(cause));
      setState("error");
    } finally {
      setBusy(false);
    }
  }, [stopSession]);

  const joinRoom = useCallback(async () => {
    const code = joinCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (code.length !== 8) {
      setError("Enter the 8-character room code.");
      return;
    }

    setBusy(true);
    setError("");
    setState("joining");

    try {
      const { database, user } = await getSignedInUser();
      const roomRef = ref(database, "rooms/" + code);
      const participantRef = ref(database, "rooms/" + code + "/participants/" + user.uid);

      // Joining is allowed only while the room exists and is open. The
      // Realtime Database rules also require the viewer to add only their UID.
      await set(participantRef, "viewer");
      const roomSnapshot = await get(roomRef);
      if (!roomSnapshot.exists() || roomSnapshot.child("status").val() !== "open") {
        await remove(participantRef);
        throw new Error("That room is not available. Check the code and ask the host to start sharing.");
      }

      modeRef.current = "viewer";
      roomCodeRef.current = code;
      userIdRef.current = user.uid;
      setRoomCode(code);
      setRole("viewer");

      const participantDisconnect = onDisconnect(participantRef);
      await participantDisconnect.remove();
      disconnectsRef.current.push(participantDisconnect);

      const peer = new RTCPeerConnection(ICE_CONFIG);
      viewerPeerRef.current = peer;

      const hostCandidates: RTCIceCandidateInit[] = [];
      const addHostCandidate = async (candidate: RTCIceCandidateInit) => {
        if (peer.remoteDescription) {
          await peer.addIceCandidate(new RTCIceCandidate(candidate));
        } else {
          hostCandidates.push(candidate);
        }
      };

      peer.ontrack = (event) => {
        const incoming = event.streams[0] ?? new MediaStream([event.track]);
        setRemoteStream(incoming);
        setState("connected");
      };

      peer.onicecandidate = (event) => {
        if (event.candidate) {
          void push(
            ref(database, "signals/" + code + "/" + user.uid + "/candidates/viewer"),
            event.candidate.toJSON(),
          ).catch((candidateError) => console.warn("Could not send viewer ICE candidate:", candidateError));
        }
      };

      rememberUnsubscribe(onChildAdded(
        ref(database, "signals/" + code + "/" + user.uid + "/candidates/host"),
        (snapshot) => {
          const candidate = snapshot.val() as RTCIceCandidateInit | null;
          if (candidate) void addHostCandidate(candidate).catch((candidateError) => console.warn(candidateError));
        },
      ));

      let applyingOffer = false;
      rememberUnsubscribe(onValue(
        ref(database, "signals/" + code + "/" + user.uid + "/offer"),
        async (snapshot) => {
          const offer = snapshot.val() as RTCSessionDescriptionInit | null;
          if (!offer || peer.remoteDescription || applyingOffer) return;
          applyingOffer = true;
          try {
            await peer.setRemoteDescription(new RTCSessionDescription(offer));
            for (const candidate of hostCandidates.splice(0)) {
              await peer.addIceCandidate(new RTCIceCandidate(candidate));
            }
            const answer = await peer.createAnswer();
            await peer.setLocalDescription(answer);
            await set(
              ref(database, "signals/" + code + "/" + user.uid + "/answer"),
              peer.localDescription?.toJSON() ?? answer.toJSON(),
            );
          } catch (offerError) {
            setError("Could not answer the host's connection: " + getErrorMessage(offerError));
          }
        },
      ));

      rememberUnsubscribe(onValue(roomRef, (snapshot) => {
        if (!snapshot.exists() || snapshot.child("status").val() !== "open") {
          void stopSession("The host ended this screen-share room.");
        }
      }));

      setState("joining");
    } catch (cause) {
      await stopSession(getErrorMessage(cause));
      setState("error");
    } finally {
      setBusy(false);
    }
  }, [joinCode, stopSession]);

  const copyInvite = async () => {
    try {
      const invite = new URL(window.location.href);
      invite.searchParams.set("room", roomCode);
      await navigator.clipboard.writeText(invite.toString());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setError("Could not copy automatically. Share the room code instead: " + roomCode);
    }
  };

  const playRemote = async () => {
    if (!remoteVideoRef.current) return;
    try {
      await remoteVideoRef.current.play();
      setPlaybackBlocked(false);
    } catch {
      setPlaybackBlocked(true);
    }
  };

  const active = role !== null;
  const isHost = role === "host";
  const previewStream = isHost ? localStream : remoteStream;

  return (
    <div className="min-h-screen relative overflow-hidden">
      <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
        <div className="absolute -top-32 left-1/3 w-[34rem] h-[34rem] rounded-full bg-primary/10 blur-[110px]" />
        <div className="absolute -bottom-40 right-0 w-[28rem] h-[28rem] rounded-full bg-cyan-500/5 blur-[100px]" />
      </div>

      <main className="relative z-10 max-w-6xl mx-auto px-4 py-6 sm:px-6 lg:px-8">
        <header className="flex items-center justify-between gap-3 mb-8">
          <button onClick={() => navigate("/")} className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors">
            <ArrowLeft className="w-4 h-4" /> Back to TOG's Web
          </button>
          <div className="flex items-center gap-2 rounded-full border border-border/60 bg-background/40 px-3 py-1.5 text-xs text-muted-foreground">
            <span className={"w-1.5 h-1.5 rounded-full " + (active ? "bg-emerald-400" : "bg-muted-foreground/50")} />
            {active ? (isHost ? "You are sharing" : "Joined as viewer") : "Screen Mirror"}
          </div>
        </header>

        <section className="max-w-3xl mb-8">
          <div className="inline-flex items-center gap-2 text-primary text-xs uppercase tracking-[0.2em] font-semibold mb-3">
            <Radio className="w-4 h-4" /> Screen Mirror
          </div>
          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight mb-3">Share your screen</h1>
          <p className="text-muted-foreground text-sm sm:text-base leading-relaxed">
            Start a room on your PC, then send the code or invite link to viewers. For an iPhone, mirror it to your PC with Mirlow first.
          </p>
        </section>

        {!isFirebaseConfigured && (
          <div className="mb-5 flex items-start gap-3 rounded-xl border border-amber-400/30 bg-amber-400/10 p-4 text-sm">
            <AlertCircle className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
            <div>
              <strong>Firebase is not configured yet.</strong>
              <p className="text-muted-foreground mt-1">Add the Screen Mirror environment variables from the setup instructions, then restart the development server or rebuild the website.</p>
            </div>
          </div>
        )}

        <div className="grid lg:grid-cols-[minmax(0,1.6fr)_minmax(280px,0.8fr)] gap-5 items-start">
          <section className="glass-panel rounded-2xl p-3 sm:p-4">
            <div className="flex items-center justify-between gap-3 px-1 pb-3">
              <div className="flex items-center gap-2 text-sm font-medium">
                {isHost ? <MonitorUp className="w-4 h-4 text-primary" /> : <Users className="w-4 h-4 text-primary" />}
                {active ? (isHost ? "Your live screen" : "Host's screen") : "Live preview"}
              </div>
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <span className={"w-2 h-2 rounded-full " + (state === "sharing" || state === "connected" ? "bg-emerald-400" : "bg-muted-foreground/50")} />
                {state === "sharing" ? "Sharing" : state === "connected" ? "Connected" : state === "joining" ? "Connecting…" : "Not connected"}
              </div>
            </div>

            <div className="relative aspect-video rounded-xl overflow-hidden bg-black/80 border border-white/10 flex items-center justify-center">
              {previewStream ? (
                <video
                  ref={isHost ? localVideoRef : remoteVideoRef}
                  autoPlay
                  playsInline
                  muted={isHost}
                  controls={!isHost}
                  className="w-full h-full object-contain"
                />
              ) : (
                <div className="text-center px-6 py-12">
                  <div className="w-16 h-16 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center mx-auto mb-4">
                    <MonitorUp className="w-8 h-8 text-muted-foreground" />
                  </div>
                  <p className="text-sm font-medium text-white/85">
                    {role === "viewer" ? "Waiting for the host's screen…" : "Your preview will appear here"}
                  </p>
                  <p className="text-xs text-white/45 mt-1">Start a room or join one with an 8-character code.</p>
                </div>
              )}
              {isHost && state === "sharing" && (
                <div className="absolute bottom-3 left-3 rounded-lg bg-black/70 border border-white/10 px-2.5 py-1.5 text-[11px] text-white flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-red-400 animate-pulse" /> Screen capture active
                </div>
              )}
              {playbackBlocked && (
                <button onClick={playRemote} className="absolute inset-0 m-auto w-fit h-fit rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground">
                  Tap to play stream
                </button>
              )}
            </div>

            {error && (
              <div role="alert" className="mt-3 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {active ? (
              <div className="mt-4 rounded-xl border border-border/60 bg-background/25 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs text-muted-foreground">{isHost ? "Share this room code" : "You joined room"}</div>
                    <div className="font-mono text-2xl font-bold tracking-[0.2em] mt-1">{roomCode}</div>
                    {isHost && <div className="text-xs text-muted-foreground mt-1">{viewerCount} viewer{viewerCount === 1 ? "" : "s"} connected</div>}
                  </div>
                  {isHost && (
                    <button onClick={copyInvite} className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm hover:bg-secondary/50">
                      {copied ? <Check className="w-4 h-4" /> : <Link2 className="w-4 h-4" />}
                      {copied ? "Copied invite" : "Copy invite link"}
                    </button>
                  )}
                </div>
                <button onClick={() => void stopSession()} className="mt-4 inline-flex items-center gap-2 rounded-lg bg-destructive px-4 py-2.5 text-sm font-semibold text-destructive-foreground hover:bg-destructive/90">
                  <MonitorStop className="w-4 h-4" /> {isHost ? "Stop sharing and close room" : "Leave room"}
                </button>
              </div>
            ) : (
              <div className="mt-4 grid sm:grid-cols-2 gap-3">
                <div className="rounded-xl border border-border/60 bg-background/25 p-4">
                  <div className="flex items-center gap-2 mb-2 text-sm font-semibold"><MonitorUp className="w-4 h-4 text-primary" /> Host a room</div>
                  <p className="text-xs text-muted-foreground mb-4">Choose the screen or app window you want other people to see.</p>
                  <button onClick={() => void startHosting()} disabled={busy || !isFirebaseConfigured} className="w-full inline-flex justify-center items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50">
                    <MonitorUp className="w-4 h-4" /> {busy && state === "starting" ? "Starting…" : "Start sharing"}
                  </button>
                </div>
                <div className="rounded-xl border border-border/60 bg-background/25 p-4">
                  <div className="flex items-center gap-2 mb-2 text-sm font-semibold"><Users className="w-4 h-4 text-primary" /> Join a room</div>
                  <p className="text-xs text-muted-foreground mb-3">Enter the code the host shared with you.</p>
                  <input
                    value={joinCode}
                    onChange={(event) => setJoinCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8))}
                    placeholder="8-character code"
                    maxLength={8}
                    autoComplete="off"
                    className="w-full rounded-lg border border-border bg-background/60 px-3 py-2.5 text-center font-mono tracking-[0.2em] outline-none focus:ring-2 focus:ring-primary/40"
                  />
                  <button onClick={() => void joinRoom()} disabled={busy || !isFirebaseConfigured} className="mt-2 w-full inline-flex justify-center items-center gap-2 rounded-lg border border-border px-4 py-2.5 text-sm font-semibold hover:bg-secondary/50 disabled:opacity-50">
                    <Users className="w-4 h-4" /> {busy && state === "joining" ? "Joining…" : "Join room"}
                  </button>
                </div>
              </div>
            )}
          </section>

          <aside className="space-y-4">
            <section className="glass-panel rounded-2xl p-4">
              <div className="flex items-center gap-2 mb-3">
                <Smartphone className="w-4 h-4 text-primary" />
                <h2 className="text-sm font-semibold">Mirror an iPhone</h2>
              </div>
              <ol className="space-y-3 text-xs text-muted-foreground">
                <li className="flex gap-3"><span className="text-primary font-mono">01</span><span>Open Mirlow on your Windows PC.</span></li>
                <li className="flex gap-3"><span className="text-primary font-mono">02</span><span>On your iPhone, open Control Centre → Screen Mirroring and select your PC.</span></li>
                <li className="flex gap-3"><span className="text-primary font-mono">03</span><span>Click Start sharing and choose the Mirlow window in the browser's screen picker.</span></li>
                <li className="flex gap-3"><span className="text-primary font-mono">04</span><span>Send your room code or invite link to people watching remotely.</span></li>
              </ol>
              <a href="https://github.com/franciscogfsm/mirlow" target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-1.5 text-xs text-primary hover:underline">
                Mirlow project <ExternalLink className="w-3 h-3" />
              </a>
            </section>

            <section className="glass-panel rounded-2xl p-4">
              <div className="flex items-center gap-2 mb-3">
                <Wifi className="w-4 h-4 text-primary" />
                <h2 className="text-sm font-semibold">How the connection works</h2>
              </div>
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between gap-3"><span className="text-muted-foreground">Room codes and signaling</span><span className="text-emerald-400">Firebase</span></div>
                <div className="flex items-center justify-between gap-3"><span className="text-muted-foreground">Live video and audio</span><span className="text-emerald-400">WebRTC peer-to-peer</span></div>
                <div className="flex items-center justify-between gap-3"><span className="text-muted-foreground">Video stored in Firebase</span><span className="text-muted-foreground">No</span></div>
                <div className="flex items-center justify-between gap-3"><span className="text-muted-foreground">Room members</span><span>{active ? (isHost ? viewerCount + 1 : "Connected") : "Waiting"}</span></div>
              </div>
            </section>

            <section className="rounded-xl border border-amber-400/20 bg-amber-400/5 p-3">
              <p className="text-xs text-amber-100/90 leading-relaxed">
                <strong>First version limits:</strong> the host sends a separate WebRTC stream to each viewer, so start with 1–2 viewers. STUN is included, but there is no TURN relay yet; some restrictive networks may not connect. A TURN service may be needed for reliable connections everywhere.
              </p>
            </section>
            <div className="flex items-center gap-2 px-1 text-[11px] text-muted-foreground">
              <ShieldCheck className="w-3.5 h-3.5" /> Only the host and authenticated room members can access room signaling.
            </div>
          </aside>
        </div>

        <footer className="mt-8 flex flex-wrap items-center justify-between gap-3 text-[11px] text-muted-foreground">
          <span>Screen Mirror · Free Firebase signaling + direct WebRTC</span>
          <button onClick={() => navigate("/")} className="inline-flex items-center gap-1.5 hover:text-foreground">
            <ArrowLeft className="w-3 h-3" /> Back home
          </button>
        </footer>
      </main>
    </div>
  );
};

export default ScreenShare;
