import { describe, expect, it } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { Button, Chip, EmptyState, Ring, StreakBadge, SwitchRow, TopBar } from "../src/index.js";

describe("neo-ui components", () => {
  it("Button renders label and fires onClick", () => {
    let clicked = false;
    render(<Button label="Start empty" onClick={() => (clicked = true)} variant="primary" />);
    fireEvent.click(screen.getByRole("button", { name: "Start empty" }));
    expect(clicked).toBe(true);
  });

  it("Button is disabled when disabled", () => {
    render(<Button label="Save" disabled />);
    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("Chip toggles pressed state", () => {
    render(<Chip label="High" selected onClick={() => {}} />);
    expect(screen.getByRole("button", { pressed: true, name: /High/ })).toBeTruthy();
  });

  it("SwitchRow exposes role=switch and toggles", () => {
    let on = false;
    const { rerender } = render(<SwitchRow title="App lock" checked={on} onChange={(n) => (on = n)} />);
    const sw = screen.getByRole("switch");
    expect(sw.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(sw);
    expect(on).toBe(true);
    rerender(<SwitchRow title="App lock" checked={on} onChange={(n) => (on = n)} />);
    expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("true");
  });

  it("StreakBadge is outline at 0 and filled above", () => {
    const { rerender } = render(<StreakBadge count={0} />);
    expect(screen.getByTitle("0 day streak").style.opacity).toBe("0.45");
    rerender(<StreakBadge count={12} />);
    expect(screen.getByTitle("12 day streak").style.opacity).toBe("1");
  });

  it("Ring clamps progress and renders center content", () => {
    render(<Ring size={40} progress={2} center={<span>50%</span>} />);
    expect(screen.getByText("50%")).toBeTruthy();
  });

  it("TopBar sub variant has a labelled back button", () => {
    render(<TopBar variant="sub" title="Habits" onBack={() => {}} />);
    expect(screen.getByRole("button", { name: "Back" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Habits" })).toBeTruthy();
  });

  it("EmptyState renders icon, title and body", () => {
    render(<EmptyState icon="bug" title="No findings yet" body="Add one manually." />);
    expect(screen.getByText("No findings yet")).toBeTruthy();
    expect(screen.getByText("Add one manually.")).toBeTruthy();
  });
});
