(function (root) {
  const CONFIG = {
    SIGNALING_URL: '', // '' = same origin as the page
    DT: 1 / 60, SNAPSHOT_HZ: 30, INPUT_HZ: 30, INTERP_MS: 100,
    CONNECT_TIMEOUT_MS: 15000, MAX_MESSAGE_BYTES: 4096,
    FIELD: { w: 800, h: 400, goal: 140, depth: 40, margin: 30, circle: 70, post: 6 },
    PLAYER: { r: 15, invMass: 0.5, accel: 900, max: 200, damping: 3.5 },
    BALL: { r: 10, invMass: 1, max: 700, damping: 0.8, bounce: 0.7 },
    KICK: { reach: 6, power: 330, cooldown: 0.25 },
    MATCH: { minutes: 5, kickoff: 1, goalPause: 2.5 }
  };
  if (typeof module !== 'undefined') module.exports = CONFIG; else root.CONFIG = CONFIG;
})(this);
