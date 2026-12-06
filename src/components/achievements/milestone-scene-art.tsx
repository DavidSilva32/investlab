import styles from "./milestone-scene-art.module.css";

export type MilestoneArtId =
  "first-month-reviewed" | "wealth-10000" | "wealth-50000" | "wealth-100000";

export type MilestoneArtPhase = "opening" | "revealed" | "final";

function Calendar() {
  return (
    <>
      <path className={styles.ground} d="M62 156h232" />
      <g className={styles.sheet} data-art="calendar">
        <rect
          x="105"
          y="37"
          width="133"
          height="113"
          rx="18"
          className={styles.plane}
        />
        <path d="M106 68h131m-103-39v18m73-18v18" className={styles.edge} />
        <path
          d="M125 98h14m-14 25h14m17-25h14m-14 25h14m17-25h14"
          className={styles.grid}
        />
        <path d="m125 96 5 5 10-12" className={styles.firstCheck} />
        <path d="m156 96 5 5 10-12" className={styles.secondCheck} />
        <g className={styles.seal} data-art="calendar-stamp">
          <circle cx="219" cy="122" r="29" className={styles.medallion} />
          <circle cx="219" cy="122" r="22" className={styles.sealEdge} />
          <path d="m208 122 7 7 15-17" className={styles.thirdCheck} />
        </g>
      </g>
      <g className={styles.paper} data-art="paper">
        <path d="m82 70 8 3-2 12-8-3zM69 106l10-5 4 7-10 5zM86 138l9 2-2 8-9-2zM264 80l7-8 6 6-7 8zM274 115l11 1-1 8-11-1zM257 138l6 3-5 10-6-3z" />
      </g>
    </>
  );
}

function Wealth({
  variant,
}: {
  variant: "wealth-10000" | "wealth-50000" | "wealth-100000";
}) {
  const isBase = variant === "wealth-10000";
  const isConstellation = variant === "wealth-100000";

  return (
    <>
      <path className={styles.ground} d="M42 161h268" />
      {!isBase && (
        <g className={styles.horizon} data-art="horizon">
          <path
            d="m45 133 42-20 34 12 48-24 27 15 30-11 26 16 54-18v30z"
            className={styles.horizonFill}
          />
          <path
            d="m45 133 42-20 34 12 48-24 27 15 30-11 26 16 54-18"
            className={styles.edge}
          />
          <path
            d="M63 130h3m27-7h3m25 7h3m18-8h3m83 1h3m30 4h3m17-9h3m16 4h3"
            className={styles.lights}
          />
        </g>
      )}
      <g
        className={styles.foundation}
        data-art={isBase ? "pedestal" : "lookout"}
      >
        {isBase ? (
          <>
            <path
              d="m129 145 22-23h51l22 23-12 16h-71z"
              className={styles.plane}
            />
            <path
              d="m130 145 22-9h49l22 9m-82 16 11-25m60 25-11-25"
              className={styles.edge}
            />
          </>
        ) : (
          <>
            <path
              d="m110 141 30-17h72l30 17-15 12H125z"
              className={styles.plane}
            />
            <path
              d="m127 162 12-19m86 19-12-19m-87-18v-15m26 9v-14m48 14v-14m26 20v-15m-100 0 27-7h46l27 7m-100 15 27-7h46l27 7"
              className={styles.edge}
            />
          </>
        )}
      </g>
      {isConstellation && (
        <g className={styles.constellation} data-art="constellation">
          <path
            d="m100 84 24-50 42-12 60 16 30 49-50-5-34-31-26 37-46-4"
            vectorEffect="non-scaling-stroke"
          />
          <g className={styles.stars}>
            <circle cx="100" cy="84" r="3" />
            <circle cx="124" cy="34" r="3" />
            <circle cx="166" cy="22" r="4" />
            <circle cx="226" cy="38" r="3" />
            <circle cx="256" cy="87" r="4" />
            <circle cx="206" cy="82" r="3" />
            <circle cx="146" cy="88" r="3" />
          </g>
        </g>
      )}
      <g className={styles.emblem} data-art="wealth-emblem">
        <path
          d="m176 45 29 16v34l-29 16-29-16V61z"
          className={styles.medallion}
        />
        <path
          d="m176 51 23 13v28l-23 13-23-13V64z"
          className={styles.sealEdge}
        />
        {isBase ? (
          <path
            d="m167 91-8-7 8-5v-8l9-5 9 5v8l8 5-8 7z"
            className={styles.emblemMark}
          />
        ) : isConstellation ? (
          <path
            d="M176 59l5 13 13 5-13 5-5 14-5-14-13-5 13-5z"
            className={styles.emblemMark}
          />
        ) : (
          <path
            d="M159 88h34m-30-5 8-7 5 3 9-11 7 7m-16-5v-5"
            className={styles.emblemMark}
          />
        )}
      </g>
    </>
  );
}

/** Page decoration only: motion and visuals never confirm or unlock a milestone. */
export function MilestoneSceneArt({
  achievement,
  phase,
}: {
  achievement: MilestoneArtId;
  phase: MilestoneArtPhase;
}) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      data-scene={achievement}
      data-phase={phase}
      viewBox="0 0 352 180"
      className={styles.art}
    >
      {achievement === "first-month-reviewed" ? (
        <Calendar />
      ) : (
        <Wealth variant={achievement} />
      )}
    </svg>
  );
}
