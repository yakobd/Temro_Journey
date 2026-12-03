import type { Ref } from "react";
import styles from "./YouAreHere.module.css";

interface Props {
  /** Outer element; JourneyMap sets its screen position. */
  ref?: Ref<HTMLDivElement>;
  /** Heading cone; JourneyMap rotates it along the route. */
  coneRef?: Ref<HTMLSpanElement>;
}

/** The live blue "you are here" dot. */
export function YouAreHere({ ref, coneRef }: Props) {
  return (
    <div ref={ref} className={styles.you}>
      <span ref={coneRef} className={styles.cone} />
      <span className={styles.halo} />
      <span className={styles.dot} />
      <em className={styles.label}>እርስዎ እዚህ ነዎት</em>
    </div>
  );
}
