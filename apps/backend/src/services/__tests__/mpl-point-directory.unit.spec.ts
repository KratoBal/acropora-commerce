import { MplPickupPointsService } from "../mpl-pickup-points";
import { MplPostaPointsService } from "../mpl-posta-points";
import { createMplPointDirectory, mplPointSourceOf } from "../mpl-point-directory";

/*
  THE SWITCH (acrobot 71135: the Packli code stays, a switch decides). WHAT TURNS THIS RED: an unset or unknown value moving a running
  shop off Packli silently; "posta" not choosing the Posta.
*/
describe("MPL_POINT_SOURCE", () => {
  it("posta asks the Posta; unset, empty or anything else keeps Packli", () => {
    expect(mplPointSourceOf({ MPL_POINT_SOURCE: " posta " } as never)).toBe("posta");
    for (const value of [undefined, "", "packli", "POSTA", "mpl"])
      expect(mplPointSourceOf({ MPL_POINT_SOURCE: value } as never)).toBe("packli");
    expect(createMplPointDirectory({ MPL_POINT_SOURCE: "posta" } as never)).toBeInstanceOf(MplPostaPointsService);
    expect(createMplPointDirectory({} as never)).toBeInstanceOf(MplPickupPointsService);
  });
});
