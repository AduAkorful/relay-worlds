import { describe, expect, it } from "vitest";
import { swatchColor } from "../src/colors";
import { parseConfig } from "../src/config";

const env = {
  VITE_RPC_URL: "https://rpc.example.test:443",
  VITE_CHAIN_ID: "onyx-1",
  VITE_GNOWEB_URL: "https://web.example.test",
  VITE_DIRECTORY_PATH: "gno.land/r/g1pub/relay_worlds/directory/v1",
};

describe("parseConfig", () => {
  it("accepts a complete deployment and trims values", () => {
    const result = parseConfig({ ...env, VITE_CHAIN_ID: "  onyx-1 " });
    expect(result.missing).toEqual([]);
    expect(result.config?.chainId).toBe("onyx-1");
    expect(result.config?.directoryPath).toBe(env.VITE_DIRECTORY_PATH);
    expect(result.config?.txUrlTemplate).toBeUndefined();
  });

  it("keeps an optional transaction link template", () => {
    const result = parseConfig({ ...env, VITE_TX_URL_TEMPLATE: " https://scan.example.test/tx/{hash} " });
    expect(result.missing).toEqual([]);
    expect(result.config?.txUrlTemplate).toBe("https://scan.example.test/tx/{hash}");
  });

  it("names every missing variable and supplies no defaults", () => {
    const result = parseConfig({ VITE_RPC_URL: "https://rpc.example.test", VITE_CHAIN_ID: " " });
    expect(result.config).toBeUndefined();
    expect(result.missing).toEqual(["VITE_CHAIN_ID", "VITE_GNOWEB_URL", "VITE_DIRECTORY_PATH"]);
  });

  it("rejects relative or non-http endpoints", () => {
    const result = parseConfig({ ...env, VITE_RPC_URL: "/rpc", VITE_GNOWEB_URL: "ftp://web.example.test" });
    expect(result.missing).toEqual(["VITE_RPC_URL must be an absolute URL", "VITE_GNOWEB_URL must use http or https"]);
  });

  it.each(["g1pub/relay_worlds/directory/v1", "gno.land/p/pub/directory", "gno.land/r/a b", "gno.land/r/x:1", "gno.land/r/x$help"])(
    "rejects package path %j",
    (path) => {
      expect(parseConfig({ ...env, VITE_DIRECTORY_PATH: path }).missing).toEqual([
        "VITE_DIRECTORY_PATH must be a full gno.land/r/... package path",
      ]);
    },
  );

  it("rejects a transaction template that is not an http url with a hash slot", () => {
    expect(parseConfig({ ...env, VITE_TX_URL_TEMPLATE: "https://scan.example.test/tx/" }).missing).toEqual([
      "VITE_TX_URL_TEMPLATE must be an absolute http(s) URL containing {hash}",
    ]);
  });
});

describe("swatchColor", () => {
  const supports = (value: string) => ["violet", "white"].includes(value);

  it("covers color names that CSS does not define", () => {
    expect(swatchColor("amber", supports)).toBe("#ffbf00");
    expect(swatchColor("Copper", supports)).toBe("#b87333");
  });

  it("falls back to CSS named colors and refuses arbitrary CSS", () => {
    expect(swatchColor("violet", supports)).toBe("violet");
    expect(swatchColor("mauvish", supports)).toBeUndefined();
    expect(swatchColor("url(x)", () => true)).toBeUndefined();
  });
});
