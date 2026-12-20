const PODS = 5;

type StartGantryProps = {
  /** Lights on, from the left. */
  lit: number;
  /** Pods in use: 5 at the start, 3 at a restart. */
  total?: number;
  /** Green: every light green, and GO under them. */
  go?: boolean;
  big?: boolean;
};

/** The start gantry: 5 pods of two lights, red one pod after the other from the left, then all green. */
export function StartGantry({ lit, total = PODS, go = false, big = false }: StartGantryProps) {
  return (
    <div className={big ? "gantry big" : "gantry"}>
      <div className="gantry-bar" role="img" aria-label={go ? "Feux verts : partez" : `${lit} feux sur ${total}`}>
        {Array.from({ length: PODS }, (_, pod) => {
          const used = pod >= (PODS - total) / 2 && pod < (PODS + total) / 2;
          const on = used && pod - (PODS - total) / 2 < lit;
          const lamp = go && used ? "green" : on ? "lit" : undefined;
          return (
            <div key={pod} className={used ? "pod" : "pod unused"}>
              <span className={lamp} />
              <span className={lamp} />
            </div>
          );
        })}
      </div>
      {go && <div className="go-text">GO !</div>}
    </div>
  );
}
