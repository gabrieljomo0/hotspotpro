// Which Cudy models can run the customer login by themselves: the ones with a Captive Portal page in Cudy's own online
// copies of their settings (support.cudy.com/emulator, read on 27 Dec 2026). Newer firmware can add the page to others.
const WITH = "AP1200 AP3600 AP11000 GP3000V2 M1500 M3000 M3000S M3600 M11000 TR3000 TR3600 WR1300 WR1300EV2 WR1300S WR1500 WR3000 WR3600 WR6500 WR11000 X6".split(" ");
const WITHOUT = "AP1200OUTDOOR AP1300 AP3000 AP6500 C200P LT15 LT18 LT300 LT400 LT500 LT700 IR02 IR04 M1200 M1300 M1800 P2 P4 P5 R700 RE1200 RE1500 RE1800 RE3000 RE3600 TR1200 WR1200 WR1300E WR300".split(" ");

/** "yes": it has the page; "no": it had none; null: not a model we know. The longest name that fits decides: "WR1300E V2" is not a "WR1300E". */
export function cudyRunsLogin(model: string): "yes" | "no" | null {
  const m = model.toUpperCase().replace(/CUDY|[^A-Z0-9]/g, "");
  const best = [...WITH, ...WITHOUT].filter((x) => m.startsWith(x)).sort((a, b) => b.length - a.length)[0];
  return !best ? null : WITH.includes(best) ? "yes" : "no";
}

export const CUDY_ANSWER = {
  yes: "This model has the Captive Portal page, so it can run your login by itself. Update it first.",
  no: "Cudy shows no Captive Portal page for this model. Update it and look under General Settings. If the page is not there, plug it in behind a MikroTik instead.",
  unknown: "Before you buy or set up: it needs a Captive Portal page under General Settings. WR1300, WR3000 and AP3600 have one.",
};
