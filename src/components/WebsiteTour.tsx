import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  Compass,
  Gamepad2,
  MessageCircle,
  Search,
  Settings,
  Sparkles,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import "./WebsiteTour.css";

const VERSION = "2";
const KEY = "tog.website-tour";

const steps: {
  icon: LucideIcon;
  title: string;
  description: string;
  target?: string;
  path: string;
}[] = [
  {
    icon: Sparkles,
    title: "Welcome to TOG's Web",
    description:
      "A customizable hub for browsing apps, games, entertainment, chat, and AI.",
    path: "/",
  },
  {
    icon: Compass,
    title: "Find your way around",
    description:
      "Use the home controls and menu to open apps, bookmarks, history, downloads, and settings.",
    target: '[data-tour-target="main-navigation"]',
    path: "/",
  },
  {
    icon: Search,
    title: "Search and browse",
    description:
      "The address bar can search the web or open a URL. Browser controls and tabs stay available above.",
    target:
      '[data-tour-target="address-bar"], [data-tour-target="search-bar"]',
    path: "/",
  },
  {
    icon: Gamepad2,
    title: "Explore your favorites",
    description:
      "Open Games in the hub to browse and launch available games.",
    target: '[data-tour-target="hub-games"]',
    path: "/",
  },
  {
    icon: MessageCircle,
    title: "Chat and AI",
    description:
      "Chat and AI are optional features. Their availability depends on the site's configured services.",
    target: '[data-tour-target="hub-chat"]',
    path: "/",
  },
  {
    icon: Settings,
    title: "Make it yours",
    description:
      "Settings includes themes, wallpapers, proxy preferences, privacy choices, and browser behavior.",
    target: '[data-tour-target="settings-area"]',
    path: "/settings",
  },
  {
    icon: UserRound,
    title: "Your account",
    description:
      "Accounts are optional. Create one to use the account features available on this site, or continue as a guest.",
    target: '[data-tour-target="account-area"]',
    path: "/account",
  },
];

export function restartWebsiteTour() {
  localStorage.removeItem(KEY);
  window.dispatchEvent(new Event("tog:restart-tour"));
}

type Spot = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export default function WebsiteTour() {
  const location = useLocation();
  const navigate = useNavigate();
  const locationRef = useRef(location);
  const startLocation = useRef("/");
  const cardRef = useRef<HTMLElement>(null);

  const [step, setStep] = useState<number | null>(null);
  const [accountPrompt, setAccountPrompt] = useState(false);
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const [targetMissing, setTargetMissing] = useState(false);
  const [spot, setSpot] = useState<Spot | null>(null);
  const [cardPosition, setCardPosition] = useState<{
    x: number;
    y: number;
  } | null>(null);

  useEffect(() => {
    locationRef.current = location;
  }, [location]);

  useEffect(() => {
    const open = () => {
      if (localStorage.getItem(KEY) === VERSION) return;

      const current = locationRef.current;
      startLocation.current =
        `${current.pathname}${current.search}${current.hash}`;

      setStep(0);
      setAccountPrompt(false);
    };

    open();
    window.addEventListener("tog:restart-tour", open);
    return () => window.removeEventListener("tog:restart-tour", open);
  }, []);

  useEffect(() => {
    if (step === null || accountPrompt) return;

    const current = steps[step];
    setTarget(null);
    setSpot(null);
    setCardPosition(null);
    setTargetMissing(false);

    if (location.pathname !== current.path) {
      navigate(current.path);
      return;
    }

    if (!current.target) return;

    window.dispatchEvent(
      new CustomEvent("tog:tour-step", {
        detail: { step },
      }),
    );

    let attempts = 0;
    let timer = 0;

    const findTarget = () => {
      const elements = Array.from(
        document.querySelectorAll<HTMLElement>(current.target!),
      );

      const element = elements.find((item) => {
        const rect = item.getBoundingClientRect();
        return (
          rect.width > 0 &&
          rect.height > 0 &&
          getComputedStyle(item).visibility !== "hidden"
        );
      });

      if (element) {
        element.scrollIntoView({
          behavior: "smooth",
          block: "center",
          inline: "nearest",
        });
        setTarget(element);
        return;
      }

      attempts++;

      if (attempts >= 60) {
        setTargetMissing(true);
        return;
      }

      timer = window.setTimeout(findTarget, 100);
    };

    timer = window.setTimeout(findTarget, 100);
    return () => window.clearTimeout(timer);
  }, [accountPrompt, location.pathname, navigate, step]);

  useLayoutEffect(() => {
    if (!target || !cardRef.current) return;

    const update = () => {
      const targetRect = target.getBoundingClientRect();
      const cardRect = cardRef.current!.getBoundingClientRect();

      if (targetRect.width === 0 || targetRect.height === 0) return;

      const margin = 14;
      const gap = 18;
      const padded = {
        x: targetRect.left - 8,
        y: targetRect.top - 8,
        width: targetRect.width + 16,
        height: targetRect.height + 16,
      };

      const candidates = [
        {
          x: padded.x + padded.width + gap,
          y: padded.y + padded.height / 2 - cardRect.height / 2,
        },
        {
          x: padded.x - cardRect.width - gap,
          y: padded.y + padded.height / 2 - cardRect.height / 2,
        },
        {
          x: padded.x + padded.width / 2 - cardRect.width / 2,
          y: padded.y + padded.height + gap,
        },
        {
          x: padded.x + padded.width / 2 - cardRect.width / 2,
          y: padded.y - cardRect.height - gap,
        },
      ];

      const fitting = candidates.find(
        (position) =>
          position.x >= margin &&
          position.x + cardRect.width <= window.innerWidth - margin &&
          position.y >= margin &&
          position.y + cardRect.height <= window.innerHeight - margin,
      );

      const position =
        fitting ??
        candidates
          .map((candidate) => ({
            ...candidate,
            score:
              Math.max(0, margin - candidate.x) +
              Math.max(
                0,
                candidate.x +
                  cardRect.width -
                  window.innerWidth +
                  margin,
              ) +
              Math.max(0, margin - candidate.y) +
              Math.max(
                0,
                candidate.y +
                  cardRect.height -
                  window.innerHeight +
                  margin,
              ),
          }))
          .sort((a, b) => a.score - b.score)[0];

      setSpot(padded);
      setCardPosition({
        x: Math.max(
          margin,
          Math.min(
            position.x,
            window.innerWidth - cardRect.width - margin,
          ),
        ),
        y: Math.max(
          margin,
          Math.min(
            position.y,
            window.innerHeight - cardRect.height - margin,
          ),
        ),
      });
    };

    update();

    const observer = new ResizeObserver(update);
    observer.observe(target);

    if (cardRef.current) observer.observe(cardRef.current);

    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [target, step]);

  const finish = () => {
    localStorage.setItem(KEY, VERSION);
    setStep(null);
    setTarget(null);
    setAccountPrompt(false);
    navigate(startLocation.current);
  };

  const createAccount = () => {
    localStorage.setItem(KEY, VERSION);
    setStep(null);
    setTarget(null);
    navigate("/account?mode=sign-up");
  };

  if (step === null) return null;

  const current = steps[step];
  const Icon = accountPrompt ? UserRound : current.icon;
  const centered =
    step === 0 || accountPrompt || targetMissing || !target || !spot;

  const cardStyle = centered
    ? undefined
    : cardPosition
      ? { left: cardPosition.x, top: cardPosition.y }
      : { visibility: "hidden" as const };

  const arrow = (() => {
    if (
      !spot ||
      !cardPosition ||
      !cardRef.current
    ) {
      return null;
    }

    const cardRect = cardRef.current.getBoundingClientRect();
    const targetX = spot.x + spot.width / 2;
    const targetY = spot.y + spot.height / 2;
    const cardX = cardRect.left + cardRect.width / 2;
    const cardY = cardRect.top + cardRect.height / 2;

    const dx = targetX - cardX;
    const dy = targetY - cardY;

    let startX = cardX;
    let startY = cardY;

    if (Math.abs(dx) >= Math.abs(dy)) {
      startX = dx > 0 ? cardRect.right : cardRect.left;
      startY = cardY;
    } else {
      startX = cardX;
      startY = dy > 0 ? cardRect.bottom : cardRect.top;
    }

    const bend = 36;
    const controlX =
      Math.abs(dx) >= Math.abs(dy)
        ? startX + Math.sign(dx) * bend
        : startX;

    const controlY =
      Math.abs(dx) >= Math.abs(dy)
        ? startY
        : startY + Math.sign(dy) * bend;

    return `M ${startX} ${startY} Q ${controlX} ${controlY} ${targetX} ${targetY}`;
  })();

  return (
    <div className="website-tour-layer" aria-live="polite">
      {spot && (
        <svg className="website-tour-dimmer" aria-hidden="true">
          <defs>
            <mask id="website-tour-mask">
              <rect width="100%" height="100%" fill="white" />
              <rect
                x={spot.x}
                y={spot.y}
                width={spot.width}
                height={spot.height}
                rx="14"
                fill="black"
              />
            </mask>
          </defs>
          <rect
            width="100%"
            height="100%"
            fill="rgba(3, 3, 12, 0.76)"
            mask="url(#website-tour-mask)"
          />
        </svg>
      )}

      {!spot && (
        <div className="website-tour-dimmer-solid" aria-hidden="true" />
      )}

      {spot && (
        <>
          <div
            className="website-tour-spotlight"
            style={{
              left: spot.x,
              top: spot.y,
              width: spot.width,
              height: spot.height,
            }}
            aria-hidden="true"
          />

          {arrow && (
            <svg className="website-tour-arrow" aria-hidden="true">
              <defs>
                <marker
                  id="website-tour-arrowhead"
                  markerWidth="10"
                  markerHeight="10"
                  refX="8"
                  refY="5"
                  orient="auto"
                >
                  <path
                    d="M 0 0 L 10 5 L 0 10 z"
                    fill="rgba(220, 205, 255, 0.98)"
                  />
                </marker>
              </defs>
              <path d={arrow} markerEnd="url(#website-tour-arrowhead)" />
            </svg>
          )}
        </>
      )}

      <section
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-label="Website tour"
        className={`website-tour-card ${
          centered ? "website-tour-card-centered" : ""
        }`}
        style={cardStyle}
      >
        <div
          className="website-tour-progress"
          aria-label={`Step ${step + 1} of ${steps.length}`}
        >
          {steps.map((_, index) => (
            <span
              key={index}
              className={index <= step ? "website-tour-progress-active" : ""}
            />
          ))}
        </div>

        {accountPrompt ? (
          <>
            <div className="website-tour-heading">
              <Icon aria-hidden="true" />
              <h2>Want to make an account?</h2>
            </div>

            <p className="website-tour-description">
              An account lets you use the account and profile features supported
              by TOG&apos;s Web. You can keep using guest-friendly features
              without one.
            </p>

            <div className="website-tour-account-actions">
              <button
                type="button"
                onClick={finish}
                className="website-tour-secondary"
              >
                Continue as Guest
              </button>
              <button
                type="button"
                onClick={createAccount}
                className="website-tour-primary"
              >
                Create an Account
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="website-tour-heading">
              <Icon aria-hidden="true" />
              <div>
                <p className="website-tour-step">
                  Step {step + 1} of {steps.length}
                </p>
                <h2>{current.title}</h2>
              </div>
            </div>

            <p className="website-tour-description">
              {current.description}
            </p>

            {targetMissing && (
              <p className="website-tour-unavailable">
                This feature is unavailable in the current view, so no broken
                spotlight is displayed.
              </p>
            )}

            <div className="website-tour-actions">
              <button
                type="button"
                onClick={finish}
                className="website-tour-skip"
              >
                Skip tour
              </button>

              <div className="website-tour-buttons">
                {step > 0 && (
                  <button
                    type="button"
                    onClick={() => setStep(step - 1)}
                    className="website-tour-back"
                  >
                    Back
                  </button>
                )}

                <button
                  type="button"
                  onClick={() =>
                    step === steps.length - 1
                      ? setAccountPrompt(true)
                      : setStep(step + 1)
                  }
                  className="website-tour-primary"
                >
                  {step === steps.length - 1 ? "Finish" : "Next →"}
                </button>
              </div>
            </div>
          </>
        )}

        <button
          type="button"
          onClick={finish}
          className="website-tour-close"
          aria-label="Close tour"
        >
          ×
        </button>
      </section>
    </div>
  );
}