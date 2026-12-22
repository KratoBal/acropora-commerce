const activeLegalVersion = jest.fn();
jest.mock("../../../../workflows/utils/legal-active-version", () => ({
  activeLegalVersion: (fallback: string) => activeLegalVersion(fallback),
}));

import { GET } from "../route";

/**
 * WHICH LEGAL VERSION THE CHECKOUT RECORDS, FROM OUTSIDE (acrobot 77796). WHAT TURNS IT RED: a fallback that does not show (the shop recording today's id
 * while the page says the OS's); the OS being asked in a mode where the record does not use it (test mode, the switch off); a token, an address or a stack in the
 * body; the cached reader bypassed; a shop with only the Hungarian source called broken for Hungarian, or ready for English (`legal_gate`).
 */
const call = async () => {
  let body: any;
  await GET({} as any, { json: (b: unknown) => (body = b) } as any);
  return body;
};

afterEach(() => {
  activeLegalVersion.mockReset();
  delete process.env.FOGYASZTOBARAT_ENABLED;
  delete process.env.FOGYASZTOBARAT_ID_HU;
  delete process.env.FOGYASZTOBARAT_ID_EN;
  delete process.env.LEGAL_GATE_MODE;
  delete process.env.ACROPORA_STOREFRONT_URL;
});

describe("GET /health/legal-version", () => {
  it("switch on: the version the record carries now, where it came from, and what the OS said", async () => {
    process.env.FOGYASZTOBARAT_ENABLED = "true";
    activeLegalVersion.mockResolvedValue({
      version: "fogyasztobarat-JPNFMVH0-r2",
      source: "os",
      complete: true,
      locked: false,
      reason: null,
      readAt: "2026-12-23T07:00:00.000Z",
    });
    expect(await call()).toEqual({
      status: "ok",
      legal_version: {
        record_uses_os: true,
        recorded_now: "fogyasztobarat-JPNFMVH0-r2",
        source: "os",
        fallback_version: "fogyasztobarat-JPNFMVH0",
        os_complete: true,
        os_locked: false,
        read_at: "2026-12-23T07:00:00.000Z",
        problem: null,
      },
      legal_gate: {
        hu: { ready: true, missing: [] },
        en: {
          ready: false,
          missing: ["FOGYASZTOBARAT_ID_EN", "ENGLISH_ACCEPTANCE_RECORD"],
        },
      },
    });
    expect(activeLegalVersion).toHaveBeenCalledWith("fogyasztobarat-JPNFMVH0");
  });

  it("the fallback shows: source fallback, today's id, and the reason in words", async () => {
    process.env.FOGYASZTOBARAT_ENABLED = "true";
    activeLegalVersion.mockResolvedValue({
      version: "fogyasztobarat-JPNFMVH0",
      source: "fallback",
      complete: null,
      locked: null,
      reason: "az OS nem érhető el: ECONNREFUSED",
      readAt: null,
    });
    expect((await call()).legal_version).toMatchObject({
      recorded_now: "fogyasztobarat-JPNFMVH0",
      source: "fallback",
      problem: "az OS nem érhető el: ECONNREFUSED",
    });
  });

  it("the switch off, and the test mode: the record does not use the OS, so the OS is not asked", async () => {
    expect(await call()).toEqual({
      status: "ok",
      legal_version: {
        record_uses_os: false,
        mode: "enforce",
        fogyasztobarat_enabled: false,
      },
      legal_gate: {
        hu: { ready: false, missing: ["FOGYASZTOBARAT_ENABLED"] },
        en: {
          ready: false,
          missing: [
            "FOGYASZTOBARAT_ENABLED",
            "FOGYASZTOBARAT_ID_EN",
            "ENGLISH_ACCEPTANCE_RECORD",
          ],
        },
      },
    });
    process.env.FOGYASZTOBARAT_ENABLED = "true";
    process.env.LEGAL_GATE_MODE = "test";
    process.env.ACROPORA_STOREFRONT_URL = "https://shop-staging.acropora.hu";
    expect((await call()).legal_version).toMatchObject({
      record_uses_os: false,
      mode: "test",
    });
    expect((await call()).legal_gate).toEqual({
      hu: { ready: true, missing: [] },
      en: { ready: false, missing: ["ENGLISH_ACCEPTANCE_RECORD"] },
    });
    expect(activeLegalVersion).not.toHaveBeenCalled();
  });

  it("the switch on and the Hungarian id cleared: the gate is closed in both languages, and says why", async () => {
    process.env.FOGYASZTOBARAT_ENABLED = "true";
    process.env.FOGYASZTOBARAT_ID_HU = "";
    process.env.FOGYASZTOBARAT_ID_EN = "ENSHOP01";
    expect((await call()).legal_gate).toEqual({
      hu: { ready: false, missing: ["FOGYASZTOBARAT_ID_HU"] },
      en: {
        ready: false,
        missing: ["FOGYASZTOBARAT_ID_HU", "ENGLISH_ACCEPTANCE_RECORD"],
      },
    });
  });
});
