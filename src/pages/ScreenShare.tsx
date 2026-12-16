import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft, MonitorUp, MonitorStop, Smartphone, Wifi, ShieldCheck,
  AlertCircle, Volume2, Radio, ExternalLink, Copy, Check,
} from 'lucide-react';

type CaptureState = 'idle' | 'starting' | 'sharing' | 'error';

const ScreenShare = () => {
  const navigate = useNavigate();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [state, setState] = useState<CaptureState>('idle');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const stopCapture = useCallback(() => {
    setStream(current => {
      current?.getTracks().forEach(track => track.stop());
      return null;
    });
    setState('idle');
    setError('');
  }, []);

  const startCapture = useCallback(async () => {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setError('Screen capture is not supported in this browser. Try the latest version of Chrome or Edge on a computer.');
      setState('error');
      return;
    }

    setState('starting');
    setError('');

    try {
      const nextStream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 30, max: 60 } },
        audio: true,
      });

      const videoTrack = nextStream.getVideoTracks()[0];
      if (!videoTrack) {
        nextStream.getTracks().forEach(track => track.stop());
        throw new Error('The browser did not provide a video track.');
      }

      videoTrack.addEventListener('ended', () => {
        nextStream.getTracks().forEach(track => track.stop());
        setStream(null);
        setState('idle');
      }, { once: true });

      setStream(nextStream);
      setState('sharing');
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Could not start screen capture.';
      if (message.toLowerCase().includes('permission') || message.toLowerCase().includes('denied')) {
        setError('Screen capture permission was denied. Choose a screen or window in the browser prompt and allow sharing.');
      } else if (message.toLowerCase().includes('cancel')) {
        setError('');
        setState('idle');
      } else {
        setError(message);
        setState('error');
      }
    }
  }, []);

  useEffect(() => {
    if (videoRef.current && stream) {
      videoRef.current.srcObject = stream;
      void videoRef.current.play().catch(() => undefined);
    }
  }, [stream]);

  useEffect(() => () => {
    stream?.getTracks().forEach(track => track.stop());
  }, [stream]);

  const copyRoomNote = async () => {
    try {
      await navigator.clipboard.writeText('TOG\'s Web Screen Share');
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  const isSharing = state === 'sharing';

  return (
    <div className="min-h-screen relative overflow-hidden">
      <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
        <div className="absolute -top-32 left-1/3 w-[34rem] h-[34rem] rounded-full bg-primary/10 blur-[110px]" />
        <div className="absolute -bottom-40 right-0 w-[28rem] h-[28rem] rounded-full bg-cyan-500/5 blur-[100px]" />
      </div>

      <main className="relative z-10 max-w-6xl mx-auto px-4 py-6 sm:px-6 lg:px-8">
        <header className="flex items-center justify-between gap-3 mb-8">
          <button onClick={() => navigate('/')} className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors">
            <ArrowLeft className="w-4 h-4" /> Back to TOG's Web
          </button>
          <div className="flex items-center gap-2 rounded-full border border-amber-400/25 bg-amber-400/10 px-3 py-1.5 text-xs text-amber-200">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-300" />
            Local preview prototype
          </div>
        </header>

        <section className="max-w-3xl mb-8">
          <div className="inline-flex items-center gap-2 text-primary text-xs uppercase tracking-[0.2em] font-semibold mb-3">
            <Radio className="w-4 h-4" /> TOG's Web · Screen Share
          </div>
          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight mb-3">Share your screen</h1>
          <p className="text-muted-foreground text-sm sm:text-base leading-relaxed">
            Preview a screen or app window in TOG's Web. For an iPhone, mirror it to your Windows PC first, then choose the mirroring window below.
          </p>
        </section>

        <div className="grid lg:grid-cols-[minmax(0,1.6fr)_minmax(280px,0.8fr)] gap-5 items-start">
          <section className="glass-panel rounded-2xl p-3 sm:p-4">
            <div className="flex items-center justify-between gap-3 px-1 pb-3">
              <div className="flex items-center gap-2 text-sm font-medium">
                <MonitorUp className="w-4 h-4 text-primary" />
                Live preview
              </div>
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <span className={`w-2 h-2 rounded-full ${isSharing ? 'bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,.7)]' : 'bg-muted-foreground/50'}`} />
                {isSharing ? 'Capturing this device' : 'Not sharing'}
              </div>
            </div>

            <div className="relative aspect-video rounded-xl overflow-hidden bg-black/70 border border-white/10 flex items-center justify-center">
              {stream ? (
                <video ref={videoRef} autoPlay muted playsInline className="w-full h-full object-contain" />
              ) : (
                <div className="text-center px-6 py-12">
                  <div className="w-16 h-16 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center mx-auto mb-4">
                    <MonitorUp className="w-8 h-8 text-muted-foreground" />
                  </div>
                  <p className="text-sm font-medium text-white/85">Your preview will appear here</p>
                  <p className="text-xs text-white/45 mt-1">Choose a screen, window, or browser tab to begin.</p>
                </div>
              )}
              {isSharing && (
                <div className="absolute bottom-3 left-3 rounded-lg bg-black/70 border border-white/10 px-2.5 py-1.5 text-[11px] text-white flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-red-400 animate-pulse" />
                  Screen capture active
                </div>
              )}
            </div>

            {error && (
              <div role="alert" className="mt-3 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 mt-4">
              {!isSharing ? (
                <button onClick={startCapture} disabled={state === 'starting'}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60 transition-colors">
                  <MonitorUp className="w-4 h-4" />
                  {state === 'starting' ? 'Waiting for permission…' : 'Choose screen to share'}
                </button>
              ) : (
                <button onClick={stopCapture}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-destructive px-4 py-2.5 text-sm font-semibold text-destructive-foreground hover:bg-destructive/90 transition-colors">
                  <MonitorStop className="w-4 h-4" /> Stop sharing
                </button>
              )}
              <span className="text-xs text-muted-foreground inline-flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5" /> You control when capture starts and stops.
              </span>
            </div>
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
                <li className="flex gap-3"><span className="text-primary font-mono">03</span><span>Come back here and choose the Mirlow window in the browser's screen picker.</span></li>
              </ol>
              <a href="https://github.com/franciscogfsm/mirlow" target="_blank" rel="noreferrer"
                className="mt-4 inline-flex items-center gap-1.5 text-xs text-primary hover:underline">
                Mirlow project <ExternalLink className="w-3 h-3" />
              </a>
            </section>

            <section className="glass-panel rounded-2xl p-4">
              <div className="flex items-center gap-2 mb-3">
                <Wifi className="w-4 h-4 text-primary" />
                <h2 className="text-sm font-semibold">What works in this test</h2>
              </div>
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between gap-3"><span className="text-muted-foreground">Browser screen capture</span><span className="text-emerald-400">Available</span></div>
                <div className="flex items-center justify-between gap-3"><span className="text-muted-foreground">Local video preview</span><span className={isSharing ? 'text-emerald-400' : 'text-muted-foreground'}>{isSharing ? 'Active' : 'Ready'}</span></div>
                <div className="flex items-center justify-between gap-3"><span className="text-muted-foreground">Remote viewers / room links</span><span className="text-amber-300">Not connected yet</span></div>
                <div className="flex items-center justify-between gap-3"><span className="text-muted-foreground">Audio forwarding</span><span className="text-amber-300">Not connected yet</span></div>
              </div>
            </section>

            <section className="rounded-xl border border-amber-400/20 bg-amber-400/5 p-3">
              <p className="text-xs text-amber-100/90 leading-relaxed">
                <strong>Prototype notice:</strong> this first step previews the selected screen only in your browser. It does not broadcast to other visitors yet. The next step is adding secure WebRTC rooms and the local AirPlay receiver.
              </p>
            </section>
          </aside>
        </div>

        <footer className="mt-8 flex flex-wrap items-center justify-between gap-3 text-[11px] text-muted-foreground">
          <span>TOG's Web · Screen Share prototype</span>
          <button onClick={copyRoomNote} className="inline-flex items-center gap-1.5 hover:text-foreground">
            {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
            {copied ? 'Copied' : 'Copy feature name'}
          </button>
        </footer>
      </main>
    </div>
  );
};

export default ScreenShare;
