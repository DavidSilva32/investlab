import styles from "./celebration-stage.module.css";

/** Original SVG props move through a transparent, non-interactive viewport. */
export function FarolScene({
  id,
  phase,
  still,
}: {
  id: string;
  still?: boolean;
  phase: "opening" | "revealed" | "final";
}) {
  const paint = (name: string) => `url(#${id}-${name})`;
  return (
    <div
      className={styles.illustration}
      data-phase={phase}
      data-still={still || undefined}
      data-testid="reserve-lighthouse-art"
      aria-hidden="true"
    >
      <svg
        className={styles.landmark}
        viewBox="20 8 260 155"
        aria-hidden="true"
        focusable="false"
        fill="none"
      >
        <defs>
          <linearGradient id={`${id}-stone`} x1="0" y1="0" x2="1" y2=".35">
            <stop stopColor="#ECF5E8" />
            <stop offset=".48" stopColor="#B9D0D6" />
            <stop offset="1" stopColor="#6389AF" />
          </linearGradient>
          <linearGradient
            id={`${id}-beam`}
            x1="132"
            y1="56"
            x2="353"
            y2="54"
            gradientUnits="userSpaceOnUse"
          >
            <stop stopColor="#FFF1BA" stopOpacity=".88" />
            <stop offset=".4" stopColor="#F8B952" stopOpacity=".34" />
            <stop offset="1" stopColor="#F8B952" stopOpacity=".06" />
          </linearGradient>
          <linearGradient id={`${id}-beam-core`} x2="1" y2="0">
            <stop stopColor="#FFF4D1" stopOpacity=".88" />
            <stop offset="1" stopColor="#F9B956" stopOpacity="0" />
          </linearGradient>
          <radialGradient id={`${id}-halo`}>
            <stop stopColor="#FFE4A2" stopOpacity=".84" />
            <stop offset=".4" stopColor="#F7B858" stopOpacity=".35" />
            <stop offset="1" stopColor="#F6A44F" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${id}-shadow`}>
            <stop stopColor="#060E1B" stopOpacity=".9" />
            <stop offset="1" stopColor="#0A1122" stopOpacity="0" />
          </radialGradient>

          <radialGradient id={`${id}-pool`}>
            <stop stopColor="#447FBC" stopOpacity=".24" />
            <stop offset="1" stopColor="#75B7EE" stopOpacity="0" />
          </radialGradient>
        </defs>
        <ellipse cx="143" cy="148" rx="116" ry="18" fill={paint("pool")} />
        <ellipse
          cx="143"
          cy="145"
          rx="75"
          ry="11"
          stroke="#416D9F"
          strokeOpacity=".38"
          strokeWidth="1"
          strokeDasharray="35 8 2 9"
        />
        <path
          d="M58 144h13m118 11h13m-77 2h21"
          stroke="#547DA8"
          strokeOpacity=".66"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <ellipse
          className={styles.shelterGlow}
          cx="133"
          cy="126"
          rx="47"
          ry="21"
          fill={paint("halo")}
        />
        <g className={styles.beamLight}>
          <ellipse cx="132" cy="55" rx="51" ry="40" fill={paint("halo")} />
          <g className={styles.rotatingBeam}>
            <path d="M134 52 392 9v104L134 62Z" fill={paint("beam")} />
            <path
              d="M134 54 374 27v61L134 62Z"
              fill={paint("beam")}
              opacity=".46"
            />
            <path
              d="M134 55 365 44v26L134 60Z"
              fill={paint("beam-core")}
              opacity=".6"
            />
            <path
              d="m138 57 210 3"
              stroke="#FFEABE"
              strokeOpacity=".6"
              strokeDasharray="2 11"
              strokeLinecap="round"
            />
          </g>
        </g>
        <ellipse cx="133" cy="151" rx="52" ry="12" fill={paint("shadow")} />
        <path
          d="m89 148 11-9 25-4 40 1 17 7-12 10h-61Z"
          fill="#415570"
          stroke="#8199AE"
          strokeWidth="1.8"
        />
        <path
          d="m119 75 25 1 14 65h-54Z"
          fill={paint("stone")}
          stroke="#253957"
          strokeWidth="2.8"
          strokeLinejoin="round"
        />
        <path
          d="m116 89 29-8 5 18-39 12zm-6 31 42-12 3 12-49 15z"
          fill="#4972A0"
        />
        <path d="m133 76 12 2 13 62h-12Z" fill="#273856" opacity=".35" />
        <path
          d="M123 137v-15a7 7 0 0 1 14 0v15m-15-53h12m-12 5h8"
          fill="#273D60"
          stroke="#E8F1E9"
          strokeOpacity=".69"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
        <path
          d="M110 45h44v29h-44Z"
          fill="#2A4563"
          stroke="#ADC7D7"
          strokeWidth="2"
        />
        <rect
          className={styles.bulb}
          x="112"
          y="47"
          width="40"
          height="24"
          rx="2"
          fill="#FFE7A2"
        />
        <path
          d="M124 47v23m15-23v23m-28-12h41"
          stroke="#526479"
          strokeWidth="1.55"
        />
        <path
          d="M106 44 132 26l26 18Zm-4 27h60v5h-60Z"
          fill="#435B84"
          stroke="#C1D4DF"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path
          d="m112 43 20-13 12 13m-40 38h54m-57 62h63"
          stroke="#DBE6E6"
          strokeOpacity=".74"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        <path
          d="M132 26v-10l15 3-15 4"
          stroke="#FFD990"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        <g className={styles.litDetails}>
          <path
            d="M166 146 185 149m-79 4 54 1m-64 13 26 2m41-3 34 3"
            stroke="#F3BF71"
            strokeOpacity=".54"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
          <g className={styles.particles} fill="#FFDE9C">
            <circle cx="172" cy="48" r="1.4" />
            <circle cx="198" cy="64" r="1.3" />
            <circle cx="217" cy="44" r="1" />
            <circle cx="251" cy="62" r="1.7" />
            <circle cx="289" cy="49" r="1.2" />
            <circle cx="309" cy="63" r=".9" />
            <circle cx="330" cy="46" r="1" />
          </g>
          <path
            d="M180 57h5m-2.5-2.5v5m51-3h6m-3-3v6m35-12h5m-2.5-2.5v5"
            stroke="#FFE9B7"
            strokeWidth="1.15"
            strokeLinecap="round"
          />
        </g>
      </svg>
      <AchievementWalkingHero id={id} />
    </div>
  );
}

export function AchievementWalkingHero({
  id,
  standard = false,
}: {
  id: string;
  standard?: boolean;
}) {
  const heroPaint = (name: string) => `url(#${id}-hero-${name})`;
  return (
    <>
      {!standard && <span className={styles.travelLine} />}
      <svg
        className={
          standard ? `${styles.hero} ${styles.standardHero}` : styles.hero
        }
        viewBox="40 85 75 95"
        aria-hidden="true"
        focusable="false"
        fill="none"
      >
        <defs>
          <linearGradient
            id={`${id}-hero-metal`}
            x1=".13"
            y1="0"
            x2=".84"
            y2=".98"
          >
            <stop stopColor="#C5E5FF" />
            <stop offset=".28" stopColor="#92BFFF" />
            <stop offset=".67" stopColor="#5479DF" />
            <stop offset="1" stopColor="#334BA5" />
          </linearGradient>
          <linearGradient id={`${id}-hero-armor`} x2=".9" y2="1">
            <stop stopColor="#92BFFF" />
            <stop offset=".45" stopColor="#5275DE" />
            <stop offset="1" stopColor="#2B3F9B" />
          </linearGradient>
          <linearGradient id={`${id}-hero-visor`} x2=".15" y2="1">
            <stop stopColor="#294474" />
            <stop offset=".55" stopColor="#142653" />
            <stop offset="1" stopColor="#253B73" />
          </linearGradient>
          <radialGradient id={`${id}-hero-halo`}>
            <stop stopColor="#FFE4A2" stopOpacity=".84" />
            <stop offset=".4" stopColor="#F7B858" stopOpacity=".35" />
            <stop offset="1" stopColor="#F6A44F" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${id}-hero-shadow`}>
            <stop stopColor="#060E1B" stopOpacity=".9" />
            <stop offset="1" stopColor="#0A1122" stopOpacity="0" />
          </radialGradient>
        </defs>
        {!standard && (
          <g
            className={styles.drizzle}
            strokeLinecap="round"
            strokeWidth="1.15"
          >
            <path d="m45 101-4 8m15-17-4 9m69 18-4 8" stroke="#688CB3" />
            <path d="m42 125-4 7m71-30-4 9" stroke="#91ADCE" />
          </g>
        )}
        <g>
          <ellipse
            className={styles.gaitShadow}
            cx="73"
            cy="172"
            rx="29"
            ry="7"
            fill={heroPaint("shadow")}
          />
          <g className={styles.footA}>
            <path
              d="m66 149-2 11-7 4"
              stroke="#8FB8E5"
              strokeWidth="6"
              strokeLinecap="round"
            />
            <path
              d="M57 164q-4 1-7 5l13 1 3-6Z"
              fill="#4665B5"
              stroke="#C0E0F6"
              strokeWidth="1.25"
            />
          </g>
          <g className={styles.footB}>
            <path
              d="m79 150 3 13 8 3"
              stroke="#719ADB"
              strokeWidth="6"
              strokeLinecap="round"
            />
            <path
              d="m84 164 1 6 13 1q-2-5-8-6Z"
              fill="#4160AC"
              stroke="#A4CEF3"
              strokeWidth="1.25"
            />
          </g>
          <g className={styles.gaitBody}>
            <path
              d="M85 127q14-1 17 8l-8 14-10 2Z"
              fill="#2C438C"
              stroke="#80A6E3"
              strokeWidth="1.8"
            />
            <path
              d="m61 131-10 13m35-13 10 2"
              stroke="#86A9E7"
              strokeWidth="6"
              strokeLinecap="round"
            />
            <path
              d="M62 126q14-7 25 1l4 12-6 14H64l-8-10Z"
              fill={heroPaint("armor")}
              stroke="#BBD9FF"
              strokeWidth="1.8"
            />
            <path d="m70 133 11 3-5 4 4 7-11-5 3-4-5-2Z" fill="#ECF6FF" />
            <path
              d="M86 131v10l-4 9m-18-20-4 9"
              stroke="#A9C8F1"
              strokeOpacity=".66"
              strokeLinecap="round"
            />
            <path
              d="M71 104v-10"
              stroke="#9ABCFE"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <circle cx="71" cy="94" r="7" fill={heroPaint("halo")} />
            <circle cx="71" cy="94" r="2.6" fill="#FFE2A0" />
            <path
              d="M60 103q8-6 26-2l9 6 1 17-11 10H64q-13-1-13-12v-9q1-7 9-10Z"
              fill={heroPaint("metal")}
              stroke="#D5E9FC"
              strokeWidth="1.5"
            />
            <path
              d="M81 104q12 0 15 7v11q-1 6-9 10l-5-3q9-3 9-11v-5q0-6-10-9Z"
              fill="#3D57AC"
              fillOpacity=".8"
            />
            <path
              d="M56 115q1-7 7-8l16 1q8 1 9 7l-1 7q-1 5-8 6l-15-1q-8-1-8-7Z"
              fill={heroPaint("visor")}
              stroke="#6588D1"
              strokeWidth="1.1"
            />
            <path
              d="M61 112q8-2 17 0"
              stroke="#7A9EDD"
              strokeWidth="1.25"
              strokeOpacity=".65"
              strokeLinecap="round"
            />
            <path
              d="M61 119q3-5 6 0m7 0q3-5 6 0"
              stroke="#D3F4FF"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <path
              d="M90 112v8m-35 8 5 3"
              stroke="#BAD6F7"
              strokeWidth="1.15"
              strokeLinecap="round"
            />
            {!standard && (
              <g className={styles.lantern}>
                <ellipse
                  cx="99"
                  cy="156"
                  rx="25"
                  ry="9"
                  fill={heroPaint("halo")}
                  opacity=".46"
                />
                <circle cx="101" cy="132" r="26" fill={heroPaint("halo")} />
                <path
                  d="M97 129a4 4 0 1 1 8 0"
                  stroke="#FFE1A2"
                  strokeWidth="1.7"
                />
                <path
                  d="m95 129 11 0 3 10-3 4H95l-2-5Z"
                  fill="#A8603A"
                  stroke="#FFD17A"
                  strokeWidth="1.5"
                />
                <path d="M97 132h7l2 6-2 2h-7l-1-2Z" fill="#FFF1B2" />
                <path
                  d="M100 133v6m3-6v6"
                  stroke="#FFF8DE"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
              </g>
            )}
          </g>
        </g>
      </svg>
    </>
  );
}
