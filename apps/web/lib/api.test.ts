import { describe, expect, it } from "vitest";
import { errorMessage } from "./api";

describe("errorMessage", () => {
  it("reads string detail", () => expect(errorMessage({ detail: "Nope" }, 400)).toBe("Nope"));
  it("joins validation errors", () => expect(errorMessage({ detail: [{ msg: "a" }, { msg: "b" }] }, 422)).toBe("a; b"));
  it("falls back to status", () => expect(errorMessage(null, 500)).toBe("Request failed (500)"));
});
